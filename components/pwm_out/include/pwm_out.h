#pragma once

#include <stdint.h>
#include "driver/ledc.h"
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

esp_err_t pwm_out_init(gpio_num_t gpio, uint32_t freq_hz, uint8_t duty_percent);
esp_err_t pwm_out_start_default(void);
esp_err_t pwm_out_set_duty_percent(uint8_t duty_percent);

#ifdef __cplusplus
}
#endif
