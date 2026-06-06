#include "current_pid.h"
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

double current_pid_update(const current_pid_config_t *cfg,
                          current_pid_state_t *state,
                          double set_current_a,
                          double measured_current_a)
{
    if (cfg == NULL || state == NULL || cfg->max_current_a <= 0.0)
    {
        return 0.0;
    }

    // Reset PID khi setpoint = 0
    if (set_current_a <= 0.0)
    {
        state->e_prev = 0.0;
        state->e_integral = 0.0;
        return 0.0;
    }

    /*--------------------------------------------------
     * Normalize dòng về 0..1
     *--------------------------------------------------*/
    double set_norm =
        set_current_a / cfg->max_current_a;

    double actual_norm =
        measured_current_a / cfg->max_current_a;

    double e = set_norm - actual_norm;

    /*--------------------------------------------------
     * Integral
     *--------------------------------------------------*/
    double new_integral =
        state->e_integral + e * cfg->dt;

    if (cfg->ki > 0.0)
    {
        double integral_limit =
            1.0 / cfg->ki;

        new_integral =
            clamp(new_integral,
                  -integral_limit,
                  integral_limit);
    }

    /*--------------------------------------------------
     * Derivative
     *--------------------------------------------------*/
    double e_deriv = 0.0;

    if (cfg->kd > 0.0)
    {
        e_deriv =
            (e - state->e_prev) /
            cfg->dt;
    }

    /*--------------------------------------------------
     * PID
     *--------------------------------------------------*/
    double output =
          cfg->kp * e
        + cfg->ki * new_integral
        + cfg->kd * e_deriv;

    /*--------------------------------------------------
     * Anti-windup
     * Chỉ cập nhật integral khi chưa bão hòa
     *--------------------------------------------------*/
    if (output > 1.0)
    {
        output = 1.0;
    }
    else if (output < 0.0)
    {
        output = 0.0;
    }
    else
    {
        state->e_integral = new_integral;
    }

    state->e_prev = e;

    return output;
}