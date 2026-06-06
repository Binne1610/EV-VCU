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
    double max_current_a;
} current_pid_config_t;

typedef struct
{
    double e_prev;
    double e_integral;
} current_pid_state_t;

double current_pid_update(const current_pid_config_t *cfg,
                          current_pid_state_t *state,
                          double set_current_a,
                          double measured_current_a);

#ifdef __cplusplus
}
#endif
