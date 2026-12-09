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
