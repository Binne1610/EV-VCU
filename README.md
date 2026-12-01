<<<<<<< HEAD
# Cascade PID BLDC Ver2

Dự án này triển khai điều khiển **cascade PID** cho động cơ BLDC trên ESP32, kết hợp:

- **Vòng tốc độ** chạy mỗi `50 ms`
- **Vòng dòng điện** chạy mỗi `10 ms`
- **LabVIEW** là nguồn cấp setpoint và tham số PID
- **ESP32** đọc encoder, đo dòng ACS712, xuất PWM và gửi dữ liệu phản hồi về LabVIEW

## Kiến trúc tổng quan

Luồng chạy chính:

1. `main/main.cpp` gọi `control_start_default()`.
2. `components/control/control.cpp` khởi tạo toàn bộ hệ thống:
   - UART giao tiếp với LabVIEW
   - Encoder tốc độ ở GPIO `32`
   - PWM motor ở GPIO `26`
   - 2 ngõ PWM PID riêng:
     - GPIO `27` cho chế độ **Slider / set_speed**
     - GPIO `23` cho chế độ **Waveform**
  - ACS712 ở ADC1 channel `6` / GPIO `34`
3. Hệ điều khiển chạy bằng các task FreeRTOS riêng:
  - `uart_rx_task`: đọc packet từ LabVIEW và cập nhật gain/setpoint
  - `current_pid_task`: chạy vòng dòng mỗi `10 ms`
  - `speed_pid_task`: chạy vòng tốc độ mỗi `50 ms`
  - `telemetry_task`: gửi telemetry ngược về LabVIEW mỗi `10 ms`

## Sơ đồ hoạt động

```text
LabVIEW
  ├─ gửi packet qua UART0
  │   ├─ pot_raw
  │   ├─ waveform_set_speed
  │   ├─ Kp/Ki/Kd cho vòng tốc độ
  │   ├─ set_speed
  │   └─ Kp/Ki/Kd cho vòng dòng
  │   └─ current_setpoint để tune riêng vòng dòng
  │
  ▼
ESP32
  ├─ đọc encoder GPIO32 → tính RPM
  ├─ đọc ACS712 GPIO34 → tính dòng
  ├─ PID tốc độ (50ms)
  │   └─ sinh current_setpoint
  ├─ PID dòng (10ms)
  │   └─ sinh duty PWM motor
  ├─ xuất PWM motor GPIO27
  ├─ xuất PWM riêng:
  │   ├─ `SLIDER_MODE_PWM_PIN` = GPIO27
  │   └─ `WAVEFORM_MODE_PWM_PIN` = GPIO23
  └─ gửi 17 field telemetry về LabVIEW
```

## Phần cứng và chân tín hiệu

| Tín hiệu | Chân | Mô tả |
|---|---:|---|
| `ENCODER_PIN` | `GPIO32` | Xung encoder/hall để tính tốc độ |
| `ACS712_PIN` | `GPIO34` | Đọc dòng điện qua ACS712 |
| `PWM_PIN` | `GPIO27` | PWM chính điều khiển motor |
| `PID_OUTPUT_PIN` | `GPIO27` | PWM riêng cho chế độ slider / `SLIDER_MODE_PWM_PIN` |
| `PID_OUTPUT_PIN2` | `GPIO23` | PWM riêng cho chế độ waveform / `WAVEFORM_MODE_PWM_PIN` |
| `POT_PWM_OUTPUT_PIN` | `GPIO25` | PWM phụ từ LabVIEW |
| `TOGGLE_SPEED_PIN` | `GPIO14` | Chân toggle báo chu kỳ 50 ms |
| `TOGGLE_CURRENT_PIN` | `GPIO16` | Chân toggle báo chu kỳ 10 ms |
| `UART_TX_PIN` / `UART_RX_PIN` | `UART_PIN_NO_CHANGE` | UART0 dùng chân mặc định/định tuyến hiện tại của project |

## Luồng điều khiển

### 1. Nhận dữ liệu từ LabVIEW

`components/labview_comm/labview_comm.c` đọc packet `labview_rx_t` từ UART.

Packet nhận vào hiện có `74 bytes` và layout như sau:

| Offset | Kiểu | Nội dung |
|---|---|---|
| `0-1` | `int16_t` | `pot_raw` |
| `2-9` | `double` | `waveform_set_speed` |
| `10-17` | `double` | `kp` cho vòng tốc độ |
| `18-25` | `double` | `ki` cho vòng tốc độ |
| `26-33` | `double` | `kd` cho vòng tốc độ |
| `34-41` | `double` | `set_speed` |
| `42-49` | `double` | `kp_current` cho vòng dòng |
| `50-57` | `double` | `ki_current` cho vòng dòng |
| `58-65` | `double` | `kd_current` cho vòng dòng |
| `66-73` | `double` | `current_setpoint` để tune riêng vòng dòng |

