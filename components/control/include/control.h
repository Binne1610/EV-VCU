#pragma once

#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

esp_err_t control_start_default(void);
void control_set_speed_rpm(float rpm);
void control_set_speed_pid(double kp, double ki, double kd);
void control_set_current_pid(double kp, double ki, double kd);

#ifdef __cplusplus
}
#endif
