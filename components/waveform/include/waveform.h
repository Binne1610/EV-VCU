#pragma once

#ifdef __cplusplus
extern "C" {
#endif

typedef enum
{
    WAVEFORM_SHAPE_SINE = 0,
    WAVEFORM_SHAPE_SQUARE = 1,
    WAVEFORM_SHAPE_TRIANGLE = 2,
} waveform_shape_t;

typedef struct
{
    double phase;
} waveform_state_t;

void waveform_reset(waveform_state_t *state);
double waveform_next_normalized(waveform_state_t *state,
                                waveform_shape_t shape,
                                double period_s,
                                double dt_s);
double waveform_next_ranged(waveform_state_t *state,
                            waveform_shape_t shape,
                            double min_value,
                            double max_value,
                            double period_s,
                            double dt_s);

#ifdef __cplusplus
}
#endif