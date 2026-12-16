# CAN Protocol Reference

**Bus:** 500 kbps (TWAI, default `GPIO21` TX / `GPIO22` RX). The VESC uses 29-bit extended IDs
(`(cmd << 8) | target_id`, default `TARGET_VESC_ID = 5`, `ESP32_CAN_ID = 10`); the BMS uses 11-bit
standard IDs (`0x200`, `0x201`). Both share one bus.

**Conventions:** byte order is **big-endian (MSB first)**. Signed fields are two's complement
(`int8`, `int16`, `int32`); unsigned fields are `uint8`, `uint16`.

---

## 1. Frames received from the VESC (telemetry)

| Frame | ID (29-bit) | Period | Content (bytes → field, type, scaling) |
|-------|-------------|--------|-----------------------------------------|
| **STATUS_1** | `cmd = 9` (`0x000009xx`) | Sent periodically by the VESC | `0–3`: `erpm` (`int32`, divided by `MOTOR_POLE_PAIRS = 15` → `rpm`)<br>`4–5`: `motor_current` (`int16`, `/ 10.0` → A)<br>`6–7`: `duty` (`int16`, `/ 1000.0` → `-1.0..1.0`)<br>*(Fallback: if `input_current == 0` and `duty > 0`, then `input_current = motor_current * duty`)* |
| **STATUS_2** | `cmd = 14` (`0x00000Exx`) | Sent periodically by the VESC | `0–3`: `amp_hours` (`int32`, `/ 10000.0` → Ah)<br>`4–7`: `amp_hours_charged` *(unused)* |
| **STATUS_3** | `cmd = 15` (`0x00000Fxx`) | Sent periodically by the VESC | `0–3`: `watt_hours` (`int32`, `/ 10000.0` → Wh)<br>`4–7`: `watt_hours_charged` *(unused)* |
| **STATUS_4** | `cmd = 16` (`0x000010xx`) | Sent periodically by the VESC | `0–1`: `temp_fet` (`int16`, `/ 10.0` → °C)<br>`2–3`: `temp_motor` (`int16`, `/ 10.0` → °C)<br>`4–5`: `input_current` (`int16`, `/ 10.0` → A)<br>`6–7`: `pid_pos` (`int16`, `/ 50.0`) |
| **STATUS_5** | `cmd = 27` (`0x00001Bxx`, DLC ≥ 6) | Sent periodically by the VESC | `0–3`: `tacho` (`int32`, `× 1`)<br>`4–5`: `input_voltage` (`int16`, `/ 10.0` → V)<br>`6` *(if DLC ≥ 7)*: `fault_code` (`uint8`) |
| **STATUS_6** | `cmd = 58` (`0x00003Axx`) | Sent periodically by the VESC | `0–1`: `adc1` (`int16`, `/ 1000.0` → V, VESC throttle input)<br>`2–3`: `adc2` (`int16`, `/ 1000.0` → V)<br>`4–5`: `adc3` (`int16`, `/ 1000.0` → V)<br>`6–7`: `ppm` (`int16`, `/ 1000.0`) |

<p align="center"><img src="images/can-capture-status.png" width="760" alt="CAN Monitor decoding VESC STATUS frames"></p>
<p align="center"><em>Figure 1. CAN Monitor page of the dashboard decoding the VESC frames STATUS_1, 2, 4, 5 and 6 (extended IDs 0x…905, 0xE05, 0x1005, 0x1B05, 0x3A05) and a PROCESS_RX_BUFFER frame (0x70A).</em></p>

### Multi-frame buffers (`PROCESS_RX_BUFFER`)
- `cmd = 5` (`CAN_PACKET_FILL_RX_BUFFER`): `data[0] = offset`; `data[1..DLC-1]` is copied into the
  buffer `s_rx_buffer[256]`.
- `cmd = 7` (`CAN_PACKET_PROCESS_RX_BUFFER`, DLC ≥ 6): `data[0] = sender_id`, `data[1] = send_flag`,
  `data[2..3] = len` (`uint16`, big-endian), `data[4..5] = crc_expected` (`uint16`, big-endian).
  The firmware computes `crc16_ccitt(s_rx_buffer, len)` (polynomial `0x1021`, init `0x0000`). If the
  CRC matches:
  - `s_rx_buffer[0] == 4` (`COMM_GET_VALUES`): `fault_code = s_rx_buffer[53]` if `len > 53`, otherwise `0`.
  - `s_rx_buffer[0] == 50` (`COMM_GET_VALUES_SELECTIVE`, `len >= 6`): `fault_code = s_rx_buffer[5]`.
- `cmd = 8` (`CAN_PACKET_PROCESS_SHORT_BUFFER`) also yields the `fault_code` directly when the reply
  is short (`echoCmd == 50` at `data[7]`, `echoCmd == 4` at `data[3]`).

<p align="center"><img src="images/vesc-get-values-layout.png" width="760" alt="Layout of the COMM_GET_VALUES response"></p>
<p align="center"><em>Figure 2. Layout of the <code>COMM_GET_VALUES</code> response. The first column is the byte offset of each row; the Fault Code is the 5th byte of the row starting at offset 49, which is index 53 of the buffer.</em></p>

### Polling `COMM_GET_VALUES`
The ESP32 sends a frame with `cmd = 8` to ID `0x00000805`, with a 3-byte payload
`[ESP32_CAN_ID = 10, send_reply = 0x01, COMM_GET_VALUES = 0x04]`, at **5 Hz (every 200 ms)** to
catch transient faults.

