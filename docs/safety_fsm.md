# Safety Monitor

Mô tả hành vi của `components/safety_monitor`. `throttle_control` gọi
`safety_monitor_apply_derating()` mỗi chu kỳ 50 Hz; hàm trả về dòng cho phép
`target_current × derate_factor`, hoặc `0 A` khi ở `EMERGENCY`.

## 1. Điều kiện khóa ngay (bỏ qua slew, dòng = 0 A)
Xử lý trong `throttle_control`, độc lập với FSM bên dưới:
- Lỗi VESC đang hoạt động (`t.fault_code != 0`)
- Mất link CAN quá 1.5 s (`!t.connected`)

Khi khóa: dòng và dòng phanh về `0 A` ngay lập tức, và cờ Safety-Start bị xóa. Khi mở khóa,
`safety_monitor_reset()` đưa FSM về `NORMAL` và hệ thống chờ qua lại Safety-Start.

## 2. Safety-start interlock
Cần ga `< 2%` (`throttle_frac < 0.02f`) khi khởi động và sau mỗi lần mở khóa. Nếu chưa đạt, đầu
ra luôn bị giữ ở `0 A`.

## 3. Tham số
Ngưỡng mặc định, dùng khi chưa có cấu hình trong NVS hoặc chưa ghi đè từ Web UI:

| Tham số | Mặc định |
|---------|----------|
| `v_in_alarm` | 45.0 V |
| `v_in_cutoff_start` / `v_in_cutoff_end` | 42.0 V / 39.0 V |
| `temp_alarm` | 75.0 °C |
| `temp_cutoff_start` / `temp_cutoff_end` | 85.0 °C / 100.0 °C |
| `erpm_max` | 60,000 (nhân `0.6` ở chế độ Eco còn 36,000) |

Mức sàn: `floor_factor = min(1.0, 1.2 A / max_curr)`, với `max_curr = max_current_forward_a × mode_current_mul`
(ví dụ `1.2 / 40 = 0.03` ở Normal với giới hạn 40 A).

> Các ngưỡng nhiệt được lưu với tên `temp_motor_*` trong cấu hình nhưng được so sánh với nhiệt độ
> **MOSFET** (`temp_fet`).

## 4. Tính hệ số derate
`derate_factor = min(derate_V, derate_T, derate_speed)`. Mỗi thành phần bằng `1.0` khi chưa vi phạm,
và nội suy tuyến tính giữa `floor_factor` và `1.0` trong vùng giảm dòng:
`derate = floor_factor + ratio × (1 − floor_factor)`.

**Điện áp pin (`Vbat`)**, ngưỡng bắt đầu `v_start_eff` = `42.0 V` (hoặc `43.0 V` khi trạng thái hiện tại là `LIMP_HOME` trở lên):
- `Vbat ≥ v_start_eff`: `derate_V = 1.0`
- `39.0 V < Vbat < v_start_eff`: `ratio = (Vbat − 39.0) / (42.0 − 39.0)`, kẹp tối đa `1.0`
- `37.0 V < Vbat ≤ 39.0 V`: `derate_V = floor_factor`
- `Vbat ≤ 37.0 V` (`v_in_cutoff_end − 2.0 V`): `derate_V = 0.0`

**Nhiệt độ MOSFET (`T_fet`)**, ngưỡng bắt đầu `t_start_eff` = `85 °C` (hoặc `80 °C` khi từ `LIMP_HOME` trở lên):
- `T_fet ≤ t_start_eff`: `derate_T = 1.0`
- `85 °C < T_fet < 100 °C`: `ratio = (100 − T_fet) / (100 − 85)`, kẹp tối đa `1.0`
- `100 °C ≤ T_fet < 110 °C`: `derate_T = floor_factor`
- `T_fet ≥ 110 °C` (`temp_cutoff_end + 10 °C`): `derate_T = 0.0`

**Tốc độ**, ngưỡng bắt đầu `erpm_max × mode_erpm_mul` (hoặc `0.95×` giá trị đó khi từ `LIMP_HOME` trở lên); `over = |tốc độ| − erpm_max`, cửa sổ `10 % × erpm_max`:
- Không vượt ngưỡng: `derate_speed = 1.0`
- `0 % ≤ over < 10 %`: `ratio = (cửa sổ − over) / cửa sổ`
- `10 % ≤ over < 15 %`: `derate_speed = floor_factor`
- `over ≥ 15 %`: `derate_speed = 0.0`

## 5. Phân loại trạng thái
Mỗi chu kỳ, từ `derate_factor` và các ngưỡng cảnh báo, mã tính ra trạng thái thô:

