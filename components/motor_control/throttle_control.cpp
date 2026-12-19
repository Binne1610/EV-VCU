#include "throttle_control.h"
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "nvs.h"
#include "nvs_flash.h"
#include "safety_monitor.h"
#include "vesc_can.h"
#include "vesc_control_cmd.h"
#include <math.h>
#include <string.h>

static const char *TAG = "THROTTLE";

static throttle_control_config_t s_cfg;
static adc_oneshot_unit_handle_t s_adc_handle = nullptr;
static adc_cali_handle_t s_adc_cali = nullptr;

static float s_output_current_a = 0.0f;
static float s_output_brake_current_a = 0.0f;
static int64_t s_last_update_us = 0;

/* Safety-start requires throttle to return near 0 on boot and after lockout release
 * to prevent sudden acceleration if throttle is held high during fault recovery. */
static bool s_safety_start_passed = false;

static bool s_locked = false;
static char s_lock_reason[64] = {0};

/* Virtual Control State */
static bool s_virtual_mode = false;
static motor_control_mode_t s_control_mode = MODE_CURRENT;
static float s_virtual_target = 0.0f;
static bool s_virtual_brake = false;
static int64_t s_virtual_last_cmd_us = 0;
static bool s_virtual_reverse = false;

/* Drive Mode */
static drive_mode_t s_drive_mode = DRIVE_MODE_NORMAL;

/* Safety context for state machine */
static safety_monitor_ctx_t s_safety_ctx;

/* ============================================================
 * Init
 * ============================================================ */
void throttle_control_init(const throttle_control_config_t *cfg) {
  memcpy(&s_cfg, cfg, sizeof(s_cfg));

  if (s_cfg.v_in_cutoff_start == 0.0f) {
    s_cfg.v_in_alarm = 45.0f;
    s_cfg.v_in_cutoff_start = 42.0f;
    s_cfg.v_in_cutoff_end = 39.0f;
    s_cfg.erpm_max = 60000.0f;
    s_cfg.temp_motor_alarm = 75.0f;
    s_cfg.temp_motor_cutoff_start = 85.0f;
    s_cfg.temp_motor_cutoff_end = 100.0f;
  }

  adc_oneshot_unit_init_cfg_t unit_cfg{};
  unit_cfg.unit_id = ADC_UNIT_1;
  ESP_ERROR_CHECK(adc_oneshot_new_unit(&unit_cfg, &s_adc_handle));

  adc_oneshot_chan_cfg_t chan_cfg = {
      .atten = ADC_ATTEN_DB_12, // 0-3.3V range for voltage-divided 0.8-4.2V throttle
      .bitwidth = ADC_BITWIDTH_DEFAULT,
  };
  ESP_ERROR_CHECK(adc_oneshot_config_channel(
      s_adc_handle, s_cfg.throttle_adc_channel, &chan_cfg));

  adc_cali_line_fitting_config_t cali_cfg = {
      .unit_id = ADC_UNIT_1,
      .atten = ADC_ATTEN_DB_12,
      .bitwidth = ADC_BITWIDTH_DEFAULT,
      .default_vref = 0,
  };
  if (adc_cali_create_scheme_line_fitting(&cali_cfg, &s_adc_cali) != ESP_OK) {
    ESP_LOGW(TAG, "ADC calibration unavailable, falling back to linear approximation");
    s_adc_cali = nullptr;
  }

  gpio_config_t io_cfg = {};
  io_cfg.pin_bit_mask = (1ULL << s_cfg.brake_switch_pin) |
                        (1ULL << s_cfg.reverse_switch_pin) |
                        (1ULL << s_cfg.forward_switch_pin);
  io_cfg.mode = GPIO_MODE_INPUT;
  io_cfg.pull_up_en = GPIO_PULLUP_ENABLE;
  io_cfg.pull_down_en = GPIO_PULLDOWN_DISABLE;
  io_cfg.intr_type = GPIO_INTR_DISABLE;
  ESP_ERROR_CHECK(gpio_config(&io_cfg));

  s_output_current_a = 0.0f;
  s_output_brake_current_a = 0.0f;
  s_safety_start_passed = false;
  s_last_update_us = esp_timer_get_time();

  throttle_control_load_nvs();

  safety_monitor_reset(&s_safety_ctx);

  ESP_LOGI(TAG,
           "Throttle control da khoi tao, cho tay ga ve 0 de qua Safety Start");
}

