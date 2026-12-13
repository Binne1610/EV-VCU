#include "safety_monitor.h"
#include "esp_log.h"
#include "esp_timer.h"
#include <math.h>

static const char *TAG = "SAFETY";

bool safety_monitor_check_start(float throttle_frac,
                                bool *s_safety_start_passed) {
  if (!*s_safety_start_passed) {
    if (throttle_frac < 0.02f) {
      *s_safety_start_passed = true;
      ESP_LOGI(TAG, "Safety Start OK, throttle enabled");
    } else {
      return false;
    }
  }
  return true;
}
void safety_monitor_reset(safety_monitor_ctx_t *ctx) {
  ctx->state = SAFETY_STATE_NORMAL;
  ctx->state_enter_us = esp_timer_get_time();
  ctx->recover_since_us = 0;
}

float safety_monitor_apply_derating(
    safety_monitor_ctx_t *ctx, float target_current_a, const VescTelemetry *t,
    float v_in_alarm, float v_in_cutoff_start, float v_in_cutoff_end,
    float temp_alarm, float temp_cutoff_start, float temp_cutoff_end,
    float erpm_max, int64_t now_us, float floor_factor) {

  float derate_factor = 1.0f;

  // Value hysteresis margins for derating recovery
  float hys_v = 1.0f;
  float hys_t = 5.0f;
  float hys_rpm = erpm_max * 0.05f;

  // 1. Voltage derating (5-point: Alarm -> Start -> Limp -> End -> Emergency)
  float v_start_eff = (ctx->state >= SAFETY_STATE_LIMP_HOME)
                          ? (v_in_cutoff_start + hys_v)
                          : v_in_cutoff_start;

  if (t->input_voltage < v_start_eff) {
    if (t->input_voltage <= v_in_cutoff_end - 2.0f) {
      derate_factor = 0.0f;
    } else if (t->input_voltage <= v_in_cutoff_end) {
      derate_factor = floor_factor;
    } else {
      float ratio = (t->input_voltage - v_in_cutoff_end) /
                    (v_in_cutoff_start - v_in_cutoff_end);
      if (ratio > 1.0f)
        ratio = 1.0f; // Hysteresis clamp
      derate_factor = floor_factor + ratio * (1.0f - floor_factor);
    }
  }

  // 2. Temp Derating (Mosfet)
  float t_start_eff = (ctx->state >= SAFETY_STATE_LIMP_HOME)
                          ? (temp_cutoff_start - hys_t)
                          : temp_cutoff_start;
  if (t->temp_fet > t_start_eff) {
    float temp_derate = 1.0f;

    if (t->temp_fet >= temp_cutoff_end + 10.0f) {
      temp_derate = 0.0f;
    } else if (t->temp_fet >= temp_cutoff_end) {
      temp_derate = floor_factor;
    } else {
      float ratio = (temp_cutoff_end - t->temp_fet) /
                    (temp_cutoff_end - temp_cutoff_start);
      if (ratio > 1.0f)
        ratio = 1.0f; // Hysteresis clamp
      temp_derate = floor_factor + ratio * (1.0f - floor_factor);
    }
    if (temp_derate < derate_factor)
      derate_factor = temp_derate;
  }

  // 3. RPM derating (10% overspeed window, 15% hard cutoff)
  float rpm_start_eff =
      (ctx->state >= SAFETY_STATE_LIMP_HOME) ? (erpm_max - hys_rpm) : erpm_max;
  const float erpm_now = fabsf(t->rpm) * MOTOR_POLE_PAIRS;
  if (erpm_now > rpm_start_eff) {
    float rpm_derate = 1.0f;
    float over_rpm = erpm_now - erpm_max;
    float rpm_window = erpm_max * 0.1f;

    if (over_rpm >= rpm_window + (erpm_max * 0.05f)) {
      rpm_derate = 0.0f;
    } else if (over_rpm >= rpm_window) {
      rpm_derate = floor_factor;
    } else {
      float ratio = (rpm_window - over_rpm) / rpm_window;
      if (ratio > 1.0f)
        ratio = 1.0f;
      rpm_derate = floor_factor + ratio * (1.0f - floor_factor);
    }
    if (rpm_derate < derate_factor)
      derate_factor = rpm_derate;
  }

  // Emergency state is latched until explicit reset (power cycle or web reset)
  if (ctx->state == SAFETY_STATE_EMERGENCY) {
    if (now_us - ctx->last_alarm_log_us > 1000000) {
      ESP_LOGD(
          TAG,
          "EMERGENCY LATCHED - requires reset (e.g. power cycle or web reset)");
      ctx->last_alarm_log_us = now_us;
    }
    return 0.0f;
  }

  // Keep LIMP_HOME active while any parameter remains inside the value-hysteresis band
  bool hold_limp = false;
  if (ctx->state >= SAFETY_STATE_LIMP_HOME) {
    hold_limp = (t->input_voltage < v_in_cutoff_start + hys_v) ||
                (t->temp_fet > temp_cutoff_start - hys_t) ||
                (fabs(t->rpm) > erpm_max - hys_rpm);
  }

  safety_state_t raw_state = SAFETY_STATE_NORMAL;
  if (derate_factor <= 0.0f) {
    if (ctx->state != SAFETY_STATE_EMERGENCY) {
      ESP_LOGD(TAG,
               "EMERGENCY TRIGGERED: Vin=%.1f (Start=%.1f, End=%.1f), "
               "Tfet=%.1f, RPM=%.0f, erpm_max=%.0f",
               t->input_voltage, v_in_cutoff_start, v_in_cutoff_end,
               t->temp_fet, t->rpm, erpm_max);
    }
    raw_state = SAFETY_STATE_EMERGENCY;
  } else if (derate_factor < 1.0f || hold_limp) {
    raw_state = SAFETY_STATE_LIMP_HOME;
  } else if (t->input_voltage < v_in_alarm || t->temp_fet > temp_alarm) {
    raw_state = SAFETY_STATE_WARNING;
  }

  // Time hysteresis: require 2s of continuous improved conditions before stepping down one level
  const int64_t SETTLE_US = 2000000;
  if (raw_state < ctx->state) {
    if (ctx->recover_since_us == 0) {
      ctx->recover_since_us = now_us;
      raw_state = ctx->state;
    } else if (now_us - ctx->recover_since_us < SETTLE_US) {
      raw_state = ctx->state;
    } else {
      raw_state = (safety_state_t)((int)ctx->state - 1);
      ctx->recover_since_us = 0;
    }
  } else {
    ctx->recover_since_us = 0;
  }

  if (raw_state != ctx->state) {
    ESP_LOGD(TAG, "Safety State change: %d -> %d", ctx->state, raw_state);
    ctx->state = raw_state;
    ctx->state_enter_us = now_us;
  }

  // Xử lý báo log Alarm
  if (ctx->state != SAFETY_STATE_NORMAL) {
    if (now_us - ctx->last_alarm_log_us > 1000000) {
      ESP_LOGD(
          TAG,
          "SUPERVISORY ALARM (State %d): V=%.1f, T_FET=%.1f, RPM=%.0f. Derate "
          "factor: %.2f",
          ctx->state, t->input_voltage, t->temp_fet, t->rpm, derate_factor);
      ctx->last_alarm_log_us = now_us;
    }
  }

  if (ctx->state == SAFETY_STATE_EMERGENCY) {
    return 0.0f;
  }

  return target_current_a * derate_factor;
}