### Fault codes
Values of `fault_code` used by the project:

| Code | Name | Meaning |
|:----:|------|---------|
| 0 | `FAULT_CODE_NONE` | Normal operation |
| 1 | `FAULT_CODE_OVER_VOLTAGE` | Battery over-voltage |
| 2 | `FAULT_CODE_UNDER_VOLTAGE` | Battery under-voltage |
| 3 | `FAULT_CODE_DRV` | Hardware fault of the gate-driver IC (DRV) |
| 4 | `FAULT_CODE_ABS_OVER_CURRENT` | Absolute over-current |
| 5 | `FAULT_CODE_OVER_TEMP_FET` | MOSFET over-temperature |
| 6 | `FAULT_CODE_OVER_TEMP_MOTOR` | Motor over-temperature |

---

## 2. Frames sent to the VESC (commands)

*(All use a 29-bit extended ID `(packet_id << 8) | 5`, DLC = 4, payload `int32` big-endian.)*

| Command | ID (29-bit) | Unit / scaling | When it is sent |
|---------|-------------|----------------|-----------------|
| **Set Current** | `cmd = 1` (`0x00000105`) | `amps × 1000` (mA) | **50 Hz** while the VESC is online: physical throttle, virtual `MODE_CURRENT`, or `0 A` during lockout or before the safety-start interlock is passed |
| **Set Current Brake** | `cmd = 2` (`0x00000205`) | `amps × 1000` (mA, positive) | **50 Hz** while the physical brake (`GPIO18`) is pressed or the virtual brake is active from the web UI |
| **Set Duty** | `cmd = 0` (`0x00000005`) | `duty × 100000` (`-1.0..1.0`) | **50 Hz** while Virtual Mode is in `MODE_DUTY` |
| **Set RPM** | `cmd = 3` (`0x00000305`) | `erpm × 1` (ERPM) | **50 Hz** while Virtual Mode is in `MODE_RPM` |

---

## 3. BMS frames (11-bit standard ID)

| Frame | ID (11-bit) | Period | Content (bytes → field, type, scaling) | "Unknown" value |
|-------|-------------|--------|-----------------------------------------|-----------------|
| **Status** | `0x200` (DLC 8) | 100 ms | `0–1`: total voltage (`uint16 × 0.01 V`)<br>`2–3`: pack current (`int16 × 0.01 A`, `> 0` is discharge)<br>`4`: system SOC (`uint8`, `1 %`)<br>`5`: state (`uint8`: `0 INIT`, `1 IDLE`, `2 DISCHARGE`, `3 CHARGE`, `4 FAULT`)<br>`6`: fault flags (`uint8` bitmask: `0x01` OV, `0x02` UV, `0x04` OT, `0x08` OC, `0x10` slave lost, `0x20` relay open, `0x40` manual off, `0x80` internal error)<br>`7`: `alive_counter` (`uint8`, `+1` per frame) | Current = `-32768` (`current_valid = false`, `current_a = 0`)<br>SOC = `0xFF` (`sys_soc = -1`) |
| **Pack** | `0x201` (DLC 8) | 100 ms (one battery per frame, in rotation) | `0`: battery index (`uint8`, `0..count-1`)<br>`1–2`: battery voltage (`uint16 × 0.01 V`)<br>`3`: battery SOC (`uint8`, `1 %`)<br>`4`: battery temperature (`int8`, `1 °C`)<br>`5`: battery fault flags (`uint8`, bits `0..2`)<br>`6`: `online` (`uint8`, `0/1`)<br>`7`: `pack_count` (`uint8`) | SOC = `0xFF` (`soc = -1`)<br>Temperature = `0x80` (`-128` → `temp_c = -1000`) |

<p align="center"><img src="images/verify-bms-integration.png" width="760" alt="BMS data decoded from CAN"></p>
<p align="center"><em>Figure 3. BMS Data page decoding the frames <code>0x200</code> and <code>0x201</code>.</em></p>

---

## 4. Bus error handling
- **Non-blocking transmit:** `twai_transmit(&message, 0)` (timeout `0` ticks, `tx_queue_len = 5`,
  `rx_queue_len = 20`), so the CPU does not stall when the bus is offline.
- **`BUS_OFF` detection and recovery:** the `can_status` task calls `twai_get_status_info()` every
  **2000 ms**; when `status.state == TWAI_STATE_BUS_OFF` it calls `twai_initiate_recovery()`.
- **Receive timeouts:**
  - `CanRouter::task()` calls `receive(..., 1000 ms)` (not `portMAX_DELAY`), so it wakes up
    periodically to feed the Task Watchdog (`esp_task_wdt_reset()`) when the bus is idle.
  - **VESC timeout:** no frame for more than **1.5 s** (`1,500,000 µs`) → `connected = false` →
    `throttle_task` enters **lockout** (current cut to `0 A` immediately; the safety-start interlock
    must be passed again).
  - **BMS timeout:** no frame for more than **2.0 s** (`2,000,000 µs`) → `connected = false`.

<p align="center"><img src="images/can-loss-lockout.png" width="760" alt="Dashboard after CAN link loss"></p>
<p align="center"><em>Figure 4. Dashboard after the CAN link is lost: Controller, Motor, CAN Bus and Fault all show Offline, and current and speed read zero.</em></p>
