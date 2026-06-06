#include "pwm_out.h"
#include "config.h"
#include "esp_log.h"

static const char *TAG = "PWM_OUT";

static bool initialized = false;
static ledc_channel_t channel = LEDC_CHANNEL_0;
static ledc_timer_t timer = LEDC_TIMER_0;
static ledc_mode_t speed_mode = LEDC_HIGH_SPEED_MODE;

esp_err_t pwm_out_init(gpio_num_t gpio, uint32_t freq_hz, uint8_t duty_percent)
{
    if (duty_percent > 100)
    {
        duty_percent = 100;
    }

    ledc_timer_config_t timer_cfg = {
        .speed_mode = speed_mode,
        .duty_resolution = LEDC_TIMER_10_BIT,
        .timer_num = timer,
        .freq_hz = freq_hz,
        .clk_cfg = LEDC_AUTO_CLK,
    };

    esp_err_t err = ledc_timer_config(&timer_cfg);
    if (err != ESP_OK)
    {
        ESP_LOGE(TAG, "LEDC timer config failed: %s", esp_err_to_name(err));
        return err;
    }

    const uint32_t duty = (duty_percent * ((1 << LEDC_TIMER_10_BIT) - 1)) / 100;

    ledc_channel_config_t channel_cfg = {
        .gpio_num = gpio,
        .speed_mode = speed_mode,
        .channel = channel,
        .intr_type = LEDC_INTR_DISABLE,
        .timer_sel = timer,
        .duty = duty,
        .hpoint = 0,
    };

    err = ledc_channel_config(&channel_cfg);
    if (err != ESP_OK)
    {
        ESP_LOGE(TAG, "LEDC channel config failed: %s", esp_err_to_name(err));
        return err;
    }

    initialized = true;

    ESP_LOGI(TAG, "PWM: GPIO=%d, Freq=%lu Hz, Duty=%u%%", gpio, (unsigned long)freq_hz, duty_percent);
    return ESP_OK;
}

esp_err_t pwm_out_start_default(void)
{
    return pwm_out_init(PWM_PIN, PWM_FREQ, PWM_DEFAULT_DUTY_PERCENT);
}

esp_err_t pwm_out_set_duty_percent(uint8_t duty_percent)
{
    if (!initialized) return ESP_ERR_INVALID_STATE;

    if (duty_percent > 100) duty_percent = 100;

    uint32_t duty;
    if (duty_percent == 0) {
        duty = 0;  // Tắt hẳn motor khi = 0
    } else {
        // Map 1-100% vào PWM_MIN-PWM_MAX (300-1023)
        duty = PWM_MIN + (uint32_t)(duty_percent * (PWM_MAX - PWM_MIN) / 100);
        if (duty > PWM_MAX) duty = PWM_MAX;
    }

    esp_err_t err = ledc_set_duty(speed_mode, channel, duty);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "LEDC set duty failed: %s", esp_err_to_name(err));
        return err;
    }

    return ledc_update_duty(speed_mode, channel);
}
