# Safety Monitor

This document describes the behavior of `components/safety_monitor` as implemented. Every
50 Hz control cycle, `throttle_control` calls `safety_monitor_apply_derating()`. The function
returns the allowed current, `target_current × derate_factor`, or `0 A` in `EMERGENCY`.

## 1. Immediate lockout (bypasses slew, current = 0 A)
Handled in `throttle_control`, independently of the FSM below:
- An active VESC fault (`t.fault_code != 0`)
- A CAN link loss longer than 1.5 s (`!t.connected`)

While locked, the drive and brake currents are forced to `0 A` immediately and the safety-start
flag is cleared. When the lockout is released, `safety_monitor_reset()` returns the FSM to
`NORMAL` and the system must pass the safety-start interlock again.

## 2. Safety-start interlock
The throttle must be below 2 % (`throttle_frac < 0.02f`) at boot and after every lockout
release. Until then the output stays at `0 A`.

## 3. Parameters
Default thresholds, used when no value is stored in NVS or set from the web UI:

| Parameter | Default |
|-----------|---------|
| `v_in_alarm` | 45.0 V |
| `v_in_cutoff_start` / `v_in_cutoff_end` | 42.0 V / 39.0 V |
| `temp_alarm` | 75.0 °C |
| `temp_cutoff_start` / `temp_cutoff_end` | 85.0 °C / 100.0 °C |
| `erpm_max` | 60,000 (multiplied by `0.6` in Eco mode, giving 36,000) |

Floor: `floor_factor = min(1.0, 1.2 A / max_curr)`, where
`max_curr = max_current_forward_a × mode_current_mul` (for example `1.2 / 40 = 0.03` in Normal
mode with a 40 A limit).

> **Note:** Thermal protection intentionally monitors the VESC **MOSFET** temperature (`temp_fet`) because the BLDC hub motor used in this setup does not have an internal temperature sensor wire.

## 4. End-to-end calculation: from throttle input to CAN current command

Each 50 Hz control cycle (`dt ≈ 0.02 s`), `throttle_control_update()` and `safety_monitor_apply_derating()` compute the final motor current command `I_out[k]` in five sequential steps:

### Step 1 — Effective mode limits (`throttle_control`)
The configured base limits are scaled by the active drive-mode multipliers (`Eco`, `Normal`, `Sport`):
```text
I_max_mode    = max_current_forward_a × mode_current_mul   (reverse uses max_current_reverse_a × mode_current_mul)
ERPM_max_mode = erpm_max × mode_erpm_mul
Slew_mode     = max_current_slew_a_per_s × mode_slew_mul
floor_factor  = min(1.0, 1.2 A / I_max_mode)
```

### Step 2 — Normalized position `Ratio` and `derate_factor` (`safety_monitor`)
For each supervised quantity (`Vbat`, `T_fet`, `erpm_now`), a normalized position `Ratio ∈ [0, 1]` is computed inside its derating band (`X_Start` to `X_End`), then mapped onto `[floor_factor, 1.0]`:
```text
Ratio  = clamp((X_now − X_End) / (X_Start − X_End), 0.0, 1.0)
derate = floor_factor + Ratio × (1.0 − floor_factor)
```
The overall derating factor is the most restrictive of the three channels:
```text
derate_factor = min(derate_V, derate_T, derate_speed)      (or 0.0 in EMERGENCY)
```
> **Note (`Ratio` vs. `derate_factor`):** `Ratio` is the normalized position between the start and end thresholds (`0` at `X_End`, `1` at `X_Start`), whereas `derate_factor = I_limit / I_max_mode` is the actual current multiplier logged by `CSV_PLOT`. They are equal only when `floor_factor = 0`.

**Channel formulas:**
- **Battery voltage (`Vbat`):** `v_start_eff` is `42.0 V` (`43.0 V` when `state >= LIMP_HOME`):
  - `Vbat ≥ v_start_eff`: `derate_V = 1.0`
  - `39.0 V < Vbat < v_start_eff`: `Ratio = clamp((Vbat − 39.0) / (42.0 − 39.0), 0.0, 1.0)` → `derate_V = floor_factor + Ratio × (1.0 − floor_factor)`
  - `37.0 V < Vbat ≤ 39.0 V`: `derate_V = floor_factor`
  - `Vbat ≤ 37.0 V` (`v_in_cutoff_end − 2.0 V`): `derate_V = 0.0` (triggers `EMERGENCY`)
