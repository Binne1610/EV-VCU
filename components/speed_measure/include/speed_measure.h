#pragma once

#include "driver/gpio.h"
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct
{
    gpio_num_t pin;
} hall_config_t;

esp_err_t hall_init(const hall_config_t *cfg);
float hall_calculate_speed(void);

#ifdef __cplusplus
}
#endif
