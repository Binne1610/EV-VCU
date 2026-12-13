# CAN Protocol Reference

**Bus:** 500 kbps (TWAI, mặc định `GPIO21` TX / `GPIO22` RX). VESC dùng ID mở rộng 29-bit (`(cmd << 8) | target_id`, mặc định `TARGET_VESC_ID = 5`, `ESP32_CAN_ID = 10`), BMS dùng ID chuẩn 11-bit (`0x200`, `0x201`), dùng chung một bus.
**Quy ước:** Thứ tự byte **Big-Endian (MSB trước)**. Các trường có dấu dùng bù 2 (`int8`, `int16`, `int32`), các trường không dấu dùng `uint8`, `uint16`.

---

## 1. Frame nhận từ VESC (telemetry)

| Frame | ID (29-bit) | Chu kỳ | Nội dung (byte → trường, kiểu, hệ số) |
|-------|-------------|--------|----------------------------------------|
| **STATUS_1** | `cmd = 9` (`0x000009xx`) | Do VESC phát định kỳ | `0–3`: `erpm` (`int32`, chia `MOTOR_POLE_PAIRS = 15` → `rpm`)<br>`4–5`: `motor_current` (`int16`, `/ 10.0` → A)<br>`6–7`: `duty` (`int16`, `/ 1000.0` → `-1.0..1.0`)<br>*(Fallback: nếu `input_current == 0` và `duty > 0` thì ước tính `input_current = motor_current * duty`)* |
| **STATUS_2** | `cmd = 14` (`0x00000Exx`) | Do VESC phát định kỳ | `0–3`: `amp_hours` (`int32`, `/ 10000.0` → Ah)<br>`4–7`: `amp_hours_charged` *(chưa dùng)* |
| **STATUS_3** | `cmd = 15` (`0x00000Fxx`) | Do VESC phát định kỳ | `0–3`: `watt_hours` (`int32`, `/ 10000.0` → Wh)<br>`4–7`: `watt_hours_charged` *(chưa dùng)* |
| **STATUS_4** | `cmd = 16` (`0x000010xx`) | Do VESC phát định kỳ | `0–1`: `temp_fet` (`int16`, `/ 10.0` → °C)<br>`2–3`: `temp_motor` (`int16`, `/ 10.0` → °C)<br>`4–5`: `input_current` (`int16`, `/ 10.0` → A)<br>`6–7`: `pid_pos` (`int16`, `/ 50.0`) |
| **STATUS_5** | `cmd = 27` (`0x00001Bxx`, DLC ≥ 6) | Do VESC phát định kỳ | `0–3`: `tacho` (`int32`, `× 1`)<br>`4–5`: `input_voltage` (`int16`, `/ 10.0` → V)<br>`6` *(nếu DLC ≥ 7)*: `fault_code` (`uint8`) |
| **STATUS_6** | `cmd = 58` (`0x00003Axx`) | Do VESC phát định kỳ | `0–1`: `adc1` (`int16`, `/ 1000.0` → V, tay ga VESC)<br>`2–3`: `adc2` (`int16`, `/ 1000.0` → V)<br>`4–5`: `adc3` (`int16`, `/ 1000.0` → V)<br>`6–7`: `ppm` (`int16`, `/ 1000.0`) |

- **Ghép gói nhiều frame (`PROCESS_RX_BUFFER`):**
  - `cmd = 5` (`CAN_PACKET_FILL_RX_BUFFER`): `data[0] = offset`, `data[1..DLC-1]` được nạp vào bộ đệm `s_rx_buffer[256]`.
  - `cmd = 7` (`CAN_PACKET_PROCESS_RX_BUFFER`, DLC ≥ 6): `data[0] = sender_id`, `data[1] = send_flag`, `data[2..3] = len` (`uint16` BE), `data[4..5] = crc_expected` (`uint16` BE). Firmware tính `crc16_ccitt(s_rx_buffer, len)` (đa thức `0x1021`, init `0x0000`); nếu khớp CRC:
    - `s_rx_buffer[0] == 4` (`COMM_GET_VALUES`): đọc `fault_code = s_rx_buffer[53]` (nếu `len > 53`, ngược lại `0`).
    - `s_rx_buffer[0] == 50` (`COMM_GET_VALUES_SELECTIVE`, `len >= 6`): đọc `fault_code = s_rx_buffer[5]`.
  - Ngoài ra `cmd = 8` (`CAN_PACKET_PROCESS_SHORT_BUFFER`) cũng trích xuất `fault_code` trực tiếp nếu phản hồi ngắn (`echoCmd == 50` tại `data[7]`, `echoCmd == 4` tại `data[3]`).
- **Truy vấn `COMM_GET_VALUES`:** ESP32 gửi frame `cmd = 8` tới ID `0x00000805` với payload 3 byte `[ESP32_CAN_ID=10, send_reply=0x01, COMM_GET_VALUES=0x04]` ở tần số **5 Hz (mỗi 200 ms)** để bắt lỗi thoáng qua.

<p align="center"><img src="images/can-capture-status.png" width="760" alt="CAN Monitor decoding VESC STATUS frames"></p>
<p align="center"><em>Hình 1. Trang CAN Monitor trên dashboard giải mã các frame STATUS_1, 2, 4, 5, 6 của VESC (ID mở rộng 0x…905, 0xE05, 0x1005, 0x1B05, 0x3A05) và frame PROCESS_RX_BUFFER (0x70A).</em></p>