void throttle_control_set_lockout(bool locked, const char *reason) {
  if (locked && !s_locked) {
    ESP_LOGW(TAG, "LOCKOUT enabled: %s", reason ? reason : "unknown");
    strncpy(s_lock_reason, reason ? reason : "unknown",
            sizeof(s_lock_reason) - 1);
    s_safety_start_passed = false;
    s_virtual_target = 0.0f;
    s_output_current_a = 0.0f; // Cut current immediately without ramping
    s_output_brake_current_a = 0.0f;
    vesc_motor_cmd_set_current(0.0f);
  } else if (!locked && s_locked) {
    ESP_LOGI(TAG, "LOCKOUT cleared, waiting for Safety Start");
    safety_monitor_reset(&s_safety_ctx);
  }
  s_locked = locked;
}

/* ============================================================
 * Virtual Control Setters
 * ============================================================ */
void throttle_control_set_virtual_mode(bool enable) {
  s_virtual_mode = enable;
  if (!enable) {
    s_virtual_target = 0.0f;
    s_virtual_brake = false;
  }
  ESP_LOGI(TAG, "Virtual Mode: %s", enable ? "ON" : "OFF");
}

bool throttle_control_get_virtual_mode(void) { return s_virtual_mode; }

void throttle_control_set_virtual_brake(bool active) {
  s_virtual_brake = active;
  s_virtual_last_cmd_us = esp_timer_get_time();
}

/* ============================================================
 * Drive Mode Setters
 * ============================================================ */
void throttle_control_set_drive_mode(drive_mode_t mode) {
  s_drive_mode = mode;
  ESP_LOGI(TAG, "Drive Mode changed to: %d", mode);
}

drive_mode_t throttle_control_get_drive_mode(void) { return s_drive_mode; }

/* Read throttle ADC and normalize to 0.0 - 1.0 with deadzone and clamping */
static float read_throttle_fraction(void) {
  int raw = 0;
  adc_oneshot_read(s_adc_handle, s_cfg.throttle_adc_channel, &raw);

  int mv;
  if (s_adc_cali != nullptr) {
    adc_cali_raw_to_voltage(s_adc_cali, raw, &mv);
  } else {
    mv = raw * 3300 / 4095;
  }

  float frac = (float)(mv - s_cfg.throttle_mv_min) /
               (float)(s_cfg.throttle_mv_max - s_cfg.throttle_mv_min);

  if (frac < 0.0f)
    frac = 0.0f;
  if (frac > 1.0f)
    frac = 1.0f;

  if (frac < s_cfg.deadzone_frac) {
    frac = 0.0f;
  }
  return frac;
}

/* ============================================================
 * Update — gọi định kỳ từ task
 * ============================================================ */
