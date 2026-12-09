# EV-VCU — Vehicle Control Unit for BLDC Electric Vehicles

![ESP-IDF](https://img.shields.io/badge/ESP--IDF-v5.x-E7352C?logo=espressif&logoColor=white)
![Language](https://img.shields.io/badge/C%2B%2B%20%2F%20C-FreeRTOS-00599C?logo=cplusplus&logoColor=white)
![CAN Bus](https://img.shields.io/badge/CAN%20Bus-TWAI%20500kbps-2EA44F)
![Frontend](https://img.shields.io/badge/Web%20UI-WebSocket%20%2B%20ECharts-3B82F6)

A supervisory controller **Vehicle Control Unit (VCU)** firmware for **ESP32 (ESP-IDF v5.x / FreeRTOS)**.
It sits above a **VESC** motor controller and a **BMS** on a **500 kbps CAN (TWAI) bus**:
it reads throttle, brake and gear inputs, applies Eco / Normal / Sport limits, enforces
multi-layer safety protections, and serves a real-time web dashboard over Wi-Fi and WebSocket.

> **Scope:** commutation and FOC current control are performed by the VESC. This firmware
> does not replace them; it provides the supervisory layer: command shaping, derating,
> fault handling, telemetry and user interface.

---
## Specifications

| Item | Value |
|------|-------|
| CAN bus | 500 kbps TWAI; VESC on 29-bit extended IDs, BMS on 11-bit standard IDs |
| Control loop | 50 Hz (20 ms) while VESC is online |
| VESC poll (`COMM_GET_VALUES`) | 5 Hz |
| Link timeout | VESC 1.5 s (lockout), BMS 2.0 s |
| Default limits | 40 A forward, 15 A reverse, 60 A/s slew, 60,000 ERPM |
| Derating thresholds | Vbat 42 V → 39 V, MOSFET 85 °C → 100 °C (linear), emergency latch at 37 V / 110 °C / +15 % overspeed |

## Documentation

- [CAN protocol reference](docs/can_protocol.md): frame IDs, byte layouts, scaling, bus error handling
- [Safety monitor and derating FSM](docs/safety_fsm.md): states, thresholds, hysteresis, design rationale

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

<table>
  <tr>
    <th align="left">Test and result</th>
    <th align="center">Evidence</th>
  </tr>
  <tr>
    <td valign="top"><b>1. Task periods</b><br>Control task 20 ms, monitoring and web broadcast 200 ms, as designed.</td>
    <td align="center"><img src="docs/images/verify-task-periods.png" width="420" alt="Task period log"></td>
  </tr>
  <tr>
    <td valign="top"><b>2. Current-limit formula</b><br>Vstart 58 V, Vend 56 V, Imax 1.5 A, Imin 1.2 A.<br>59.0 V → 1.50 A<br>57.7 V → 1.27 A (theory 1.275 A)<br>56.3 V and 55.2 V → 1.20 A (floor)</td>
    <td align="center"><img src="docs/images/verify-current-limit.png" width="420" alt="Current limit versus battery voltage"></td>
  </tr>
  <tr>
    <td valign="top"><b>3. Voltage-threshold states</b><br>Five threshold sets, no load. NORMAL, WARNING, LIMP-HOME (sloping), LIMP-HOME (floor) and EMERGENCY observed in order.</td>
    <td align="center"><img src="docs/images/verify-threshold-states.png" width="420" alt="Current limit response across threshold sets"></td>
  </tr>
  <tr>
    <td valign="top"><b>4. Noise rejection</b><br>Battery voltage oscillating 54.1–54.5 V; derate factor held at about 0.85.</td>
    <td align="center"><img src="docs/images/verify-hysteresis.png" width="420" alt="Derate factor under voltage noise"></td>
  </tr>
  <tr>
    <td valign="top"><b>5. Emergency stop</b><br>Web button, wheel on stand. Fault latched, motor 0 RPM, current 0 A.</td>
    <td align="center"><img src="docs/images/verify-emergency-stop.png" width="420" alt="Emergency stop on the dashboard"></td>
  </tr>
  <tr>
    <td valign="top"><b>6. VESC fault path</b><br>MOSFET over-temperature simulated with VESC Tool. VESC cut power, the LED blink code matched the fault table, and the dashboard showed the fault and its history.</td>
    <td align="center"><img src="docs/images/verify-vesc-fault.png" width="420" alt="VESC fault shown on the dashboard"></td>
  </tr>
  <tr>
    <td valign="top"><b>7. BMS integration</b><br>Five batteries ONLINE (11.66–12.54 V, 24–25 °C); frames 0x200 and 0x201 decoded.</td>
    <td align="center"><img src="docs/images/verify-bms-integration.png" width="420" alt="BMS data page"></td>
  </tr>
  <tr>
    <td valign="top"><b>8. Normal drive</b><br>Throttle forward, wheel on stand: 3637 RPM, 25.2 A, 46.7 V pack voltage.</td>
    <td align="center"><img src="docs/images/verify-normal-drive.png" width="420" alt="Dashboard during normal drive"></td>
  </tr>
</table>

### Limitations

- Bench measurements only, not tested under full road load / vehicle inertia.
- Control-loop timing uses `vTaskDelay(20 ms)` (soft real-time FreeRTOS task), so slight jitter can occur during heavy Wi-Fi/HTTP chunked asset transfers.
- No on-board SD card blackbox logging yet; telemetry history relies on serial `CSV_PLOT` capture or Web Dashboard session buffers.
- Default `MOTOR_POLE_PAIRS` (`15`) and battery nominal capacity (`30 Ah` in `bms.js`) are hardcoded and should be adjusted per motor/battery pack.

## Hardware Pinout (Default)

| Signal | ESP32 Pin | Mode / Notes |
| :--- | :--- | :--- |
| **CAN TX** | `GPIO21` | TWAI TX @ 500 kbps (configurable via NVS) |
| **CAN RX** | `GPIO22` | TWAI RX @ 500 kbps (configurable via NVS) |
| **Throttle Input** | `GPIO34` (`ADC1_CH6`) | Analog 0–3.3 V (voltage-divided 0.8–4.2 V Hall throttle, 3% deadzone) |
| **Brake Switch** | `GPIO18` | Digital input, active LOW (internal pull-up) |
| **Forward Switch** | `GPIO19` | Digital input, active LOW (internal pull-up) |
| **Reverse Switch** | `GPIO23` | Digital input, active LOW (internal pull-up) |

> **Neutral Gear**: Engaged automatically when neither `Forward` nor `Reverse` switch is active.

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
   - **Dashboard URL**: `http://192.168.4.1/`

---

## Future Improvements
- Over-The-Air (OTA) firmware updates via the Web UI

## Part of a larger system

This repository is the supervisory layer of an EV drivetrain project:

- **Motor speed control (cascade PID, BLDC):** 
- **Controller PCB (ESP32 + CAN transceiver, Altium Designer):**
- SD card / ring-buffer blackbox logging for fault post-mortem analysis
- Configurable CAN IDs and VESC baud rates directly from the Settings page
