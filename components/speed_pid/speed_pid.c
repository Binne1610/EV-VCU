#include "speed_pid.h"

#include <math.h>

static double clamp(double value, double min_value, double max_value)
{
    if (value < min_value)
    {
        return min_value;
    }
    if (value > max_value)
    {
        return max_value;
    }
    return value;
}

double speed_pid_update(const speed_pid_config_t *cfg,
                        speed_pid_state_t *state,
                        double set_speed_rpm,
                        double actual_speed_rpm)
{
    if (cfg == NULL || state == NULL || cfg->max_speed_rpm <= 0.0)
    {
        return 0.0;
    }

    if (set_speed_rpm <= 0.0)
    {
        state->e_prev = 0.0;
        state->e_integral = 0.0;
        return 0.0;
    }

    double set_norm = set_speed_rpm / cfg->max_speed_rpm;
    double actual_norm = actual_speed_rpm / cfg->max_speed_rpm;
    double e = set_norm - actual_norm;

    state->e_integral += e * cfg->dt;
    if (cfg->ki > 0.0)
    {
        double integral_limit = 1.0 / cfg->ki;
        state->e_integral = clamp(state->e_integral, -integral_limit, integral_limit);
    }

    double e_deriv = (e - state->e_prev) / cfg->dt;
    state->e_prev = e;

    double output = cfg->kp * e + cfg->ki * state->e_integral + cfg->kd * e_deriv;
    return clamp(output, 0.0, 1.0);
}