`labview_comm.c` cũng chấp nhận packet cũ `66 bytes` chưa có `current_setpoint`; khi nhận dạng cũ, ESP32 tự đặt `current_setpoint = 0` để giữ chế độ cascade bình thường.

Ý nghĩa quan trọng:

- Nếu `current_setpoint > 0`, ESP32 vào **current tuning mode** và bỏ qua vòng tốc độ.
- Nếu `current_setpoint = 0`, hệ thống chạy cascade bình thường: vòng tốc độ tạo `current_setpoint` cho vòng dòng.

### 1a. Ba mode làm việc chính

| Mode | Mục đích | Field chính từ LabVIEW | Chân hoạt động | Ghi chú |
|---|---|---|---|---|
| **PID 2 vòng** | Điều khiển tốc độ ổn định theo cascade | `speed_pid_setpoint` / `set_speed`, `kp`, `ki`, `kd`, `kp_current`, `ki_current`, `kd_current` | `GPIO27` | Đây là đường PWM chính cho motor/driver; vòng tốc độ sinh `current_setpoint`, vòng dòng xuất PWM cuối |
| **Waveform test** | Tạo xung/sóng để thử đáp ứng hệ thống | `waveform_set_speed` hoặc tham số waveform riêng | `GPIO23` | Bỏ qua vòng dòng, chỉ phát PWM waveform/test riêng |
| **Throttle trực tiếp** | Chạy mở vòng theo ga | `pot_raw` | `GPIO25` | PWM phụ từ LabVIEW, dùng khi muốn chỉnh ga trực tiếp |
# Cascade PID BLDC Ver2

Phiên bản này triển khai điều khiển Cascade PID cho động cơ BLDC trên ESP32 (ESP-IDF).

Tóm tắt tính năng chính:

- Vòng tốc độ (speed PID) chạy định kỳ ~50 ms
- Vòng dòng (current PID) chạy định kỳ ~10 ms
- LabVIEW là nguồn chính cung cấp setpoint và hệ số PID (gains)
- Waveform generator nội bộ để test setpoint (xuất PWM debug trên `GPIO23`)
- Telemetry trả về LabVIEW để vẽ/ghi log

## Các điểm chính từ mã nguồn

- Cấu hình waveform và presets nằm trong `components/waveform/waveform_config.c`.
  - Các cờ nội bộ như `current_pid_enable`, `speed_pid_enable`, và `gpio23_waveform_output_enable` điều khiển hành vi waveform.
  - Mặc định preset hiện là `WAVEFORM_SHAPE_SQUARE` với `period_s = 10.0` (5s HIGH / 5s LOW).
- Hệ số PID: firmware lấy hệ số PID trực tiếp từ gói LabVIEW (`labview_rx_t`) trong `snapshot_rx()` — do đó quá trình tuning bằng LabVIEW (gửi kp/ki/kd) hoạt động ngay cả khi waveform mode bật.
- Khi `gpio23_waveform_output_enable = true`, waveform được xuất ra `GPIO23` bằng PWM (LEDC) để quan sát bằng oscilloscope/logic analyzer.

## Sơ đồ mapping chân (theo mã)

- `ENCODER_PIN` : `GPIO32` — Hall/encoder để tính RPM
- `ACS712` (ADC) : ADC1 channel / `GPIO34` — đo dòng
- `PWM_PIN` / PWM motor : `GPIO27` — PWM chính điều khiển driver
- `WAVEFORM_MODE_PWM_PIN` : `GPIO23` — PWM debug / waveform output
- `POT_PWM_OUTPUT_PIN` : `GPIO25` — PWM từ LabVIEW (throttle)
- UART: `UART0` dùng cho giao tiếp LabVIEW (gói nhị phân)

## Giao tiếp LabVIEW ↔ ESP32 (layout hiện tại)

LabVIEW gửi struct `labview_rx_t` (packed). Các trường quan trọng gồm:

- `int16_t pot_raw`
- `double waveform_set_speed`
- `double kp`, `ki`, `kd` (hệ số PID cho speed PID)
- `double set_speed`
- `double kp_current`, `ki_current`, `kd_current` (hệ số PID cho current PID)
- `double current_setpoint` (nếu > 0 → vào chế độ tune current)

Code hiện tại cập nhật `speed_cfg` và `current_cfg` từ các trường trên mỗi khi nhận packet, vì vậy gửi gains từ LabVIEW sẽ thay đổi PID ngay lập tức.

ESP32 gửi phản hồi qua struct `labview_tx_t` (17 trường) gồm: voltages, pot value, rpm, speed/current setpoints, pid errors/integrals/outputs, pwm final, v.v.

