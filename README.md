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

**Contents:** [Demo](#demo) · [Specifications](#specifications) · [I. Overall system design](#i-overall-system-design) · [II. Hardware design](#ii-hardware-design) · [III. Software design](#iii-software-design) · [IV. Getting started](#iv-getting-started) · [V. Verification](#v-verification) · [VI. Limitations](#vi-limitations-and-known-issues) · [VII. Future improvements](#vii-future-improvements)

---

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

## I. Overall system design

### 1.1 Overall layout

<p align="center"><img src="docs/images/system-layout.png" width="840" alt="Overall layout of the supervisory controller"></p>
<p align="center"><em>Figure 1. Overall layout

- The supervisory controller reads the throttle, the forward/reverse switch and the brake switch, and is powered through the ON/OFF switch.
- It talks to the motor controller (VESC) and the BMS over one **CAN bus** (CAN H / CAN L, 500 kbps, 120 Ω termination at both ends).
- A web dashboard connects over **Wi-Fi** to monitor the vehicle and, for admin users, to send commands and change limits.

### 1.2 Functional block diagram

<p align="center"><img src="docs/images/functional-blocks.png" width="760" alt="Functional block diagram"></p>
<p align="center"><em>Figure 2. Functional block diagram, in four layers (top to bottom): user interface, control-signal block, signal processor, actuator.</em></p>

| Layer | Content |
| :--- | :--- |
| User interface | Web server. Receives set speed, set current and protection thresholds from the user; returns battery current and voltage, motor current, RPM, temperature (motor / MOSFET) and fault status |
| Control-signal block | Throttle through a voltage divider into the ADC; R/N/D selector and brake switch into digital inputs |
| Signal processor | ESP32 microcontroller with a CAN transceiver module (RX / TX) |
| Actuator | Motor driver (VESC) powering the BLDC motor |

### 1.3 Development process (V-model)

<p align="center"><img src="docs/images/V-model.png" width="840" alt="V-model of the project"></p>
<p align="center"><em>Figure 3. V-model followed by the project. Colored dots mark which team member built each unit.</em></p>

The project follows a V-model: design requirements, overall layout, detailed design of the two units (the distributed BMS and this supervisory controller) and fabrication on the left side; unit test, integration test and acceptance test on the right side. The [verification report](docs/verification.md) covers the right side for this unit.

---

## II. Hardware design

### 2.1 Hardware requirements

| Item | Requirement |
| :--- | :--- |
| Controller | ESP32 with its on-chip TWAI (CAN) controller and an external CAN transceiver module |
| CAN network | One 500 kbps bus shared with the motor controller and the BMS: motor controller on 29-bit extended frames (CAN 2.0B), BMS on 11-bit standard frames (CAN 2.0A), 120 Ω termination at both ends |
| Motor controller | VESC (Flipsky 75100) driving a 60 V, 1500 W BLDC motor with Hall sensors |
| Driver inputs | Analog throttle measured over 0–5 V (voltage divider into the ESP32 ADC), forward/reverse selector (R/N/D) and brake switch as digital inputs |
| Wireless | Wi-Fi access point of the ESP32 for the web dashboard |
| Power | Supplied from the vehicle battery through a fuse and a step-down converter, switched by an ON/OFF switch (see Figure 4) |
| Size | Controller board of 120 × 80 mm |

### 2.2 Pinout (default)

| Signal | ESP32 Pin | Mode / Notes |
| :--- | :--- | :--- |
| **CAN TX** | `GPIO21` | TWAI TX @ 500 kbps (configurable via NVS) |
| **CAN RX** | `GPIO22` | TWAI RX @ 500 kbps (configurable via NVS) |
| **Throttle Input** | `GPIO34` (`ADC1_CH6`) | Analog 0–3.3 V (voltage-divided 0.8–4.2 V Hall throttle, 3% deadzone) |
| **Brake Switch** | `GPIO18` | Digital input, active LOW (internal pull-up) |
| **Forward Switch** | `GPIO19` | Digital input, active LOW (internal pull-up) |
| **Reverse Switch** | `GPIO23` | Digital input, active LOW (internal pull-up) |

> **Neutral gear:** engaged automatically when neither the Forward nor the Reverse switch is active.

### 2.3 Wiring

<p align="center"><img src="docs/images/arch-wiring-diagram.png" width="760" alt="Wiring of the motor controller and supervisory controller"></p>
<p align="center"><em>Figure 4. Wiring on the test panel (Vietnamese labels: <b>Bộ điều khiển motor</b> = motor controller, <b>Bộ điều khiển giám sát</b> = supervisory controller, <b>Phanh</b> = brake, <b>Chân ga</b> = throttle pedal, <b>Hạ áp</b> = step-down converter, <b>Cầu chì</b> = fuse, <b>VĐK</b> = microcontroller).</em></p>

The motor controller connects to the motor through a 12-pin connector (3 phase wires and 5 Hall-sensor wires). The supervisory controller uses a 10-pin connector for CAN, throttle, R/N/D selector, brake and power, with a step-down converter and a fuse on its supply.

### 2.4 Test platform

| Component | Used in this project |
| :--- | :--- |
| Motor controller | VESC Flipsky 75100 V2 |
| Motor | QS260 1500 W BLDC hub motor, mounted on a wheel stand |
| Battery | 5 × 12 V VRLA pack (60 V nominal) with a separate distributed BMS |
| Measurement | ESP32 serial telemetry (`CSV_PLOT` / `ESP_LOGI`), web dashboard, oscilloscope, PCAN-View |

Default safety thresholds are tuned for the voltage sag of the pack in use (the 60 V pack reads about
47 V at 25 A), so set them from the admin UI before driving a different battery.

<!-- Add the schematic diagram and PCB layout as 2.5, 2.6 ... here -->

---

## III. Software design

### 3.1 Software requirements

The supervisory controller is one of the two units of the system. It links the driver, the motor controller and the battery management system (BMS) on a shared CAN network. Its requirements are grouped into functional, technology and performance requirements. Results against them are in [V. Verification](#v-verification).

**Table 3.1.1. Functional requirements**

| Group | Requirement |
| :--- | :--- |
| Monitoring: battery | Voltage, current, temperature and SOC of the pack, and voltage, temperature and SOC of each battery |
| Monitoring: motor and motor controller | Throttle voltage, motor current, motor speed, duty cycle and controller temperature |
| Monitoring: vehicle | Speed, forward / reverse / stop state and brake state |
| Protection | When a parameter exceeds its threshold: raise a warning, automatically limit speed, current and power, or cut the motor |
| Control | Allow or cut off control, and stop the vehicle in an emergency when an abnormal event occurs |

**Table 3.1.2. Technology requirements**

| Item | Requirement |
| :--- | :--- |
| Link to the BMS | CAN 2.0A |
| Link to the motor controller | CAN 2.0B, with the Flipsky 75100 |
| CAN bus | One shared bus at 500 kbit/s |
| User interface | Monitoring and control through a web interface over Wi-Fi |
| Software platform | ESP32 with ESP-IDF (C/C++), component-based, running FreeRTOS |

**Table 3.1.3. Performance requirements**

| Specification | Value |
| :--- | :--- |
| Control period | 20 ms (50 Hz) |
| Monitoring and web display period | 200 ms (5 Hz) |
| Controller board size | 120 × 80 mm |


### 3.2 Code structure

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'background': '#ffffff', 'mainBkg': '#ffffff', 'lineColor': '#111827', 'edgeLabelBackground': '#ffffff', 'fontFamily': 'Arial, sans-serif', 'fontSize': '13px'}}}%%