- **MOSFET temperature (`T_fet`):** `t_start_eff` is `85 °C` (`80 °C` when `state >= LIMP_HOME`):
  - `T_fet ≤ t_start_eff`: `derate_T = 1.0`
  - `85 °C < T_fet < 100 °C`: `Ratio = clamp((100.0 − T_fet) / (100.0 − 85.0), 0.0, 1.0)` → `derate_T = floor_factor + Ratio × (1.0 − floor_factor)`
  - `100 °C ≤ T_fet < 110 °C`: `derate_T = floor_factor`
  - `T_fet ≥ 110 °C` (`temp_cutoff_end + 10 °C`): `derate_T = 0.0` (triggers `EMERGENCY`)
- **Speed (`erpm_now = |t->rpm| × MOTOR_POLE_PAIRS`, 15 pole pairs):** `rpm_start_eff` is `ERPM_max_mode` (`0.95×` when `state >= LIMP_HOME`), with `over = erpm_now − ERPM_max_mode` and `window = 0.10 × ERPM_max_mode`:
  - `erpm_now ≤ rpm_start_eff`: `derate_speed = 1.0`
  - `0 ≤ over < window`: `Ratio = clamp((window − over) / window, 0.0, 1.0)` → `derate_speed = floor_factor + Ratio × (1.0 − floor_factor)`
  - `window ≤ over < 0.15 × ERPM_max_mode`: `derate_speed = floor_factor`
  - `over ≥ 0.15 × ERPM_max_mode`: `derate_speed = 0.0` (triggers `EMERGENCY`)

Inside any value-hysteresis band (`42.0–43.0 V`, `80–85 °C`, or `0.95–1.0× ERPM_max_mode` while `state >= LIMP_HOME`), `Ratio` is clamped to `1.0` so drive current is not reduced, while `hold_limp` keeps the FSM state at `LIMP_HOME` until the parameter recovers past the hysteresis margin.

### Step 3 — Current ceiling and clamping (`throttle_control`)
The raw target current `I_target = throttle_frac × I_max_mode` (or virtual target) is clamped by the derated ceiling `I_limit`:
```text
I_limit          = I_max_mode × derate_factor = I_min + Ratio × (I_max_mode − I_min)
I_target_clamped = clamp(I_target, −I_limit, +I_limit)
```

### Step 4 — Discrete-time slew-rate limiter (physical throttle)
To prevent mechanical jerks and current spikes, the change per 20 ms cycle is bounded by `ΔI_max`:
```text
ΔI_max   = Slew_mode × dt
I_out[k] = I_out[k−1] + clamp(I_target_clamped − I_out[k−1], −ΔI_max, +ΔI_max)
```
*(In Virtual Mode `MODE_CURRENT`, `I_target_clamped` is sent directly without slew ramping; when braking is active, `brake_current_a` ramps at `2.0 × max_current_slew_a_per_s`.)*

### Worked example (Verification Test 2)
With `I_max = 1.5 A`, `I_min = 1.2 A`, `V_start = 58.0 V`, `V_end = 56.0 V`, and `Vbat = 57.7 V`:
1. `floor_factor = 1.2 / 1.5 = 0.80`
2. `Ratio = (57.7 − 56.0) / (58.0 − 56.0) = 0.85`
3. `derate_factor = 0.80 + 0.85 × (1.0 − 0.80) = 0.97`
4. `I_limit = 1.5 × 0.97 = 1.455 A` (equivalently `1.2 + 0.85 × (1.5 − 1.2) = 1.455 A`)

## 5. State classification
Every cycle the code derives a raw state from `derate_factor`, `hold_limp`, and the alarm thresholds:

| State | Condition | Output current |
|-------|-----------|----------------|
| **NORMAL** | `derate_factor == 1.0`, `!hold_limp`, `Vbat ≥ v_in_alarm` and `T_fet ≤ temp_alarm` | No additional limit |
| **WARNING** | `derate_factor == 1.0`, `!hold_limp`, but `Vbat < v_in_alarm` or `T_fet > temp_alarm` | No additional limit (warning only; the web UI shows it as `ALARM`) |
| **LIMP_HOME** | `0 < derate_factor < 1.0`, or `hold_limp` is active inside a value-hysteresis band | `target × derate_factor` |
| **EMERGENCY** | `derate_factor ≤ 0.0` | `0 A`, **latched** |