| Trạng thái | Điều kiện | Dòng đầu ra |
|------------|-----------|-------------|
| **NORMAL** | `derate_factor == 1.0`, `Vbat ≥ v_in_alarm` và `T_fet ≤ temp_alarm` | Không giới hạn thêm |
| **WARNING** | `derate_factor == 1.0` nhưng `Vbat < v_in_alarm` hoặc `T_fet > temp_alarm` | Không giới hạn thêm (chỉ cảnh báo; giao diện web hiển thị `ALARM`) |
| **LIMP_HOME** | `0 < derate_factor < 1.0` | `target × derate_factor` |
| **EMERGENCY** | `derate_factor ≤ 0.0` | `0 A`, **latch** |

Tốc độ không có ngưỡng cảnh báo riêng; nó chỉ ảnh hưởng qua `derate_factor`.

## 6. Chuyển trạng thái

```mermaid
stateDiagram-v2
    [*] --> NORMAL
    NORMAL --> WARNING: Vbat < v_alarm hoặc T_fet > temp_alarm
    NORMAL --> LIMP_HOME: derate_factor < 1
    WARNING --> LIMP_HOME: derate_factor < 1
    NORMAL --> EMERGENCY: derate_factor <= 0
    WARNING --> EMERGENCY: derate_factor <= 0
    LIMP_HOME --> EMERGENCY: derate_factor <= 0
    LIMP_HOME --> WARNING: điều kiện hết, đã ở trạng thái >= 2 s
    LIMP_HOME --> NORMAL: điều kiện hết, đã ở trạng thái >= 2 s
    WARNING --> NORMAL: điều kiện hết, đã ở trạng thái >= 2 s
    EMERGENCY --> NORMAL: reset tường minh
```

- **Chuyển sang mức nặng hơn:** tức thì, ngay chu kỳ phát hiện.
- **Chuyển sang mức nhẹ hơn:** chỉ được phép khi hệ thống đã ở trạng thái hiện tại **ít nhất 2 s** (tính từ lúc vào trạng thái đó). Khi đủ 2 s, một chu kỳ có trạng thái thô thấp hơn là đủ để hạ xuống, và có thể nhảy thẳng tới trạng thái thô (ví dụ `LIMP_HOME → NORMAL`, không nhất thiết qua `WARNING`).
- **EMERGENCY (latch):** dòng bằng `0 A` và không tự thoát khi giá trị đo hồi phục. Chỉ `safety_monitor_reset()` mới đưa về `NORMAL`, được gọi khi: nút **Reset** trên Web UI (`throttle_control_clear_faults()`), mở khóa lockout, hoặc khởi động lại hệ thống.

## 7. Lý do thiết kế
- **Thời gian giữ tối thiểu 2 s ở mỗi trạng thái:** khi giảm dòng ở `LIMP_HOME`, điện áp pin thường hồi nhẹ lên (giảm sụt áp `I·R_nội`) hoặc tốc độ giảm ngay. Không có thời gian giữ, hệ thống sẽ dao động liên tục giữa các trạng thái và gây giật xe. Với thiết kế hiện tại, trạng thái không thể hạ cấp nhanh hơn một lần mỗi 2 s.
- **Mức sàn `floor_factor` (1.2 A):** giữ một dòng kéo tối thiểu trong `LIMP_HOME` thay vì ngắt đột ngột, để xe vẫn di chuyển được ra khỏi vùng nguy hiểm.
- **Latch `EMERGENCY`:** sau khi chạm ngưỡng nguy hiểm cực đại (sụt áp sâu, quá nhiệt nặng, quá tốc 15 %), tự chạy lại khi thông số vừa hồi có thể gây hỏng phần cứng hoặc mất an toàn cho người lái. Vì vậy phải ngắt `0 A` cho tới khi người vận hành kiểm tra và reset chủ động.

## 8. Hạn chế đã biết
1. **Sai đơn vị ở bảo vệ quá tốc.** `safety_monitor` so sánh `|t->rpm|` với `erpm_max`, nhưng `rpm` là tốc độ cơ học (`ERPM / MOTOR_POLE_PAIRS`, với `15` cặp cực) còn `erpm_max` mặc định là `60,000` ERPM. Vì vậy derating quá tốc chỉ kích hoạt khi tốc độ cơ học vượt `60,000` vòng/phút (tương đương `900,000` ERPM), tức thực tế không kích hoạt. Cần đổi sang so sánh `|rpm| × MOTOR_POLE_PAIRS` với `erpm_max`.
2. **Các biên hysteresis theo giá trị** (`+1 V`, `−5 °C`, `−5 % tốc độ`) có trong mã nhưng không có tác dụng thực: trong vùng biên, tỉ lệ `ratio` bị kẹp về `1.0` nên `derate_factor = 1.0`, giống như khi không có biên. Việc chống dao động chỉ do thời gian giữ 2 s đảm nhiệm.
3. **Kiểm chứng chưa đầy đủ:** xem [verification.md](verification.md) về các phép thử đã làm và giới hạn của chúng.