classDiagram
    direction LR

    class MainApp {
        <<Entry Point>>
        -CanDriver* s_can
        -CanRouter* s_router
        +app_main()
        +init_can_from_nvs()
    }

    class MotorApp {
        <<Core Task 50Hz>>
        -volatile bool s_app_suspended
        +motor_app_start(router, vesc_id)
        +motor_app_set_suspended(suspend)
        -throttle_task()
    }

    class ThrottleControl {
        <<Control & Drive Modes>>
        -throttle_control_config_t s_cfg
        -drive_mode_t s_drive_mode
        -safety_monitor_ctx_t s_safety_ctx
        -float s_output_current_a
        +throttle_control_init()
        +throttle_control_update()
        +throttle_control_set_drive_mode()
        +throttle_control_set_lockout()
        +throttle_control_update_soft_limits()
    }

    class SafetyMonitor {
        <<Safety FSM>>
        +safety_state_t state
        +int64_t state_enter_us
        +int64_t recover_since_us
        +safety_monitor_reset()
        +safety_monitor_check_start()
        +safety_monitor_apply_derating()
    }

    class VescControlCmd {
        <<CAN TX Commands>>
        -CanRouter* s_router
        -uint8_t s_target_id
        +vesc_motor_cmd_init()
        +vesc_motor_cmd_set_current()
        +vesc_motor_cmd_set_current_brake()
        +vesc_motor_cmd_set_duty()
        +vesc_motor_cmd_set_rpm()
    }

    class VescCan {
        <<Telemetry & 5Hz Poll>>
        +VescTelemetry g_vesc_telemetry
        -esp_timer_handle_t s_poll_timer
        +vesc_can_init(router)
        +vesc_can_process_frame()
        +vesc_telemetry_get_snapshot()
    }

    class BmsCan {
        <<BMS Telemetry>>
        -BmsTelemetry g_bms_telemetry
        +bms_can_init()
        +bms_can_process_frame()
        +bms_telemetry_get_snapshot()
    }

    class CanRouter {
        <<TWAI 500kbps Router>>
        -CanDriver _can
        +start()
        +transmit(msg)
        -task()
        -statusTask()
    }

    class WebServer {
        <<HTTP & WebSocket 5Hz>>
        -httpd_handle_t s_server
        -int s_clients
        +web_start_server()
        +web_broadcast_can_frame()
        -handle_ws_command()
        -ws_broadcast_task()
    }

    class WifiManager {
        <<AP/STA & Captive DNS>>
        +wifi_start_default()
        +dns_server_start()
    }

    %% Module dependencies and data flow

    MainApp --> WifiManager : 1. Wi-Fi & DNS
    MainApp --> CanRouter : 2. TWAI & Callbacks
    MainApp --> MotorApp : 3. Start 50Hz Task
    MainApp --> WebServer : 4. HTTP/WS Server

    MotorApp --> ThrottleControl : 5. Update 50Hz & Lockout
    VescCan --> MotorApp : 6. Telemetry & Faults

    ThrottleControl --> SafetyMonitor : 7. Derating & FSM
    ThrottleControl --> VescControlCmd : 8. Target Current
    VescControlCmd --> CanRouter : 9. CAN TX Commands

    CanRouter --> VescCan : 10a. EXT 29-bit
    CanRouter --> BmsCan : 10b. STD 11-bit
    VescCan --> CanRouter : 11. Poll 5Hz

    VescCan --> WebServer : 12a. VESC Data
    BmsCan --> WebServer : 12b. BMS Data
    WebServer --> ThrottleControl : 13. Web Commands & Limits

 %% Class styles

    classDef mainStyle fill:#1e293b,stroke:#94a3b8,stroke-width:2px,color:#f8fafc
    classDef motorStyle fill:#1e1030,stroke:#c084fc,stroke-width:2px,color:#f3e8ff
    classDef controlStyle fill:#042f2e,stroke:#2dd4bf,stroke-width:2px,color:#ccfbf1
    classDef safetyStyle fill:#2a1805,stroke:#fb923c,stroke-width:2px,color:#ffedd5
    classDef commandStyle fill:#2c0b16,stroke:#fb7185,stroke-width:2px,color:#ffe4e6
    classDef vescStyle fill:#082f49,stroke:#38bdf8,stroke-width:2px,color:#e0f2fe
    classDef bmsStyle fill:#052e16,stroke:#4ade80,stroke-width:2px,color:#dcfce7
    classDef routerStyle fill:#14280a,stroke:#a3e635,stroke-width:2px,color:#ecfccb
    classDef webStyle fill:#1e1b4b,stroke:#818cf8,stroke-width:2px,color:#e0e7ff
    classDef wifiStyle fill:#0f172a,stroke:#60a5fa,stroke-width:2px,color:#dbeafe

    class MainApp:::mainStyle
    class MotorApp:::motorStyle
    class ThrottleControl:::controlStyle
    class SafetyMonitor:::safetyStyle
    class VescControlCmd:::commandStyle
    class VescCan:::vescStyle
    class BmsCan:::bmsStyle
    class CanRouter:::routerStyle
    class WebServer:::webStyle
    class WifiManager:::wifiStyle