void throttle_control_update(void) {
  int64_t now_us = esp_timer_get_time();
  float dt_s = (float)(now_us - s_last_update_us) / 1e6f;
  if (dt_s <= 0.0f)
    dt_s = 0.001f;
  s_last_update_us = now_us;

  float throttle_frac = read_throttle_fraction();
  bool brake_pressed = throttle_control_is_braking();
  bool reverse_active = throttle_control_is_reversing();
  bool forward_active = throttle_control_is_forwarding();

  // Neutral gear when neither forward nor reverse switch is active
  bool neutral_active = (!forward_active && !reverse_active);

  if (s_virtual_mode) {
    if ((now_us - s_virtual_last_cmd_us) > 60000000) { // 60s Web UI disconnect timeout
      s_virtual_target = 0.0f;
    }
    neutral_active = false;
  }

  float mode_current_mul = 1.0f;
  float mode_erpm_mul = 1.0f;
  float mode_slew_mul = 1.0f;

  if (s_drive_mode == DRIVE_MODE_ECO) {
    mode_current_mul = 0.5f;
    mode_erpm_mul = 0.6f;
    mode_slew_mul = 0.5f;
  } else if (s_drive_mode == DRIVE_MODE_SPORT) {
    mode_current_mul = 1.0f;
    mode_erpm_mul = 1.0f;
    mode_slew_mul = 2.0f;
  }

  float max_curr = s_cfg.max_current_forward_a * mode_current_mul;
  float current_erpm_max = s_cfg.erpm_max * mode_erpm_mul;

  const float MIN_LIMP_HOME_CURRENT_A = 1.2f;
  float floor_factor =
      (max_curr > 0.0f) ? (MIN_LIMP_HOME_CURRENT_A / max_curr) : 0.0f;
  if (floor_factor > 1.0f)
    floor_factor = 1.0f;

  // ---- Supervisory Logic (Telemetry) ----
  VescTelemetry t = vesc_telemetry_get_snapshot();
  float derated_current = safety_monitor_apply_derating(
      &s_safety_ctx, max_curr, &t, s_cfg.v_in_alarm, s_cfg.v_in_cutoff_start,
      s_cfg.v_in_cutoff_end, s_cfg.temp_motor_alarm,
      s_cfg.temp_motor_cutoff_start, s_cfg.temp_motor_cutoff_end,
      current_erpm_max, now_us, floor_factor);

  float derate_factor = (max_curr > 0.0f) ? (derated_current / max_curr) : 1.0f;

  bool skip_motor_control = false;

  // ---- Lockout: bị khoá do fault critical ----
  if (s_locked || s_safety_ctx.state == SAFETY_STATE_EMERGENCY) {
    s_output_current_a = 0.0f;
    s_output_brake_current_a = 0.0f;
    vesc_motor_cmd_set_current(0.0f);
    skip_motor_control = true;
  } else if (brake_pressed) {
    float brake_slew = s_cfg.max_current_slew_a_per_s * 2.0f * dt_s;
    if (s_output_brake_current_a < s_cfg.brake_current_a) {
      s_output_brake_current_a += brake_slew;
      if (s_output_brake_current_a > s_cfg.brake_current_a) {
        s_output_brake_current_a = s_cfg.brake_current_a;
      }
    }
    vesc_motor_cmd_set_current_brake(s_output_brake_current_a);
    s_output_current_a = 0.0f;
    skip_motor_control = true;
  } else {
    s_output_brake_current_a = 0.0f;
  }

  if (!skip_motor_control) {
    if (s_virtual_mode) {
      float final_target = s_virtual_target;
      if (reverse_active) {
        final_target = -final_target;
      }

      if (s_control_mode == MODE_CURRENT) {
        if (final_target > s_cfg.max_current_forward_a)
          final_target = s_cfg.max_current_forward_a;
        if (final_target < -s_cfg.max_current_reverse_a)
          final_target = -s_cfg.max_current_reverse_a;
      } else if (s_control_mode == MODE_DUTY) {
        if (final_target > s_cfg.duty_max)
          final_target = s_cfg.duty_max;
        if (final_target < s_cfg.duty_min)
          final_target = s_cfg.duty_min;
      } else if (s_control_mode == MODE_RPM) {
        if (final_target > s_cfg.erpm_max)
          final_target = s_cfg.erpm_max;
        if (final_target < -s_cfg.erpm_max)
          final_target = -s_cfg.erpm_max;
      }

      if (s_control_mode == MODE_CURRENT) {
        float derated_limit =
            s_cfg.max_current_forward_a * mode_current_mul * derate_factor;
        if (reverse_active) {
          derated_limit =
              s_cfg.max_current_reverse_a * mode_current_mul * derate_factor;
        }

        if (fabs(final_target) > derated_limit) {
          final_target = (final_target > 0) ? derated_limit : -derated_limit;
        }

        vesc_motor_cmd_set_current(final_target);
        s_output_current_a = final_target;
      } else if (s_control_mode == MODE_DUTY) {
        final_target *= derate_factor;
        vesc_motor_cmd_set_duty(final_target);
        s_output_current_a = 0.0f;
      } else if (s_control_mode == MODE_RPM) {
        final_target *= derate_factor;
        vesc_motor_cmd_set_rpm(final_target);
        s_output_current_a = 0.0f;
      }
    } else {
      if (!safety_monitor_check_start(throttle_frac, &s_safety_start_passed)) {
        s_output_current_a = 0.0f;
        vesc_motor_cmd_set_current(0.0f);
        skip_motor_control = true;
      }

      if (!skip_motor_control) {
        float target = 0.0f;
        float current_limit = 0.0f;
        if (neutral_active) {
          target = 0.0f;
          current_limit = max_curr;
        } else if (reverse_active) {
          current_limit = s_cfg.max_current_reverse_a * mode_current_mul;
          target = -(throttle_frac * current_limit);
        } else {
          current_limit = max_curr;
          target = throttle_frac * current_limit;
        }

        float derated_limit = current_limit * derate_factor;
        if (fabs(target) > derated_limit) {
          target = (target > 0) ? derated_limit : -derated_limit;
        }

        // Slew-rate limiter to smooth current transitions
        float max_step =
            (s_cfg.max_current_slew_a_per_s * mode_slew_mul) * dt_s;
        float delta = target - s_output_current_a;

        if (delta > max_step)
          delta = max_step;
        if (delta < -max_step)
          delta = -max_step;

        s_output_current_a += delta;
        vesc_motor_cmd_set_current(s_output_current_a);
      }
    }
  }

  // ---- CSV Data Logging for Plotting (4 times per second) ----
  static int64_t s_last_csv_log_us = 0;
  if (now_us - s_last_csv_log_us > 250000) {
    float display_target =
        s_virtual_mode ? s_virtual_target : (max_curr * throttle_frac);
    ESP_LOGI("CSV_PLOT", "%.2f,%.0f,%.2f,%.2f,%.2f,%d", t.input_voltage, t.rpm,
             display_target, s_output_current_a, derate_factor,
             s_safety_ctx.state);
    s_last_csv_log_us = now_us;
  }
}

