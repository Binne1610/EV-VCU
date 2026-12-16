# Verification

Measured on the bench with a 60 V battery pack, a VESC Flipsky 75100 V2 and a QS260 1500 W BLDC motor. Measured via ESP32 serial telemetry (`CSV_PLOT` / `ESP_LOGI`), the web dashboard, and an oscilloscope / PCAN-View. Threshold tests were run without motor load, with thresholds shifted to emulate a weak battery.

Back to the [README](../README.md#v-verification).

---

## 1. Task periods

**Setup.** Task activity captured on the bench while the full firmware was running.

<p align="center"><img src="images/loop-timing.png" width="760" alt="Task period capture"></p>
<p align="center"><em>Figure 1. Captured activity of the control and monitoring tasks.</em></p>

**Result.** Control task every 20 ms (50 Hz); monitoring and web broadcast every 200 ms (5 Hz).

**What it shows.** The control loop runs ten times faster than the telemetry path, so JSON and WebSocket work does not delay throttle handling or the safety checks.

---

## 2. Current-limit formula

**Setup.** No motor load. Vstart = 58 V, Vend = 56 V, Imax = 1.5 A, Imin = 1.2 A. The battery voltage was stepped through four values and the limit read from the serial terminal.

<p align="center"><img src="images/verify-current-limit.png" width="760" alt="Current limit versus battery voltage"></p>
<p align="center"><em>Figure 2. Current limit reported by the firmware at each test voltage.</em></p>

**Result.** The firmware computes `floor_factor = Imin / Imax = 1.2 / 1.5 = 0.80`, then `Ratio = clamp((V − Vend) / (Vstart − Vend), 0, 1)`, `derate_factor = floor_factor + Ratio × (1 − floor_factor)`, and finally `I_limit = Imax × derate_factor = Imin + Ratio × (Imax − Imin)`.

| Battery voltage | `Ratio` | `derate_factor` | Expected `I_limit` | Measured `I_limit` |
|:---:|:---:|:---:|:---:|:---:|
| 59.0 V | 1.00 | 1.000 | 1.500 A | 1.500 A |
| 57.7 V | 0.85 | 0.970 | 1.455 A | 1.460 A |
| 56.3 V | 0.15 | 0.830 | 1.245 A | 1.250 A |
| 55.2 V | 0.00 | 0.800 | 1.200 A | 1.200 A |

**What it shows.** The measured limit is within 0.005 A of the formula at every point. It falls linearly between the two voltage thresholds and never drops below Imin, so the vehicle keeps a minimum drive current instead of cutting out abruptly.

---

## 3. Voltage-threshold states

**Setup.** No motor load. Five threshold sets (normal, warning, sloping limit, floor, emergency) were applied in turn from the admin UI to emulate a weak battery without discharging the pack:

| Step | Target state | `v_in_alarm` | `v_in_cutoff_start` | `v_in_cutoff_end` |
|:---:|:---|:---:|:---:|:---:|
| 1 | **Normal** | 53 V | 50 V | 45 V |
| 2 | **Warning** | 57 V | 54 V | 50 V |
| 3 | **Limp-home (Sloping)** | 60 V | 58 V | 52 V |
| 4 | **Limp-home (Floor)** | 61 V | 60 V | 55 V |
| 5 | **Emergency Shutdown** | 61 V | 60 V | 59 V *(cutoff at `59 − 2 = 57 V`)* |

<p align="center"><img src="images/verify-threshold-states.png" width="760" alt="Current limit across threshold sets"></p>
<p align="center"><em>Figure 3. Battery voltage (green), target current (red) and current limit (blue) while the five threshold sets were applied.</em></p>

**Result.** NORMAL, WARNING, LIMP-HOME (sloping), LIMP-HOME (floor) and EMERGENCY were all observed, in that order.

**What it shows.** The state machine reacts to the configured voltage thresholds. As the pack voltage falls, the current limit steps down from the target (1.5 A) through the sloping region and the 1.2 A floor to 0 A at EMERGENCY.

---

## 4. Derate factor under voltage ripple

**Setup.** Battery voltage oscillating between 54.1 V and 54.5 V while the current limit was observed.

<p align="center"><img src="images/verify-hysteresis.png" width="760" alt="Derate factor under voltage noise"></p>
<p align="center"><em>Figure 4a. Bench capture: battery voltage (green, left axis) and <code>derate_factor</code> (blue; right axis labeled <code>Dòng điện (A)</code> in the capture template) under 0.4 V ripple.</em></p>

<p align="center"><img src="images/hysteresis-behavior-sil.png" width="840" alt="Two-layer hysteresis verification (SIL)"></p>
<p align="center"><em>Figure 4b. Software-in-the-Loop (SIL) verification of <code>safety_monitor.cpp</code> at 50 Hz: demonstrates the +1 V value-hysteresis band (42–43 V via <code>hold_limp</code>), reset of <code>recover_since_us</code> on a brief dip after 1.2 s, and step-by-step recovery (<code>LIMP_HOME → WARNING → NORMAL</code>) after each 2.0 s of continuous recovery.</em></p>

**Result.** The `derate_factor` (`I_limit / I_max`) stayed nearly constant at about 0.87 while the input varied by 0.4 V.

**What it shows.** `derate_factor` is the post-floor current multiplier (`floor_factor + Ratio × (1 − floor_factor)`), not the raw `Ratio` (note the right-axis label in Figure 4a reads `Dòng điện (A)` from the capture template, though the plotted series is dimensionless `derate_factor`). The bench ripple test confirms stability under small voltage ripple, while the +1 V value hysteresis (`hold_limp`) and 2.0 s continuous step-down recovery (`recover_since_us`) are verified in the SIL execution shown in Figure 4b.

---

## 5. Emergency stop

**Setup.** Emergency button on the web dashboard, full model with the wheel on the stand.

<p align="center"><img src="images/verify-emergency-stop.png" width="760" alt="Emergency stop on the dashboard"></p>
<p align="center"><em>Figure 5. Dashboard after the emergency stop.</em></p>

**Result.** Fault latched, motor at 0 RPM, current 0 A.

**What it shows.** A single command cuts drive current and holds the fault until an admin resets it from the web UI. Persistence after the original fault clears was not verified separately.

---

## 6. VESC fault path

**Setup.** MOSFET over-temperature simulated with VESC Tool.

<p align="center"><img src="images/verify-vesc-fault.png" width="760" alt="VESC fault shown on the dashboard"></p>
<p align="center"><em>Figure 6. Fault page of the dashboard with fault history.</em></p>

**Result.** The VESC cut power on its own and its LED blink count matched the fault table. The dashboard turned red and logged the fault with time and cause.

**What it shows.** Hardware faults are detected by the VESC first and then reach the ESP32 through the 5 Hz `COMM_GET_VALUES` poll, which triggers the lockout and the fault history.

---

## 7. BMS integration

**Setup.** Real BMS (five 12 V batteries) connected on the same CAN bus.

<p align="center"><img src="images/verify-bms-integration.png" width="760" alt="BMS data page"></p>
<p align="center"><em>Figure 7. BMS Data page decoded from CAN frames 0x200 and 0x201.</em></p>

**Result.** All five batteries ONLINE at 12.54, 12.54, 11.79, 11.66 and 11.85 V, 24–25 °C, fault flags 0x00, with a 0.880 V spread between the highest and lowest battery.

**What it shows.** The VCU decodes both BMS frames correctly and shows per-battery data next to the motor telemetry.

---

## 8. Normal drive

**Setup.** Throttle forward, wheel on the stand, 60 V battery pack.

<p align="center"><img src="images/verify-normal-drive.png" width="760" alt="Dashboard during normal drive"></p>
<p align="center"><em>Figure 8. Dashboard while driving.</em></p>

**Result.** 3637 RPM, 25.2 A, controller online, motor running, pack voltage 46.7 V.

**What it shows.** End-to-end operation from throttle to motor with live telemetry. The pack voltage reads 46.7 V under 25 A, against about 60 V at rest (sum of the batteries in test 7), so safety thresholds must be set for the loaded voltage of the pack in use.