```

<p align="center">
  <em>Figure 5. Software modules and data flow of the BLDC Controller. MainApp initializes the Wi-Fi, CAN router, motor control task and web server. MotorApp executes the throttle control cycle at 50 Hz. VESC telemetry and fault information are processed and passed to the motor application. ThrottleControl calculates the target current and applies safety-related limits through SafetyMonitor. VescControlCmd generates CAN transmission commands through CanRouter. VESC and BMS telemetry are forwarded to the WebServer for dashboard visualization, while web commands and configurable limits are passed back to ThrottleControl.</em>
</p>


### 3.3 Project structure

```text
EV-VCU/
├── main/
│   └── main.cpp                  # System initialization & module startup sequence
├── components/
│   ├── can_core/                 # TWAI hardware driver & STD/EXT CAN frame router
│   ├── vesc_can/                 # VESC polling, CRC16 RX buffer & STATUS_1..6 parser
│   ├── bms_can/                  # BMS standard CAN status & pack telemetry decoder
│   ├── motor_control/            # 50 Hz throttle loop, drive modes, NVS limits, VESC commands
│   ├── safety_monitor/           # Safety-start, derating curves, settle time & emergency latch
│   ├── web/                      # HTTP/WebSocket server, session auth & www/ frontend
│   └── wifi/                     # Wi-Fi AP / AP+STA manager & captive DNS server
├── docs/                         # Protocol, safety FSM and verification documents
├── tools/
│   └── embed_assets.py           # Bundles & gzips web/www/ into web_assets.cpp
├── partitions.csv                # Custom ESP32 flash partition table
├── sdkconfig.defaults            # Base ESP-IDF configuration
└── CMakeLists.txt
```

### 3.4 Task model (FreeRTOS)

| Task | Priority | Period | Role |
| :--- | :---: | :--- | :--- |
| `throttle_ctrl` | 5 | 20 ms (100 ms while the VESC is offline) | Throttle, FSM, safety derating, command output |
| `can_router` | 5 | Event-driven (1 s RX timeout) | Routes STD / EXT frames, feeds the watchdog |
| `can_status` | 3 | 2 s | Detects `BUS_OFF` and starts recovery |
| `ws_bcast` | 1 | 200 ms | Telemetry broadcast to the dashboard over WebSocket |

### 3.5 Task timing

<p align="center"><img src="docs/images/arch-task-timing.png" width="840" alt="Timing diagram of the FreeRTOS tasks"></p>
<p align="center"><em>Figure 6. Timing diagram of the tasks. CONTROL (priority 5) runs every 20 ms, WS_BCAST (priority 1) every 200 ms and CAN_STATUS (priority 3) every 2000 ms. CAN_ROUTER (priority 5) decodes frames as they arrive; web commands arrive asynchronously.</em></p>

### 3.6 Command processing chain

<p align="center"><img src="docs/images/arch-control-sequence.png" width="840" alt="Command processing chain in the control loop"></p>
<p align="center"><em>Figure 7. Each control cycle: throttle or web command, drive-mode multipliers, safety monitor (derating), current ceiling clamp, slew-rate limiter, current command sent over CAN.</em></p>

### 3.7 Operating states

<p align="center"><img src="docs/images/arch-operating-states.png" width="620" alt="Operating state transitions"></p>
<p align="center"><em>Figure 8. Operating states. The system starts in LOCKOUT; unlocking enters SAFETY_START, which waits for the throttle to be below 2 % before moving to IDLE. From IDLE it moves between FORWARD, REVERSE and BRAKE. A fault or CAN link loss returns it to LOCKOUT.</em></p>

### 3.8 Dual-protocol CAN router (`can_core`, `vesc_can`, `bms_can`)
- **500 kbps TWAI driver** with non-blocking TX (`0`-tick timeout) to prevent CPU stalls when the bus is offline, plus automatic `BUS_OFF` detection and recovery.
- **`CanRouter`** separates **extended 29-bit frames** (VESC) from **standard 11-bit frames** (BMS) on a shared bus, with bounded RX timeouts so the Task Watchdog is fed periodically.
- **VESC telemetry and polling:** decodes `STATUS_1`–`STATUS_6`, reassembles multi-frame `PROCESS_RX_BUFFER` payloads with **CRC16-CCITT** verification, and polls `COMM_GET_VALUES` at 5 Hz to catch transient faults.

### 3.9 Multi-layer safety state machine (`safety_monitor`)
- **Safety-start interlock:** throttle must be `< 2%` at boot and after every lockout release, to prevent unintended acceleration.
- **Hardware and link lockout:** current is cut to `0 A` immediately (bypassing slew ramping) on an active VESC fault or a CAN link timeout (`> 1.5 s`).
- **Supervisory derating FSM** (`NORMAL` → `WARNING` → `LIMP_HOME` → `EMERGENCY`). The dashboard shows `WARNING` as `ALARM`.
  - Current is derated linearly under **low battery voltage**, **MOSFET over-temperature** and **overspeed (ERPM)**.
  - **Settle time:** after a state is entered it is held for at least 2 s before the limit is relaxed, to prevent chattering.
  - **Emergency latch:** `EMERGENCY` stays latched until an admin resets it explicitly.

### 3.10 Drive modes and slew-rate limiting (`motor_control`)
`throttle_control` runs at **50 Hz** (`20 ms`) while the VESC is online and applies dynamic multipliers to the base limits (default 40 A forward, 15 A reverse, 60 A/s slew, 60,000 ERPM) without changing the configuration stored in NVS:

| Mode | Current (`mode_current_mul`) | Speed (`mode_erpm_mul`) | Slew (`mode_slew_mul`) | Behavior |
| :--- | :---: | :---: | :---: | :--- |
| **Eco (`0`)** | `0.5x` (20 A) | `0.6x` (36k ERPM) | `0.5x` (30 A/s) | Smooth acceleration, energy saving |
| **Normal (`1`)** | `1.0x` (40 A) | `1.0x` (60k ERPM) | `1.0x` (60 A/s) | Balanced daily riding (default) |
| **Sport (`2`)** | `1.0x` (40 A) | `1.0x` (60k ERPM) | `2.0x` (120 A/s) | Faster throttle response within safe limits |

- **Brake priority:** physical or virtual braking overrides the drive-mode multipliers and applies `brake_current_a` (`20 A`) at `2.0x` the base slew rate.
- **Virtual mode (web override):** remote Current / Duty / ERPM commands with a **60 s** WebSocket inactivity timeout.
- **NVS persistence:** soft limits and CAN pinouts are stored in the `motor_cfg` / `storage` namespaces.

### 3.11 Embedded web server and asset pipeline (`web`, `wifi`, `tools`)
- **Wi-Fi AP / AP+STA:** default access point `Motor Monitor` at `192.168.4.1`, with optional STA mode and no DHCP conflicts.
- **Captive DNS:** a small DNS server answers every lookup with the ESP32 address, so the dashboard also opens at `http://bldc.vn/`.
- **Session-based auth:** random 128-bit hex tokens (30 min TTL) validated at the WebSocket handshake (`/ws?token=...`) separate **Admin** (control) from **Guest** (read-only) clients.
- **Resilient streaming:** mutex-safe client snapshotting (no send deadlocks), 45 s heartbeat purging, ~10 Hz rate-limited CAN frame forwarding, and chunked HTTP responses that yield the CPU.
- **Zero-filesystem asset embedding:** `tools/embed_assets.py` minifies and gzips the frontend (`HTML`, `CSS`, `JS`, `ECharts`) into `components/web/web_assets.cpp`, with 24-hour browser caching for `/lib/`.

