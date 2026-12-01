#ifndef THROTTLE_CONTROL_H
#define THROTTLE_CONTROL_H

#include "driver/gpio.h"
#include "hal/adc_types.h"
#include <stdint.h>


/** @brief Hardware pinout, calibration, and safety limits for throttle control. */
typedef struct {
  adc_channel_t throttle_adc_channel;
  gpio_num_t brake_switch_pin;   // Active LOW with internal pull-up
  gpio_num_t forward_switch_pin; // Active LOW with internal pull-up
  gpio_num_t reverse_switch_pin; // Active LOW with internal pull-up

  int throttle_mv_min;
  int throttle_mv_max;
  float deadzone_frac;

  float max_current_forward_a;
  float max_current_reverse_a;
  float brake_current_a;
  float max_current_slew_a_per_s;

  // Supervisory Level 2: Derating limits
  float v_in_alarm;
  float v_in_cutoff_start;
  float v_in_cutoff_end;

  float erpm_max;

  float temp_motor_alarm;
  float temp_motor_cutoff_start;
  float temp_motor_cutoff_end;

  float v_in_min;
  float v_in_max;
  float duty_min;
  float duty_max;
  uint32_t fault_stop_time_ms;
} throttle_control_config_t;

/** @brief Runtime soft limits synchronized between Web UI and NVS. */
typedef struct {
  float fwd;
  float rev;
  float brk;
  float slew;
  float v_alarm;
  float v_start;
  float v_end;
  float erpm;
  float t_alarm;
  float t_start;
  float t_end;
  float v_in_min;
  float v_in_max;
  float duty_min;
  float duty_max;
  uint32_t fault_stop_time_ms;
} motor_soft_limits_t;

void throttle_control_init(const throttle_control_config_t *cfg);

/** @brief Periodic control loop update (recommended 50-100 Hz). */
void throttle_control_update(void);

/**
 * @brief Lock/unlock throttle output on critical faults (e.g. CAN timeout).
 *        Requires throttle to return to zero (safety-start) after unlocking.
 */
void throttle_control_set_lockout(bool locked, const char *reason);

/* ============================================================
 * Virtual Control (Web/Remote Override)
 * ============================================================ */

typedef enum {
  MODE_CURRENT,
  MODE_DUTY,
  MODE_RPM
} motor_control_mode_t;

void throttle_control_set_virtual_mode(bool enable);
bool throttle_control_get_virtual_mode(void);

void throttle_control_set_virtual_target(motor_control_mode_t mode, float target);

void throttle_control_set_virtual_brake(bool active);
bool throttle_control_is_braking(void);

void throttle_control_set_virtual_reverse(bool active);
bool throttle_control_is_forwarding(void);
bool throttle_control_is_reversing(void);

void throttle_control_load_nvs(void);
void throttle_control_get_soft_limits(motor_soft_limits_t *limits);
void throttle_control_update_soft_limits(const motor_soft_limits_t *limits);

void throttle_control_clear_faults(void);
const char* throttle_control_get_fault_text(void);

/* ============================================================
 * Drive Modes (Eco, Normal, Sport)
 * ============================================================ */

typedef enum {
  DRIVE_MODE_ECO,
  DRIVE_MODE_NORMAL,
  DRIVE_MODE_SPORT
} drive_mode_t;

void throttle_control_set_drive_mode(drive_mode_t mode);
drive_mode_t throttle_control_get_drive_mode(void);

#endif // THROTTLE_CONTROL_H