#include "speed_measure.h"
#include "config.h"

#include "esp_timer.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/portmacro.h"
#include <math.h>

static const char *TAG = "SPEED_MEASURE";

static portMUX_TYPE hall_lock = portMUX_INITIALIZER_UNLOCKED;
static volatile int32_t N_counter = 0;
static volatile int64_t time_first_ticks = 0;
static volatile int64_t time_last_ticks = 0;
static volatile bool first_edge_detected = false;

static void IRAM_ATTR hall_isr_handler(void *arg)
{
    int64_t current_time_ticks = esp_timer_get_time();

    portENTER_CRITICAL_ISR(&hall_lock);
    if (!first_edge_detected)
    {
        time_first_ticks = current_time_ticks;
        first_edge_detected = true;
    }
    time_last_ticks = current_time_ticks;
    N_counter++;
    portEXIT_CRITICAL_ISR(&hall_lock);
}

esp_err_t hall_init(const hall_config_t *cfg)
{
    if (cfg == NULL)
    {
        return ESP_ERR_INVALID_ARG;
    }


    gpio_config_t io_conf = {
        .pin_bit_mask = (1ULL << cfg->pin),
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_ENABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_ANYEDGE,
    };

    esp_err_t err = gpio_config(&io_conf);
    if (err != ESP_OK)
    {
        ESP_LOGE(TAG, "GPIO config failed: %s", esp_err_to_name(err));
        return err;
    }

    err = gpio_install_isr_service(0);
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE)
    {
        ESP_LOGE(TAG, "ISR service install failed: %s", esp_err_to_name(err));
        return err;
    }

    err = gpio_isr_handler_add(cfg->pin, hall_isr_handler, NULL);
    if (err != ESP_OK)
    {
        ESP_LOGE(TAG, "ISR handler add failed: %s", esp_err_to_name(err));
        return err;
    }

    ESP_LOGI(TAG, "Hall init on GPIO %d, pulses/rev=%d", cfg->pin, NE_PULSES);
    return ESP_OK;
}

float hall_calculate_speed(void)
{
    int16_t N = 0;
    int64_t first = 0;
    int64_t last = 0;

    portENTER_CRITICAL(&hall_lock);
    N = N_counter;
    first = time_first_ticks;
    last = time_last_ticks;
    N_counter = 0;
    first_edge_detected = false;
    portEXIT_CRITICAL(&hall_lock);

    if (N <= 1)
    {
        return 0.0f;
    }

    int32_t period_us = last - first;
    if (period_us <= 0)
    {
        return 0.0f;
    }

    float rpm = (float)fabs((double)(N - 1)) * 60.0f * 1000000.0f /
                ((float)period_us * (float)NE_PULSES);

    if (rpm < MIN_RPM)
    {
        return 0.0f;
    }

    return rpm;
}