void throttle_control_set_virtual_target(motor_control_mode_t mode,
                                         float target) {
  s_control_mode = mode;
  s_virtual_target = target;
  s_virtual_last_cmd_us = esp_timer_get_time();
}

bool throttle_control_is_braking(void) {
  bool physical = (gpio_get_level(s_cfg.brake_switch_pin) == 0);
  return physical || s_virtual_brake;
}

void throttle_control_set_virtual_reverse(bool active) {
  s_virtual_reverse = active;
}

bool throttle_control_is_reversing(void) {
  bool physical = (gpio_get_level(s_cfg.reverse_switch_pin) == 0);
  return physical || s_virtual_reverse;
}

bool throttle_control_is_forwarding(void) {
  bool physical = (gpio_get_level(s_cfg.forward_switch_pin) == 0);
  return physical || (!s_virtual_reverse && s_virtual_mode);
}

/* ============================================================
 * Xóa lỗi
 * ============================================================ */
void throttle_control_clear_faults(void) {
  safety_monitor_reset(&s_safety_ctx);
  s_locked = false;
  s_safety_start_passed = false;
  s_virtual_target = 0.0f;
  s_output_current_a = 0.0f;
  ESP_LOGI(TAG, "Da xoa tat ca loi an toan (Web Reset), cho Safety Start");
}

const char *throttle_control_get_fault_text(void) {
  if (s_locked) {
    return s_lock_reason;
  }
  if (s_safety_ctx.state == SAFETY_STATE_EMERGENCY) {
    return "LATCHED: EMERGENCY SHUTDOWN (ERPM/Voltage)";
  }
  if (s_safety_ctx.state == SAFETY_STATE_LIMP_HOME) {
    return "WARNING: LIMP-HOME MODE";
  }
  if (s_safety_ctx.state == SAFETY_STATE_WARNING) {
    return "ALARM: PARAMETER NEAR LIMIT";
  }
  return NULL; // Khong co loi noi bo
}

