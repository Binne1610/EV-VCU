#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "waveform.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct
{
    bool current_pid_enable;
    bool speed_pid_enable;
    bool gpio23_waveform_output_enable;
    bool specific_mode;
    waveform_shape_t shape;
    double period_s;
    double current_min_a;
    double current_max_a;
    double speed_min_rpm;
    double speed_max_rpm;
    uint32_t gpio23_min_duty;
    uint32_t gpio23_max_duty;
    double current_kp;
    double current_ki;
    double current_kd;
    double speed_kp;
    double speed_ki;
    double speed_kd;
} waveform_config_t;

const waveform_config_t *waveform_config_get(void);

#ifdef __cplusplus
}
#endif