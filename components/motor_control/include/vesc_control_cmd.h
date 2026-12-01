#ifndef VESC_MOTOR_CMD_H
#define VESC_MOTOR_CMD_H

#include "can_router.h"
#include <stdint.h>

/* One-way CAN command interface for VESC (no reply expected). */

void vesc_motor_cmd_init(CanRouter *router, uint8_t target_vesc_id);

/** @brief Set motor current in Amps (positive = forward, negative = regen/reverse). */
void vesc_motor_cmd_set_current(float amps);

/** @brief Set regenerative braking current in Amps (always positive). */
void vesc_motor_cmd_set_current_brake(float amps);

/** @brief Set open-loop duty cycle (-1.0 to 1.0). */
void vesc_motor_cmd_set_duty(float duty);

/** @brief Set target electrical speed (ERPM = mechanical RPM * pole_pairs). */
void vesc_motor_cmd_set_rpm(float erpm);

/** @brief Configure VESC hard current limits over CAN. */
void vesc_motor_cmd_conf_current_limits(float min_a, float max_a);

#endif // VESC_MOTOR_CMD_H