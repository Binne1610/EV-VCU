#include "waveform.h"

#include <math.h>

static double clamp01(double value)
{
    if (value < 0.0)
    {
        return 0.0;
    }
    if (value > 1.0)
    {
        return 1.0;
    }
    return value;
}

static double clamp_range(double value, double min_value, double max_value)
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

void waveform_reset(waveform_state_t *state)
{
    if (state == NULL)
    {
        return;
    }

    state->phase = 0.0;
}

double waveform_next_normalized(waveform_state_t *state,
                                waveform_shape_t shape,
                                double period_s,
                                double dt_s)
{
    if (state == NULL || !isfinite(period_s) || !isfinite(dt_s) || period_s <= 0.0 || dt_s <= 0.0)
    {
        return 0.0;
    }

    const double two_pi = 6.28318530717958647692;
    const double phase_step = two_pi * (dt_s / period_s);

    state->phase += phase_step;
    while (state->phase >= two_pi)
    {
        state->phase -= two_pi;
    }
    while (state->phase < 0.0)
    {
        state->phase += two_pi;
    }

    double normalized = 0.0;

    switch (shape)
    {
        case WAVEFORM_SHAPE_SINE:
            normalized = 0.5 * (1.0 + sin(state->phase));
            break;

        case WAVEFORM_SHAPE_TRIANGLE:
            if (state->phase < 3.14159265358979323846)
            {
                normalized = state->phase / 3.14159265358979323846;
            }
            else
            {
                normalized = 2.0 - (state->phase / 3.14159265358979323846);
            }
            break;

        case WAVEFORM_SHAPE_SQUARE:
        default:
            normalized = (state->phase < 3.14159265358979323846) ? 1.0 : 0.0;
            break;
    }

    return clamp01(normalized);
}

double waveform_next_ranged(waveform_state_t *state,
                            waveform_shape_t shape,
                            double min_value,
                            double max_value,
                            double period_s,
                            double dt_s)
{
    if (!isfinite(min_value) || !isfinite(max_value) || max_value < min_value)
    {
        return 0.0;
    }

    const double normalized = waveform_next_normalized(state, shape, period_s, dt_s);
    const double mean_value = (max_value + min_value) / 2.0;
    const double amplitude = (max_value - min_value) / 2.0;
    return clamp_range(mean_value + amplitude * (2.0 * normalized - 1.0), min_value, max_value);
}