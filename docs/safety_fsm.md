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

> The temperature thresholds are stored under the name `temp_motor_*` in the configuration but
> are compared with the **MOSFET** temperature (`temp_fet`).

## 4. Derate factor
`derate_factor = min(derate_V, derate_T, derate_speed)`. Each term is `1.0` when its limit is not
exceeded, and is interpolated between `floor_factor` and `1.0` inside its derating region:
`derate = floor_factor + ratio × (1 − floor_factor)`.

**Battery voltage (`Vbat`).** Start threshold `v_start_eff` is `42.0 V`, or `43.0 V` when the
current state is `LIMP_HOME` or worse:
- `Vbat ≥ v_start_eff`: `derate_V = 1.0`
- `39.0 V < Vbat < v_start_eff`: `ratio = (Vbat − 39.0) / (42.0 − 39.0)`, clamped to at most `1.0`
- `37.0 V < Vbat ≤ 39.0 V`: `derate_V = floor_factor`
- `Vbat ≤ 37.0 V` (`v_in_cutoff_end − 2.0 V`): `derate_V = 0.0`

**MOSFET temperature (`T_fet`).** Start threshold `t_start_eff` is `85 °C`, or `80 °C` when the
state is `LIMP_HOME` or worse:
- `T_fet ≤ t_start_eff`: `derate_T = 1.0`
- `85 °C < T_fet < 100 °C`: `ratio = (100 − T_fet) / (100 − 85)`, clamped to at most `1.0`
- `100 °C ≤ T_fet < 110 °C`: `derate_T = floor_factor`
- `T_fet ≥ 110 °C` (`temp_cutoff_end + 10 °C`): `derate_T = 0.0`

**Speed.** Uses electrical speed `erpm_now = |t->rpm| × MOTOR_POLE_PAIRS` (`15` pole pairs). Start threshold is `erpm_max × mode_erpm_mul`, or `0.95×` that value when the state is `LIMP_HOME` or worse. With `over = erpm_now − erpm_max` and a window of `10 % × erpm_max`:
- Below the threshold: `derate_speed = 1.0`
- `0 % ≤ over < 10 %`: `ratio = (window − over) / window`, clamped to at most `1.0`
- `10 % ≤ over < 15 %`: `derate_speed = floor_factor`
- `over ≥ 15 %`: `derate_speed = 0.0`

Inside any value-hysteresis band (`42.0–43.0 V`, `80–85 °C`, or `0.95–1.0× erpm_max` while `state >= LIMP_HOME`), `ratio` is clamped to `1.0` so drive current is not reduced, while `hold_limp` keeps the FSM state at `LIMP_HOME` until the parameter recovers past the hysteresis margin.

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
