# Safety Monitor

## Điều kiện khóa ngay (bỏ qua slew, dòng = 0 A)
- Lỗi VESC đang hoạt động (`t.fault_code != 0`)
- Mất link CAN quá 1.5 s (`!t.connected`)
- Khi mở khóa lockout: buộc qua lại **Safety-Start** và reset state machine về `NORMAL`.

## Safety-start interlock
Cần ga `< 2%` (`throttle_frac < 0.02f`) khi khởi động và sau mỗi lần nhả lockout. Nếu chưa đạt, đầu ra luôn bị giữ ở `0 A`.

## Trạng thái derating
*(Các ngưỡng mặc định trong code khi chưa ghi đè qua NVS/Web UI: `v_in_alarm = 45.0 V`, `v_in_cutoff_start = 42.0 V`, `v_in_cutoff_end = 39.0 V`, `temp_alarm = 75.0 °C`, `temp_cutoff_start = 85.0 °C`, `temp_cutoff_end = 100.0 °C`, `erpm_max = 60,000` — nhân `0.6` ở chế độ Eco còn `36,000`.)*

| Trạng thái | Điều kiện vào | Điều kiện ra | Hành động |
|------------|---------------|--------------|-----------|
| **NORMAL** | `derate_factor == 1.0`, `Vbat >= 45.0 V` và `T_fet <= 75.0 °C` | Chuyển sang `WARNING`/`LIMP_HOME` ngay khi vi phạm ngưỡng | Không giới hạn thêm (`derate_factor = 1.0`) |
| **WARNING** | `derate_factor == 1.0` nhưng `Vbat < 45.0 V` hoặc `T_fet > 75.0 °C` | `Vbat >= 45.0 V` và `T_fet <= 75.0 °C` giữ ổn định ≥ **2 s** | Cảnh báo (`ALARM`), chưa bóp dòng (`derate_factor = 1.0`) |
| **LIMP_HOME** | `0 < derate_factor < 1.0`: `Vbat < 42.0 V`, hoặc `T_fet > 85.0 °C`, hoặc `\|ERPM\| > erpm_max_mode` | Hồi phục vượt ngưỡng **value hysteresis** (`Vbat >= 43.0 V`, `T_fet <= 80.0 °C`, `\|ERPM\| <= 0.95 × erpm_max_mode`) **và** giữ ổn định ≥ **2 s** | Giảm dòng tuyến tính xuống tối đa mức sàn `floor_factor = 1.2 A / max_curr` |
| **EMERGENCY** | `derate_factor <= 0.0`: `Vbat <= 37.0 V`, hoặc `T_fet >= 110.0 °C`, hoặc `\|ERPM\| >= 1.15 × erpm_max_mode` | Chỉ thoát khi reset tường minh (`throttle_control_clear_faults()` từ Web UI hoặc cấp nguồn lại / mở lockout) | Cắt dòng = **0 A** và **latch** trạng thái |

```mermaid
stateDiagram-v2
    [*] --> NORMAL
    NORMAL --> WARNING: Vbat < 45 V hoặc T_fet > 75 °C
    WARNING --> LIMP_HOME: Vbat < 42 V / T_fet > 85 °C / |ERPM| > erpm_max
    NORMAL --> LIMP_HOME: Vượt thẳng ngưỡng derating
    LIMP_HOME --> EMERGENCY: Vbat <= 37 V / T_fet >= 110 °C / quá tốc >= 15%
    WARNING --> NORMAL: Hồi phục, giữ 2 s
    LIMP_HOME --> WARNING: Vượt ngưỡng hysteresis (+1 V / -5 °C / -5% ERPM), giữ 2 s
    EMERGENCY --> NORMAL: Reset tường minh (Web Reset / Power Cycle)
```

## Đường cong derating
Hệ thống tính `derate_factor = min(derate_V, derate_T, derate_RPM)` và kẹp dòng đặt theo `derated_limit = current_limit × derate_factor`, với sàn `floor_factor = min(1.0, 1.2 A / max_curr)`:

1. **Điện áp pin (`Vbat`):**
   - `Vbat >= 42.0 V` (khi ở `LIMP_HOME` trở lên là `43.0 V`): `derate_V = 1.0`
   - `39.0 V < Vbat < 42.0 V`: giảm tuyến tính theo `ratio = (Vbat - 39.0) / (42.0 - 39.0)` → `derate_V = floor_factor + ratio × (1.0 - floor_factor)`
   - `37.0 V < Vbat <= 39.0 V`: giữ mức sàn `derate_V = floor_factor` (1.2 A)
   - `Vbat <= 37.0 V` (`v_in_cutoff_end - 2.0 V`): `derate_V = 0.0` → kích hoạt `EMERGENCY`

2. **Nhiệt độ MOSFET (`T_fet`):**
   - `T_fet <= 85.0 °C` (khi ở `LIMP_HOME` trở lên là `80.0 °C`): `derate_T = 1.0`
   - `85.0 °C < T_fet < 100.0 °C`: giảm tuyến tính theo `ratio = (100.0 - T_fet) / (100.0 - 85.0)` → `derate_T = floor_factor + ratio × (1.0 - floor_factor)`
   - `100.0 °C <= T_fet < 110.0 °C`: giữ mức sàn `derate_T = floor_factor` (1.2 A)
   - `T_fet >= 110.0 °C` (`temp_cutoff_end + 10.0 °C`): `derate_T = 0.0` → kích hoạt `EMERGENCY`

3. **Tốc độ điện (`|ERPM|`):** *(với `erpm_window = 0.10 × erpm_max_mode`)*
   - `|ERPM| <= erpm_max_mode` (khi ở `LIMP_HOME` trở lên là `0.95 × erpm_max_mode`): `derate_RPM = 1.0`
   - Quá tốc `0% → 10%`: giảm tuyến tính theo `ratio = (erpm_window - over_rpm) / erpm_window` → `derate_RPM = floor_factor + ratio × (1.0 - floor_factor)`
   - Quá tốc `10% → 15%`: giữ mức sàn `derate_RPM = floor_factor`
   - Quá tốc `>= 15%`: `derate_RPM = 0.0` → kích hoạt `EMERGENCY`

## Lý do thiết kế
- **Hysteresis giá trị (`+1.0 V`, `-5.0 °C`, `-5% ERPM`) và hysteresis thời gian `2 s`:** Khi giảm dòng ở `LIMP_HOME`, điện áp pin thường hồi nhẹ lên (giảm sụt áp $I \cdot R_{\text{nội}}$) hoặc tốc độ giảm nhẹ ngay lập tức. Nếu không có vùng trễ biên độ và thời gian chờ ổn định 2 s, hệ thống sẽ dao động liên tục giữa `LIMP_HOME` và `NORMAL`/`WARNING` gây giật xe.
- **Latch `EMERGENCY`:** Khi đã chạm ngưỡng nguy hiểm cực đại (sụt áp sâu, quá nhiệt nặng, hoặc quá tốc 15%), việc tự động chạy lại khi thông số vừa hồi có thể gây hỏng phần cứng hoặc mất an toàn cho người lái; do đó buộc phải giữ ngắt `0 A` cho tới khi người vận hành kiểm tra và reset chủ động.
