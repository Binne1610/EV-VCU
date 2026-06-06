#include "waveform_config.h"

static const waveform_config_t kWaveformConfig = {
    .current_pid_enable = false,
    .speed_pid_enable = false,
    .gpio23_waveform_output_enable = true,
    .specific_mode = true,
    .shape = WAVEFORM_SHAPE_SQUARE,
    .period_s = 10.0,
    .current_min_a = 0.0,
    .current_max_a = 3.0,
    .speed_min_rpm = 100.0,
    .speed_max_rpm = 780.0,
    .gpio23_min_duty = 310,
    .gpio23_max_duty = 1023,
    .current_kp = 0.0,
    .current_ki = 0.0,
    .current_kd = 0.0,
    .speed_kp = 0.0,
    .speed_ki = 0.0,
    .speed_kd = 0.0,
};

const waveform_config_t *waveform_config_get(void)
{
    return &kWaveformConfig;
}