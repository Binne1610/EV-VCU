#pragma once

#ifdef __cplusplus
extern "C" {
#endif

typedef struct
{
    double kp;
    double ki;
    double kd;
    double dt;
    double max_speed_rpm;
} speed_pid_config_t;

typedef struct
{
    double e_prev;
    double e_integral;
} speed_pid_state_t;

double speed_pid_update(const speed_pid_config_t *cfg,
                        speed_pid_state_t *state,
                        double set_speed_rpm,
                        double actual_speed_rpm);

#ifdef __cplusplus
}
#endif
