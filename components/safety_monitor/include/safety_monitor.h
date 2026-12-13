#pragma once

#include "vesc_can.h"
#include <stdint.h>

/**
 * @brief Checks if the safety start condition (throttle near 0) is met.
 * 
 * @param throttle_frac The current throttle fraction (0.0 to 1.0)
 * @param s_safety_start_passed Pointer to the state variable.
 * @return true if safety start has passed, false otherwise.
 */
bool safety_monitor_check_start(float throttle_frac, bool *s_safety_start_passed);

typedef enum {
    SAFETY_STATE_NORMAL = 0,
    SAFETY_STATE_WARNING,
    SAFETY_STATE_LIMP_HOME,
    SAFETY_STATE_EMERGENCY
} safety_state_t;

typedef struct {
    safety_state_t state;
    int64_t state_enter_us;
    int64_t recover_since_us;
    int64_t last_alarm_log_us;
} safety_monitor_ctx_t;

void safety_monitor_reset(safety_monitor_ctx_t *ctx);

float safety_monitor_apply_derating(
    safety_monitor_ctx_t *ctx,
    float target_current_a, 
    const VescTelemetry* telemetry, 
    float v_in_alarm,
    float v_in_cutoff_start, 
    float v_in_cutoff_end, 
    float temp_alarm,
    float temp_cutoff_start, 
    float temp_cutoff_end, 
    float erpm_max, 
    int64_t now_us,
    float floor_factor);