## Các chế độ hoạt động

- PID cascade (mặc định): `current_setpoint == 0` → speed PID chạy, sinh `current_setpoint` → current PID chạy → PWM motor ra `GPIO27`.
- Current tuning: `current_setpoint > 0` từ LabVIEW → current PID nhận setpoint trực tiếp, speed PID bị bỏ qua.
- Waveform test: bật `speed_pid_enable` hoặc `current_pid_enable` trong cấu hình waveform → firmware lấy setpoint từ waveform generator (map về dải RPM hoặc A) và vẫn chạy PID (closed-loop). Nếu `gpio23_waveform_output_enable` bật thì waveform cũng xuất ra `GPIO23` để quan sát.

## Telemetry

- `telemetry_task` gửi `labview_tx_t` về LabVIEW định kỳ (một số trường được cập nhật mỗi 10 ms). Dùng dữ liệu này để vẽ đồ thị đáp ứng.

## Cấu trúc mã nguồn

- `main/`
- `components/control/` — logic điều khiển, các task, vòng PID
- `components/current_measure/` — đọc ACS712
- `components/current_pid/` — triển khai PID dòng
- `components/speed_measure/` — đo encoder
- `components/speed_pid/` — triển khai PID tốc độ
- `components/pwm_out/` — helper xuất PWM
- `components/waveform/` — waveform generator + `waveform_config.c`
- `components/labview_comm/` — parsing/ framing gói UART
- `components/config/` — hằng số cấu hình phần cứng

## Build & flash

Dự án dùng ESP-IDF. Các lệnh phổ biến:

```cmd
idf.py build
idf.py -p COMx flash monitor
```

Thay `COMx` bằng cổng serial của board.

## CAN + Web dashboard

Project đã được mở rộng thêm một dịch vụ độc lập:

- `TWAI`/CAN reader để nhận frame từ bus CAN
- Wi-Fi `AP+STA`: phát AP mặc định và có thể đồng thời nối vào Wi-Fi ngoài
- Webserver tại `http://192.168.4.1/`
- API JSON tại `http://192.168.4.1/api/can`

Thông tin mặc định:

 - **Wi-Fi AP SSID**: `ESP32-CAN`
 - **Wi-Fi AP password**: `12345678`
- **Wi-Fi STA SSID/password**: cấu hình trong `components/can/can.cpp`
- **CAN pins**: `GPIO21` (TX) và `GPIO22` (RX)

Lưu ý:

- ESP32 cần **CAN transceiver** ngoài, không nối bus CAN trực tiếp vào chân ESP32.
- Nếu bạn muốn đổi chân CAN hoặc đổi sang `STA`/`AP+STA` với SSID cụ thể, mình có thể chỉnh tiếp.

## Ghi chú & hướng phát triển

- Mã nguồn giữ cấu hình waveform nội bộ trong `components/waveform` thay vì thêm nhiều trường vào gói LabVIEW. LabVIEW vẫn cung cấp các gains và setpoint.
- Tôi có thể thêm một UART debug (riêng, tách khỏi LabVIEW) để nhận lệnh ASCII runtime (bật/tắt waveform, đổi preset/period, override gains) — đây là tuỳ chọn, chưa được thêm vào.
- Để tái tạo biểu đồ có thể nghiệm (ví dụ T=5s, T=15s, T=30s), tôi có thể hiện thực một test sequence tự động và xuất CSV telemetry.

## Quy trình tune (khuyến nghị)

1. Tune vòng dòng (current) trước:
  - Trên LabVIEW gửi `current_setpoint > 0` và các giá trị `kp_current/ki_current/kd_current`.
  - Bắt đầu với `kd = 0`, `ki = 0`, tăng `kp` từ nhỏ đến khi đáp ứng tốt, sau đó thêm `ki` nhỏ nếu cần.
2. Tune vòng tốc độ (speed):
  - Đặt `current_setpoint = 0`, gửi `set_speed` hoặc dùng waveform để test, tune `kp/ki/kd` cho vòng tốc độ.
3. Kiểm tra cascade:
  - Chạy đồng thời cả hai vòng, đảm bảo vòng dòng nhanh hơn vòng tốc độ và hệ thống không dao động.

---

Bạn muốn tôi làm tiếp gì (chọn một):
- thêm UART debug để điều khiển runtime (khuyến nghị),
- hay thêm test sequence tự động + CSV telemetry để lấy dữ liệu vẽ biểu đồ.

Hãy chọn phương án và tôi sẽ tiếp tục thực hiện.
- PWM motor xuất qua `GPIO27`
>>>>>>> d0e791139c00291b94c0a81d0df77d20ad6988d6