Speed has no alarm threshold of its own; it acts only through `derate_factor`.

<p align="center"><img src="images/fsm-state-classification.png" width="520" alt="Flowchart classifying the supervision level"></p>
<p align="center"><em>Figure 1. Classification flowchart: CAN data is compared with the thresholds and mapped to NORMAL, ALARM (<code>WARNING</code> in the code), LIMP-HOME or EMERGENCY SHUTDOWN. Figure labels are in Vietnamese: <b>Dữ liệu CAN</b> = CAN data, <b>So sánh với ngưỡng?</b> = compare with thresholds?, <b>Đánh giá mức độ</b> = evaluate severity, <b>Mức 1</b> / <b>Mức 2</b> = level 1 / level 2, <b>Cho phép chạy 100% công suất</b> = full power allowed, <b>Bật đèn cảnh báo</b> = warning lamp on, <b>Giảm công suất motor</b> = reduce motor power, <b>Ngắt Pin</b> = cut the battery.</em></p>

## 6. State transitions

<p align="center"><img src="images/fsm-state-transitions.png" width="760" alt="State transition diagram of the safety monitor"></p>
<p align="center"><em>Figure 2. State transition diagram of the safety monitor (drawn by the authors).</em></p>

Labels in Figure 2 (Vietnamese):

| Label in the figure | Meaning |
|---------------------|---------|
| Vượt ngưỡng an toàn | Exceeds the safety (alarm) threshold |
| Vượt ngưỡng giới hạn tối đa | Exceeds the maximum-limit (cutoff) threshold |
| An toàn trở lại > 2s | Safe again, after more than 2 s |
| Cải thiện, ổn định > 2s | Improved and stable, after more than 2 s |
| Xuất hiện mã lỗi | A fault code appears |
| Clear/Reset trên Web | Clear / reset from the web UI |

How the code implements these transitions:

- **Moving to a more severe state** is immediate, in the same cycle the condition is detected (and resets `recover_since_us = 0`).
- **Moving to a less severe state** uses `recover_since_us` to require that the improved condition (`raw_state < state`) remains **continuously** valid for **at least 2 s**. Any single cycle where `raw_state >= state` resets `recover_since_us = 0`. Once 2 s of continuous recovery elapses, the FSM steps down **one level at a time** (`LIMP_HOME → WARNING`, then after another 2 s `WARNING → NORMAL`), matching the step-by-step transitions in Figure 2.
- **Fault codes.** In Figure 2 a fault code leads to `EMERGENCY`. In the code, a VESC fault code
  triggers the lockout of section 1 (output `0 A`) instead; the `EMERGENCY` state itself is entered
  through derating (voltage, MOSFET temperature or overspeed).
- **EMERGENCY (latched):** the output stays at `0 A` and the state does not clear when the
  measurements recover. Only `safety_monitor_reset()` returns it to `NORMAL`. It is called by the
  **Reset** button of the web UI (`throttle_control_clear_faults()`), when a lockout is released,
  and at start-up.

## 7. Design rationale
- **Two-layer hysteresis (value margins + 2 s continuous recovery):** while current is reduced in `LIMP_HOME`, battery voltage typically rebounds slightly (less `I·R` drop) or speed falls. Value-hysteresis margins (`+1 V`, `−5 °C`, `−5 %` ERPM via `hold_limp`) combined with a 2 s continuous-recovery timer (`recover_since_us`) and step-by-step relaxation prevent rapid state oscillation and vehicle jerking.
- **Floor current (`floor_factor`, 1.2 A):** keeps a minimum drive current in `LIMP_HOME` instead of
  cutting out abruptly, so the vehicle can still be moved out of a dangerous situation.
- **`EMERGENCY` latch:** after the most severe limits are reached (deep voltage sag, severe
  over-temperature, 15 % overspeed), restarting automatically as soon as a reading recovers could
  damage the hardware or endanger the rider. The output therefore stays at `0 A` until an operator
  has checked the vehicle and reset it deliberately.

## 8. Known issues
1. **Verification is partial.** The overspeed unit conversion (`erpm_now = |rpm| × MOTOR_POLE_PAIRS`) and two-layer hysteresis (`hold_limp` + `recover_since_us`) were verified via host unit tests; bench re-capture for those updated transitions is pending. See [verification.md](verification.md) for the bench tests that were run and their limits.
