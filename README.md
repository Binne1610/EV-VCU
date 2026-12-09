# EV-VCU — Vehicle Control Unit for BLDC Electric Vehicles

![ESP-IDF](https://img.shields.io/badge/ESP--IDF-v5.x-E7352C?logo=espressif&logoColor=white)
![Language](https://img.shields.io/badge/C%2B%2B%20%2F%20C-FreeRTOS-00599C?logo=cplusplus&logoColor=white)
![CAN Bus](https://img.shields.io/badge/CAN%20Bus-TWAI%20500kbps-2EA44F)
![Frontend](https://img.shields.io/badge/Web%20UI-WebSocket%20%2B%20ECharts-3B82F6)
![License](https://img.shields.io/badge/License-MIT-yellow)

Firmware for a supervisory **Vehicle Control Unit (VCU)** on **ESP32 (ESP-IDF v5.x / FreeRTOS)**.
It sits above a **VESC** motor controller and a **BMS** on a shared **500 kbps CAN (TWAI) bus**:
it reads throttle, brake and gear inputs, applies Eco / Normal / Sport limits, enforces
multi-layer safety protections, and serves a real-time web dashboard over Wi-Fi and WebSocket.
 
> **Scope:** commutation and FOC current control are performed by the VESC. This firmware
> does not replace them; it provides the supervisory layer: command shaping, derating,
> fault handling, telemetry and user interface.

**Contents:** [Demo](#demo) · [Specifications](#specifications) · [System Architecture](#system-architecture) · [Hardware](#hardware) · [Software Design](#software-design) · [Project Structure](#project-structure) · [Getting Started](#getting-started) · [Verification](#verification) · [Limitations](#limitations-and-known-issues) · [Future Improvements](#future-improvements)

## Demo

*Click a video thumbnail to watch it on YouTube.*

<table>
  <tr>
    <th colspan="2" align="center">Test bench</th>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/images/bench-setup-1.jpg" width="840" alt="VCU on the test bench"></td>
  </tr>
  <tr>
    <th align="center">Admin dashboard</th>
    <th align="center">Guest dashboard (read-only)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/dashboard-admin.png" width="420" alt="Admin dashboard"></td>
    <td align="center"><img src="docs/images/dashboard-user.png" width="420" alt="Guest dashboard"></td>
  </tr>
  <tr>
    <th align="center">Demo 1: Web control</th>
    <th align="center">Demo 2: Physical control</th>
  </tr>
  <tr>
    <td align="center">
      <a href="https://youtu.be/6iRklleuL78"><img src="docs/images/demo-1-web-control-thumb.png" width="420" alt="Watch Demo 1 on YouTube"></a><br>
      <a href="https://youtu.be/6iRklleuL78"><img src="https://img.shields.io/badge/Watch_on_YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="Watch on YouTube"></a>
    </td>
    <td align="center">
      <a href="https://youtu.be/PfX0fM9IE0Q"><img src="docs/images/demo-2-physical-control-thumb.png" width="420" alt="Watch Demo 2 on YouTube"></a><br>
      <a href="https://youtu.be/PfX0fM9IE0Q"><img src="https://img.shields.io/badge/Watch_on_YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="Watch on YouTube"></a>
    </td>
  </tr>
</table>

---

## Specifications
 
| Item | Value |
|------|-------|
| CAN bus | 500 kbps TWAI; VESC on 29-bit extended IDs, BMS on 11-bit standard IDs |
| Control loop | 50 Hz (20 ms) while the VESC is online |
| VESC poll (`COMM_GET_VALUES`) | 5 Hz |
| Link timeout | VESC 1.5 s (lockout), BMS 2.0 s |
| Default limits | 40 A forward, 15 A reverse, 60 A/s slew, 60,000 ERPM |
| Default derating thresholds | Vbat 42 V → 39 V, MOSFET 85 °C → 100 °C (linear); emergency latch at 37 V / 110 °C / +15 % overspeed. All configurable at runtime from the admin UI |
 
**Reference documents**
- [CAN protocol reference](docs/can_protocol.md): frame IDs, byte layouts, scaling, bus error handling
- [Safety monitor and derating FSM](docs/safety_fsm.md): states, thresholds, design rationale
- [Verification report](docs/verification.md): measurements with evidence
 
---

## System Architecture

```mermaid
flowchart LR
    subgraph Inputs["Physical & Remote Inputs"]
        TH["Analog Throttle\n(GPIO34 / ADC1_CH6)"]
        SW["Brake / Fwd / Rev\n(GPIO18, 19, 23)"]
        WEB_IN["Web Dashboard\n(Virtual Throttle / Modes)"]
    end
 
    subgraph ESP32["ESP32 Firmware (FreeRTOS)"]
        MC["motor_control\n50 Hz Loop + Slew Limiter\nEco / Normal / Sport"]
        SM["safety_monitor\nDerating + Latch FSM"]
        CR["can_core\nCanDriver + CanRouter\n(500 kbps TWAI)"]
        VC["vesc_can\nTelemetry + 5 Hz Poll"]
        BC["bms_can\nPack & Status Decoder"]
        WS["web + wifi\nHTTP + WebSocket Server"]
    end
 
    subgraph Bus["CAN Bus (GPIO21 TX / GPIO22 RX)"]
        VESC["VESC Motor Controller\n(Extended 29-bit ID)"]
        BMS["Battery Management System\n(Standard 11-bit ID)"]
    end
 
    TH --> MC
    SW --> MC
    WEB_IN <-->|JSON / WebSocket| WS
    WS <--> MC
    MC <--> SM
    MC -->|Set Current / Brake / Duty / RPM| CR
    CR <-->|TWAI| VESC
    CR <-->|TWAI| BMS
    CR -->|EXT Frames| VC
    CR -->|STD Frames| BC
    VC --> SM
    VC --> WS
    BC --> WS
```

---

## Hardware
 
### Pinout (default)
 
| Signal | ESP32 Pin | Mode / Notes |
| :--- | :--- | :--- |
| **CAN TX** | `GPIO21` | TWAI TX @ 500 kbps (configurable via NVS) |
| **CAN RX** | `GPIO22` | TWAI RX @ 500 kbps (configurable via NVS) |
| **Throttle Input** | `GPIO34` (`ADC1_CH6`) | Analog 0–3.3 V (voltage-divided 0.8–4.2 V Hall throttle, 3% deadzone) |
| **Brake Switch** | `GPIO18` | Digital input, active LOW (internal pull-up) |
| **Forward Switch** | `GPIO19` | Digital input, active LOW (internal pull-up) |
| **Reverse Switch** | `GPIO23` | Digital input, active LOW (internal pull-up) |
 
> **Neutral gear:** engaged automatically when neither the Forward nor the Reverse switch is active.

### Test platform
 
| Component | Used in this project |
| :--- | :--- |
| Motor controller | VESC Flipsky 75100 V2 |
| Motor | QS260 1500 W BLDC hub motor, mounted on a wheel stand |
| Battery | 5 × 12 V VRLA pack (60 V nominal) with a separate distributed BMS |
| Measurement | ESP32 serial telemetry (`CSV_PLOT` / `ESP_LOGI`), web dashboard, oscilloscope, PCAN-View |
 
Default safety thresholds are tuned for the voltage sag of the pack in use (the 60 V pack reads about
47 V at 25 A), so set them from the admin UI before driving a different battery.
 
---

## Software Design
 
### Task model (FreeRTOS)
 
| Task | Priority | Period | Role |
| :--- | :---: | :--- | :--- |
| `throttle_ctrl` | 5 | 20 ms (100 ms while the VESC is offline) | Throttle, FSM, safety derating, command output |
| `can_router` | 5 | Event-driven (1 s RX timeout) | Routes STD / EXT frames, feeds the watchdog |
| `can_status` | 3 | 2 s | Detects `BUS_OFF` and starts recovery |
| `ws_bcast` | 1 | 200 ms | Telemetry broadcast to the dashboard over WebSocket |
 
### 1. Dual-protocol CAN router (`can_core`, `vesc_can`, `bms_can`)
- **500 kbps TWAI driver** with non-blocking TX (`0`-tick timeout) to prevent CPU stalls when the bus is offline, plus automatic `BUS_OFF` detection and recovery.
- **`CanRouter`** separates **extended 29-bit frames** (VESC) from **standard 11-bit frames** (BMS) on a shared bus, with bounded RX timeouts so the Task Watchdog is fed periodically.
- **VESC telemetry and polling:** decodes `STATUS_1`–`STATUS_6`, reassembles multi-frame `PROCESS_RX_BUFFER` payloads with **CRC16-CCITT** verification, and polls `COMM_GET_VALUES` at 5 Hz to catch transient faults.
 
### 2. Multi-layer safety state machine (`safety_monitor`)
- **Safety-start interlock:** throttle must be `< 2%` at boot and after every lockout release, to prevent unintended acceleration.
- **Hardware and link lockout:** current is cut to `0 A` immediately (bypassing slew ramping) on an active VESC fault or a CAN link timeout (`> 1.5 s`).
- **Supervisory derating FSM** (`NORMAL` → `WARNING` → `LIMP_HOME` → `EMERGENCY`). The dashboard shows `WARNING` as `ALARM`.
  - Current is derated linearly under **low battery voltage**, **MOSFET over-temperature** and **overspeed (ERPM)**.
  - **Settle time:** after a state is entered it is held for at least 2 s before the limit is relaxed, to prevent chattering.
  - **Emergency latch:** `EMERGENCY` stays latched until an admin resets it explicitly.
 
### 3. Drive modes and slew-rate limiting (`motor_control`)
`throttle_control` runs at **50 Hz** (`20 ms`) while the VESC is online and applies dynamic multipliers to the base limits (default 40 A forward, 15 A reverse, 60 A/s slew, 60,000 ERPM) without changing the configuration stored in NVS:
 
| Mode | Current (`mode_current_mul`) | Speed (`mode_erpm_mul`) | Slew (`mode_slew_mul`) | Behavior |
| :--- | :---: | :---: | :---: | :--- |
| **Eco (`0`)** | `0.5x` (20 A) | `0.6x` (36k ERPM) | `0.5x` (30 A/s) | Smooth acceleration, energy saving |
| **Normal (`1`)** | `1.0x` (40 A) | `1.0x` (60k ERPM) | `1.0x` (60 A/s) | Balanced daily riding (default) |
| **Sport (`2`)** | `1.0x` (40 A) | `1.0x` (60k ERPM) | `2.0x` (120 A/s) | Faster throttle response within safe limits |
 
- **Brake priority:** physical or virtual braking overrides the drive-mode multipliers and applies `brake_current_a` (`20 A`) at `2.0x` the base slew rate.
- **Virtual mode (web override):** remote Current / Duty / ERPM commands with a **60 s** WebSocket inactivity timeout.
- **NVS persistence:** soft limits and CAN pinouts are stored in the `motor_cfg` / `storage` namespaces.
 
### 4. Embedded web server and asset pipeline (`web`, `wifi`, `tools`)
- **Wi-Fi AP / AP+STA:** default access point `Motor Monitor` at `192.168.4.1`, with optional STA mode and no DHCP conflicts.
- **Session-based auth:** random 128-bit hex tokens (30 min TTL) validated at the WebSocket handshake (`/ws?token=...`) separate **Admin** (control) from **Guest** (read-only) clients.
- **Resilient streaming:** mutex-safe client snapshotting (no send deadlocks), 45 s heartbeat purging, ~10 Hz rate-limited CAN frame forwarding, and chunked HTTP responses that yield the CPU.
- **Zero-filesystem asset embedding:** `tools/embed_assets.py` minifies and gzips the frontend (`HTML`, `CSS`, `JS`, `ECharts`) into `components/web/web_assets.cpp`, with 24-hour browser caching for `/lib/`.
 
---

## Key Engineering Highlights

### 1. Dual-Protocol CAN Bus Router (`can_core`, `vesc_can`, `bms_can`)
- **500 kbps TWAI Driver** with non-blocking TX (`0`-tick timeout) to prevent CPU stalls when the CAN bus is offline, plus automatic `BUS_OFF` detection and recovery.
- **`CanRouter`** separates **Extended 29-bit frames** (VESC) and **Standard 11-bit frames** (BMS) on a shared bus, with bounded RX timeouts for periodic Task Watchdog (TWDT) feeding.
- **VESC Telemetry & Polling**: Decodes `STATUS_1`–`STATUS_6` frames, reassembles multi-frame `PROCESS_RX_BUFFER` payloads with **CRC16-CCITT** verification, and polls `COMM_GET_VALUES` at 5 Hz to catch transient faults.

### 2. Multi-Layer Safety State Machine (`safety_monitor`)
- **Safety-Start Interlock**: Requires throttle `< 2%` on boot and after every lockout release to prevent unintended acceleration.
- **Hardware/Link Lockout**: Immediately cuts motor current (`0 A`, bypassing slew ramping) on active VESC faults or CAN link timeout (`> 1.5 s`).
- **Supervisory Derating FSM** (`NORMAL` → `WARNING` → `LIMP_HOME` → `EMERGENCY`):
  - Linearly derates output current under **low battery voltage**, **MOSFET over-temperature**, and **overspeed (ERPM)** conditions.
  - Implements **value hysteresis** and **2 s settle-time hysteresis** to prevent state chattering, plus an **Emergency Latch** requiring an explicit reset.

### 3. Dynamic Drive Modes & Slew-Rate Limiting (`motor_control`)
Running at **50 Hz** (`20 ms` period) when VESC is online, `throttle_control` applies dynamic scaling multipliers to base limits (default: `40 A` forward, `15 A` reverse, `60 A/s` slew rate, `60,000 ERPM` max) without mutating stored NVS configuration:

| Mode | Current Limit (`mode_current_mul`) | Speed Limit (`mode_erpm_mul`) | Slew Rate (`mode_slew_mul`) | Behavior |
| :--- | :---: | :---: | :---: | :--- |
| **Eco (`0`)** | `0.5x` (20 A) | `0.6x` (36k ERPM) | `0.5x` (30 A/s) | Smooth acceleration & energy saving |
| **Normal (`1`)** | `1.0x` (40 A) | `1.0x` (60k ERPM) | `1.0x` (60 A/s) | Balanced daily riding (default) |
| **Sport (`2`)** | `1.0x` (40 A) | `1.0x` (60k ERPM) | `2.0x` (120 A/s) | Fast throttle response within safe limits |

- **Brake Priority**: Physical or virtual braking overrides drive-mode multipliers and applies `brake_current_a` (`20 A`) at `2.0x` base slew rate.
- **Virtual Mode (Web Override)**: Supports remote Current / Duty / ERPM commands with a **60 s** WebSocket inactivity timeout.
- **NVS Persistence**: Soft limits and CAN pinouts are stored in ESP32 NVS (`motor_cfg` / `storage` namespaces).

### 4. Embedded Web Server & Asset Pipeline (`web`, `wifi`, `tools`)
- **Wi-Fi AP / AP+STA**: Hosts a default Access Point (`Motor Monitor` at `192.168.4.1`) with optional STA mode without DHCP conflicts.
- **Session-Based Auth**: Random 128-bit hex tokens (`30 min` TTL) validated at WebSocket handshake (`/ws?token=...`) to separate **Admin** (control) and **Guest** (read-only) clients.
- **Resilient Streaming**: Mutex-safe client snapshotting (preventing send deadlocks), 45 s heartbeat purging, ~10 Hz rate-limited CAN frame forwarding, and chunked HTTP responses with CPU yielding.
- **Zero-Filesystem Asset Embedding**: `tools/embed_assets.py` minifies/gzips frontend assets (`HTML`, `CSS`, `JS`, `ECharts`) into `components/web/web_assets.cpp` with 24-hour browser caching for `/lib/`.

---

## Verification

Tested on the bench with a 60V battery supply, VESC Flipsky 75100 V2, and QS260 1500W BLDC motor. Measured via ESP32 serial telemetry (CSV_PLOT / ESP_LOGI), WebDashboard and Oscilloscope/ PCAN-View. Threshold tests were run without motor load, with thresholds shifted to emulate a weak battery.

### 1. Task periods

**Setup.** Task activity captured on the bench while the full firmware was running.

<p align="center"><img src="docs/images/loop-timing.png" width="760" alt="Task period capture"></p>
<p align="center"><em>Figure 1. Captured activity of the control and monitoring tasks.</em></p>

**Result.** Control task every 20 ms (50 Hz); monitoring and web broadcast every 200 ms (5 Hz).

**What it shows.** The control loop runs ten times faster than the telemetry path, so JSON
and WebSocket work does not delay throttle handling or the safety checks.

---

### 2. Current-limit formula

**Setup.** No motor load. Vstart = 58 V, Vend = 56 V, Imax = 1.5 A, Imin = 1.2 A. The battery
voltage was stepped through four values and the limit read from the serial terminal.

<p align="center"><img src="docs/images/verify-current-limit.png" width="760" alt="Current limit versus battery voltage"></p>
<p align="center"><em>Figure 2. Current limit reported by the firmware at each test voltage.</em></p>

**Result.** `I_limit = Imin + Ratio × (Imax − Imin)`, with `Ratio = (V − Vend) / (Vstart − Vend)` clamped to 0–1.

| Battery voltage | Ratio | Expected I_limit | Measured I_limit |
|:---:|:---:|:---:|:---:|
| 59.0 V | 1.00 | 1.500 A | 1.500 A |
| 57.7 V | 0.85 | 1.455 A | 1.460 A |
| 56.3 V | 0.15 | 1.245 A | 1.250 A |
| 55.2 V | 0.00 | 1.200 A | 1.200 A |

**What it shows.** The limit falls linearly between the two voltage thresholds and never drops
below Imin, so the vehicle keeps a minimum drive current instead of cutting out abruptly.

---

### 3. Voltage-threshold states

**Setup.** No motor load. Five threshold sets (normal, warning, sloping limit, floor,
emergency) were applied in turn to emulate a weak battery without discharging the pack.

<p align="center"><img src="docs/images/verify-threshold-states.png" width="760" alt="Current limit across threshold sets"></p>
<p align="center"><em>Figure 3. Current limit response for the five threshold sets.</em></p>

**Result.** NORMAL, WARNING, LIMP-HOME (sloping), LIMP-HOME (floor) and EMERGENCY were all
observed, in that order.

**What it shows.** The state machine reacts to the configured voltage thresholds. Below
Cutoff_Start the limit decreases along the slope and reaches its minimum at Cutoff_End. When
the voltage rises again, the limit rises with it.

---

### 4. Noise rejection

**Setup.** Battery voltage oscillating between 54.1 V and 54.5 V near a threshold.

<p align="center"><img src="docs/images/verify-hysteresis.png" width="760" alt="Derate factor under voltage noise"></p>
<p align="center"><em>Figure 4. Battery voltage (green) and derate factor (blue) under noise.</em></p>

**Result.** The derate factor stayed at about 0.85 while the input varied by 0.4 V.

**What it shows.** Small voltage ripple does not make the current limit jitter. This test
covers noise in a narrow band; it does not isolate the 2 s settle time at each state threshold.

---

### 5. Emergency stop

**Setup.** Emergency button on the web dashboard, full model with the wheel on the stand.

<p align="center"><img src="docs/images/verify-emergency-stop.png" width="760" alt="Emergency stop on the dashboard"></p>
<p align="center"><em>Figure 5. Dashboard after the emergency stop.</em></p>

**Result.** Fault latched, motor at 0 RPM, current 0 A.

**What it shows.** A single command cuts drive current and holds the fault until an admin
resets it from the web UI. Persistence after the original fault clears was not verified separately.

---

### 6. VESC fault path

**Setup.** MOSFET over-temperature simulated with VESC Tool.

<p align="center"><img src="docs/images/verify-vesc-fault.png" width="760" alt="VESC fault shown on the dashboard"></p>
<p align="center"><em>Figure 6. Fault page of the dashboard with fault history.</em></p>

**Result.** The VESC cut power on its own and its LED blink count matched the fault table.
The dashboard turned red and logged the fault with time and cause.

**What it shows.** Hardware faults are detected by the VESC first and then reach the ESP32
through the 5 Hz `COMM_GET_VALUES` poll, which triggers the lockout and the fault history.

---

### 7. BMS integration

**Setup.** Real BMS (five 12 V batteries) connected on the same CAN bus.

<p align="center"><img src="docs/images/verify-bms-integration.png" width="760" alt="BMS data page"></p>
<p align="center"><em>Figure 7. BMS Data page decoded from CAN frames 0x200 and 0x201.</em></p>

**Result.** All five batteries ONLINE at 12.54, 12.54, 11.79, 11.66 and 11.85 V, 24–25 °C,
fault flags 0x00, with a 0.880 V spread between the highest and lowest battery.

**What it shows.** The VCU decodes both BMS frames correctly and shows per-battery data next
to the motor telemetry.

---

### 8. Normal drive

**Setup.** Throttle forward, wheel on the stand, 60 V battery pack.

<p align="center"><img src="docs/images/verify-normal-drive.png" width="760" alt="Dashboard during normal drive"></p>
<p align="center"><em>Figure 8. Dashboard while driving.</em></p>

**Result.** 3891 RPM, 28.6 A, controller online, motor running, pack voltage 46.6 V.

**What it shows.** End-to-end operation from throttle to motor with live telemetry. The pack
voltage reads 46.6 V under 28 A, against about 60 V at rest (sum of the batteries in Test 7),
so safety thresholds must be set for the loaded voltage of the pack in use.

---

## Project Structure

```text
EV-VCU/
├── main/
│   └── main.cpp                  # System initialization & module startup sequence
├── components/
│   ├── can_core/                 # TWAI hardware driver & STD/EXT CAN frame router
│   ├── vesc_can/                 # VESC polling, CRC16 RX buffer & STATUS_1..6 parser
│   ├── bms_can/                  # BMS Standard CAN status & pack telemetry decoder
│   ├── motor_control/            # 50 Hz throttle loop, drive modes, NVS limits, VESC cmds
│   ├── safety_monitor/           # Safety-start, derating curves, hysteresis & emergency latch
│   ├── web/                      # HTTP/WebSocket server, session auth & www/ frontend
│   └── wifi/                     # Wi-Fi AP / AP+STA manager
├── tools/
│   └── embed_assets.py           # Bundles & gzips web/www/ into web_assets.cpp
├── partitions.csv                # Custom ESP32 flash partition table
├── sdkconfig.defaults            # Base ESP-IDF configuration
└── CMakeLists.txt
```

---

## Getting Started

### Prerequisites
- **ESP-IDF v5.x** installed and exported in your terminal (`idf.py` available)
- **Python 3.x** (required only if you modify files in `components/web/www/` and need to regenerate embedded assets)

### Build & Flash

1. *(Optional)* If you modified any Web UI files under `components/web/www/`, regenerate `web_assets.cpp`:
   ```bash
   python tools/embed_assets.py components/web/www components/web/web_assets.cpp
   ```

2. Build and flash the firmware to ESP32:
   ```bash
   idf.py build
   idf.py -p COMx flash monitor
   ```
   *(Replace `COMx` with your serial port, e.g. `COM3` or `/dev/ttyUSB0`.)*

3. Connect to the ESP32 Wi-Fi Access Point:
   - **SSID**: `Motor Monitor`
   - **Password**: `12345678`
   - **Dashboard URL**: `http://bldc.vn`

---
### Limitations
- Bench and wheel-stand tests only; not tested on a vehicle under road load.
- Threshold tests were run without load, with thresholds shifted instead of driving the pack down.
- Persistence of the EMERGENCY latch after the fault clears was not verified separately, and hysteresis was tested under voltage noise only.
- Reverse, neutral and brake states were not captured separately.
- The control loop uses vTaskDelay(20 ms) (soft real-time) and tasks are not pinned to a core, so slight jitter can occur during heavy Wi-Fi or chunked asset transfers.
- Fault history is kept in RAM and is lost on power cycle; there is no SD-card blackbox yet.
- MOTOR_POLE_PAIRS (15) and the nominal battery capacity (30 Ah in bms.js) are hardcoded and must be adjusted per motor and pack.

---
## Future Improvements
- Over-the-air (OTA) firmware updates via the web UI
- Non-volatile fault history and an SD-card / ring-buffer blackbox for post-mortem analysis
- Configurable CAN IDs and VESC baud rate from the Settings page
- Derating curves editable by the admin from the web UI

## Part of a larger system
 
This repository is the vehicle-side controller of a two-unit EV model. The battery side is a separate project:
 
- **Distributed lead-acid BMS** (five local monitors, central controller, contactor): [BMS-Lead-acid-battery]. It publishes the `0x200` and `0x201` frames decoded.
 
## License
 
MIT. See [LICENSE](LICENSE).