---

## IV. Getting started

### 4.1 Prerequisites
- **ESP-IDF v5.x** installed and exported in your terminal (`idf.py` available)
- **Python 3.x**, only needed if you modify files in `components/web/www/` and must regenerate the embedded assets

### 4.2 Build and flash

1. *(Optional)* If you changed any web UI file under `components/web/www/`, regenerate `web_assets.cpp`:
   ```bash
   python tools/embed_assets.py components/web/www components/web/web_assets.cpp
   ```

2. Build and flash the firmware to the ESP32:
   ```bash
   idf.py build
   idf.py -p COMx flash monitor
   ```
   *(Replace `COMx` with your serial port, e.g. `COM3` or `/dev/ttyUSB0`.)*

3. Connect to the ESP32 access point:
   - **SSID:** `Motor Monitor`
   - **Password:** `12345678`
   - **Dashboard URL:** `http://bldc.vn/` (or `http://192.168.4.1/`)

> The Wi-Fi password above is a demo default. Change it before any use outside the lab.

---

## V. Verification

### 5.1 Test conditions

Measured on the bench with a 60 V battery pack, a VESC Flipsky 75100 V2 and a QS260 1500 W BLDC motor (see [Test platform](#24-test-platform)). Threshold tests ran without motor load, with thresholds shifted to emulate a weak battery. Each test, with its setup and evidence, is in the [verification report](docs/verification.md).

### 5.2 Summary of results

| # | Test | Result |
| :-: | :--- | :--- |
| 1 | [Task periods](docs/verification.md#1-task-periods) | Control task 20 ms (50 Hz); monitoring and web broadcast 200 ms (5 Hz) |
| 2 | [Current-limit formula](docs/verification.md#2-current-limit-formula) | Measured within 0.005 A of `Imin + Ratio × (Imax − Imin)` at four test voltages |
| 3 | [Voltage-threshold states](docs/verification.md#3-voltage-threshold-states) | NORMAL, WARNING, LIMP-HOME (sloping and floor) and EMERGENCY observed in order |
| 4 | [Derate factor under voltage ripple](docs/verification.md#4-derate-factor-under-voltage-ripple) | Factor stayed at about 0.87 while Vbat varied between 54.1 V and 54.5 V |
| 5 | [Emergency stop](docs/verification.md#5-emergency-stop) | Fault latched, motor 0 RPM, current 0 A |
| 6 | [VESC fault path](docs/verification.md#6-vesc-fault-path) | VESC cut power; the dashboard logged the fault with time and cause |
| 7 | [BMS integration](docs/verification.md#7-bms-integration) | Five batteries decoded from frames 0x200 and 0x201 |
| 8 | [Normal drive](docs/verification.md#8-normal-drive) | 3637 RPM at 25.2 A with live telemetry |

---

## VI. Limitations and known issues

- Bench and wheel-stand tests only; not tested on a vehicle under road load.
- Threshold tests were run without load, with thresholds shifted instead of driving the pack down.
- The 2 s settle time and the persistence of the EMERGENCY latch after the fault clears were not verified separately.
- Reverse, neutral and brake states were not captured separately.
- The control loop uses `vTaskDelay(20 ms)` (soft real-time) and tasks are not pinned to a core, so slight jitter can occur during heavy Wi-Fi or chunked asset transfers.
- Overspeed derating compares the mechanical RPM reported by the VESC with an ERPM limit, so it does not trigger at the default `60,000` ERPM. See [Known issues](docs/safety_fsm.md#8-known-issues).
- Fault history is kept in RAM and is lost on power cycle; there is no SD-card blackbox yet.
- `MOTOR_POLE_PAIRS` (`15`) and the nominal battery capacity (`30 Ah` in `bms.js`) are hardcoded and must be adjusted per motor and pack.

---

## VII. Future improvements

- Over-the-air (OTA) firmware updates via the web UI
- Non-volatile fault history and an SD-card / ring-buffer blackbox for post-mortem analysis
- Configurable CAN IDs and VESC baud rate from the Settings page
- Derating curves editable by the admin from the web UI

---

## Part of a larger system

This repository is the vehicle-side controller of a two-unit EV model. The battery side is a separate
project, a distributed lead-acid BMS built by a teammate, which publishes the `0x200` and `0x201`
frames decoded here.

## License

MIT. See [LICENSE](LICENSE).