/* ============================================================
 * NVS Configuration
 * ============================================================ */
void throttle_control_load_nvs(void) {
  nvs_handle_t handle;
  esp_err_t err = nvs_open("motor_cfg", NVS_READONLY, &handle);
  if (err == ESP_OK) {
    uint32_t val;
    if (nvs_get_u32(handle, "lim_fwd", &val) == ESP_OK)
      s_cfg.max_current_forward_a = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_rev", &val) == ESP_OK)
      s_cfg.max_current_reverse_a = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_brk", &val) == ESP_OK)
      s_cfg.brake_current_a = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_slew", &val) == ESP_OK)
      s_cfg.max_current_slew_a_per_s = val / 1000.0f;

    if (nvs_get_u32(handle, "lim_v_alarm", &val) == ESP_OK)
      s_cfg.v_in_alarm = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_v_start", &val) == ESP_OK)
      s_cfg.v_in_cutoff_start = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_v_end", &val) == ESP_OK)
      s_cfg.v_in_cutoff_end = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_erpm", &val) == ESP_OK)
      s_cfg.erpm_max = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_t_alarm", &val) == ESP_OK)
      s_cfg.temp_motor_alarm = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_t_start", &val) == ESP_OK)
      s_cfg.temp_motor_cutoff_start = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_t_end", &val) == ESP_OK)
      s_cfg.temp_motor_cutoff_end = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_vin_min", &val) == ESP_OK)
      s_cfg.v_in_min = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_vin_max", &val) == ESP_OK)
      s_cfg.v_in_max = val / 1000.0f;
    int32_t ival = 0;
    if (nvs_get_i32(handle, "lim_duty_min", &ival) == ESP_OK)
      s_cfg.duty_min = ival / 1000.0f;
    if (nvs_get_u32(handle, "lim_duty_max", &val) == ESP_OK)
      s_cfg.duty_max = val / 1000.0f;
    if (nvs_get_u32(handle, "lim_fault_t", &val) == ESP_OK) {
      if (val == 0)
        val = 500; // Bảo vệ: Không cho phép timeout = 0ms
      s_cfg.fault_stop_time_ms = val;
    }

    nvs_close(handle);
    ESP_LOGI(TAG, "Loaded limits from NVS: Fwd=%.1fA, Rev=%.1fA, Brk=%.1fA",
             s_cfg.max_current_forward_a, s_cfg.max_current_reverse_a,
             s_cfg.brake_current_a);
  } else {
    ESP_LOGI(
        TAG,
        "No NVS limits found, using defaults: Fwd=%.1fA, Rev=%.1fA, Brk=%.1fA",
        s_cfg.max_current_forward_a, s_cfg.max_current_reverse_a,
        s_cfg.brake_current_a);
  }
}

void throttle_control_get_soft_limits(motor_soft_limits_t *limits) {
  if (limits) {
    limits->fwd = s_cfg.max_current_forward_a;
    limits->rev = s_cfg.max_current_reverse_a;
    limits->brk = s_cfg.brake_current_a;
    limits->slew = s_cfg.max_current_slew_a_per_s;
    limits->v_alarm = s_cfg.v_in_alarm;
    limits->v_start = s_cfg.v_in_cutoff_start;
    limits->v_end = s_cfg.v_in_cutoff_end;
    limits->erpm = s_cfg.erpm_max;
    limits->t_alarm = s_cfg.temp_motor_alarm;
    limits->t_start = s_cfg.temp_motor_cutoff_start;
    limits->t_end = s_cfg.temp_motor_cutoff_end;
    limits->v_in_min = s_cfg.v_in_min;
    limits->v_in_max = s_cfg.v_in_max;
    limits->duty_min = s_cfg.duty_min;
    limits->duty_max = s_cfg.duty_max;
    limits->fault_stop_time_ms = s_cfg.fault_stop_time_ms;
  }
}