---

## 2. Frame gửi tới VESC (lệnh)

*(Tất cả dùng Extended ID 29-bit `(packet_id << 8) | 5`, DLC = 4, kiểu `int32` Big-Endian)*

| Lệnh | ID (29-bit) | Đơn vị / hệ số | Khi nào gửi |
|------|-------------|----------------|-------------|
| **Set Current** | `cmd = 1` (`0x00000105`) | `amps × 1000` (mA) | Chu kỳ **50 Hz** (khi VESC online): tay ga vật lý, Virtual `MODE_CURRENT`, hoặc gửi `0 A` khi Lockout / chưa qua Safety-Start |
| **Set Current Brake** | `cmd = 2` (`0x00000205`) | `amps × 1000` (mA, dương) | Chu kỳ **50 Hz** khi nhấn phanh vật lý (`GPIO18`) hoặc kích hoạt phanh ảo từ Web UI |
| **Set Duty** | `cmd = 0` (`0x00000005`) | `duty × 100000` (`-1.0..1.0`) | Chu kỳ **50 Hz** khi bật Virtual Mode ở chế độ `MODE_DUTY` |
| **Set RPM** | `cmd = 3` (`0x00000305`) | `erpm × 1` (ERPM) | Chu kỳ **50 Hz** khi bật Virtual Mode ở chế độ `MODE_RPM` |

---

## 3. Frame BMS (ID chuẩn 11-bit)

| Frame | ID (11-bit) | Chu kỳ | Nội dung (byte → trường, kiểu, hệ số) | Giá trị "không xác định" |
|-------|-------------|--------|----------------------------------------|--------------------------|
| **Status** | `0x200` (DLC 8) | 100 ms | `0–1`: tổng áp (`uint16 × 0.01 V`)<br>`2–3`: dòng pack (`int16 × 0.01 A`, `> 0` là xả)<br>`4`: SOC hệ thống (`uint8`, `1 %`)<br>`5`: trạng thái (`uint8`: `0 INIT`, `1 IDLE`, `2 DISCHARGE`, `3 CHARGE`, `4 FAULT`)<br>`6`: cờ lỗi (`uint8` bitmask: `0x01` OV, `0x02` UV, `0x04` OT, `0x08` OC, `0x10` mất slave, `0x20` relay ngắt, `0x40` tắt thủ công, `0x80` lỗi nội bộ)<br>`7`: `alive_counter` (`uint8`, `+1` mỗi frame) | Dòng = `-32768` (`current_valid = false`, `current_a = 0`)<br>SOC = `0xFF` (`sys_soc = -1`) |
| **Pack** | `0x201` (DLC 8) | 100 ms (xoay vòng từng bình) | `0`: chỉ số bình (`uint8`, `0..count-1`)<br>`1–2`: áp bình (`uint16 × 0.01 V`)<br>`3`: SOC bình (`uint8`, `1 %`)<br>`4`: nhiệt độ bình (`int8`, `1 °C`)<br>`5`: cờ lỗi bình (`uint8`, bit `0..2`)<br>`6`: `online` (`uint8`, `0/1`)<br>`7`: `pack_count` (`uint8`) | SOC = `0xFF` (`soc = -1`)<br>Nhiệt độ = `0x80` (`-128` → `temp_c = -1000`) |

---

## 4. Xử lý lỗi bus
- **Gửi không chặn:** `twai_transmit(&message, 0)` (timeout `0` tick, `tx_queue_len = 5`, `rx_queue_len = 20`) để CPU không bị treo khi bus offline.
- **Phát hiện và phục hồi `BUS_OFF`:** Task `can_status` kiểm tra `twai_get_status_info()` mỗi **2000 ms**; khi `status.state == TWAI_STATE_BUS_OFF` sẽ tự động gọi `twai_initiate_recovery()`.
- **Timeout nhận:**
  - `CanRouter::task()` dùng `receive(..., 1000 ms)` (không dùng `portMAX_DELAY`) để thoát ra feed Task Watchdog (`esp_task_wdt_reset()`) định kỳ khi bus rảnh.
  - **VESC timeout:** quá **1.5 s** (`1,500,000 µs`) không nhận được frame → đánh dấu `connected = false` → `throttle_task` bật **Lockout** (cắt dòng về `0 A` ngay lập tức và buộc qua lại Safety-Start).
  - **BMS timeout:** quá **2.0 s** (`2,000,000 µs`) không nhận được frame → đánh dấu `connected = false`.

<p align="center"><img src="images/can-loss-lockout.png" width="760" alt="Dashboard after CAN link loss"></p>
<p align="center"><em>Hình 2. Dashboard sau khi mất link CAN: Controller, Motor, CAN Bus và Fault đều hiển thị Offline, dòng và tốc độ về 0.</em></p>

<p align="center"><img src="images/verify-bms-integration.png" width="760" alt="BMS data decoded from CAN"></p>
<p align="center"><em>Hình 3. Trang BMS Data giải mã các frame <code>0x200</code> và <code>0x201</code>.</em></p>