void throttle_control_update_soft_limits(const motor_soft_limits_t *limits) {
  if (!limits)
    return;

  auto clampf = [](float v, float lo, float hi) {
    return (v < lo) ? lo : ((v > hi) ? hi : v);
  };

  s_cfg.max_current_forward_a = clampf(limits->fwd, 0.0f, 150.0f);
  s_cfg.max_current_reverse_a = clampf(limits->rev, 0.0f, 100.0f);
  s_cfg.brake_current_a = clampf(limits->brk, 0.0f, 150.0f);
  s_cfg.max_current_slew_a_per_s = clampf(limits->slew, 1.0f, 500.0f);
  s_cfg.v_in_alarm = clampf(limits->v_alarm, 0.0f, 120.0f);
  s_cfg.v_in_cutoff_start = clampf(limits->v_start, 0.0f, 120.0f);
  s_cfg.v_in_cutoff_end = clampf(limits->v_end, 0.0f, s_cfg.v_in_cutoff_start);
  s_cfg.erpm_max = clampf(limits->erpm, 1000.0f, 200000.0f);
  s_cfg.temp_motor_alarm = clampf(limits->t_alarm, 0.0f, 150.0f);
  s_cfg.temp_motor_cutoff_start = clampf(limits->t_start, 0.0f, 150.0f);
  s_cfg.temp_motor_cutoff_end = clampf(limits->t_end, s_cfg.temp_motor_cutoff_start, 160.0f);
  s_cfg.v_in_min = clampf(limits->v_in_min, 0.0f, 120.0f);
  s_cfg.v_in_max = clampf(limits->v_in_max, s_cfg.v_in_min, 120.0f);
  s_cfg.duty_min = clampf(limits->duty_min, -1.0f, 0.0f);
  s_cfg.duty_max = clampf(limits->duty_max, 0.0f, 1.0f);
  s_cfg.fault_stop_time_ms = (limits->fault_stop_time_ms == 0) ? 500 : limits->fault_stop_time_ms;

  nvs_handle_t handle;
  esp_err_t err = nvs_open("motor_cfg", NVS_READWRITE, &handle);
  if (err == ESP_OK) {
    nvs_set_u32(handle, "lim_fwd", (uint32_t)(s_cfg.max_current_forward_a * 1000));
    nvs_set_u32(handle, "lim_rev", (uint32_t)(s_cfg.max_current_reverse_a * 1000));
    nvs_set_u32(handle, "lim_brk", (uint32_t)(s_cfg.brake_current_a * 1000));
    nvs_set_u32(handle, "lim_slew", (uint32_t)(s_cfg.max_current_slew_a_per_s * 1000));

    nvs_set_u32(handle, "lim_v_alarm", (uint32_t)(s_cfg.v_in_alarm * 1000));
    nvs_set_u32(handle, "lim_v_start", (uint32_t)(s_cfg.v_in_cutoff_start * 1000));
    nvs_set_u32(handle, "lim_v_end", (uint32_t)(s_cfg.v_in_cutoff_end * 1000));
    nvs_set_u32(handle, "lim_erpm", (uint32_t)(s_cfg.erpm_max * 1000));
    nvs_set_u32(handle, "lim_t_alarm", (uint32_t)(s_cfg.temp_motor_alarm * 1000));
    nvs_set_u32(handle, "lim_t_start", (uint32_t)(s_cfg.temp_motor_cutoff_start * 1000));
    nvs_set_u32(handle, "lim_t_end", (uint32_t)(s_cfg.temp_motor_cutoff_end * 1000));
    nvs_set_u32(handle, "lim_vin_min", (uint32_t)(s_cfg.v_in_min * 1000));
    nvs_set_u32(handle, "lim_vin_max", (uint32_t)(s_cfg.v_in_max * 1000));
    nvs_set_i32(handle, "lim_duty_min", (int32_t)(s_cfg.duty_min * 1000));
    nvs_set_u32(handle, "lim_duty_max", (uint32_t)(s_cfg.duty_max * 1000));
    nvs_set_u32(handle, "lim_fault_t", s_cfg.fault_stop_time_ms);

    nvs_commit(handle);
    nvs_close(handle);
    ESP_LOGD(TAG, "Saved soft limits to NVS");
  }
}