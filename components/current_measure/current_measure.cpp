#include "current_measure.hpp"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/portmacro.h"
#include "esp_adc_cal.h"
#include "config.h"

#include <cmath>

static ACS712 current_sensor(ACS712_ADC_CHANNEL);
static portMUX_TYPE current_lock = portMUX_INITIALIZER_UNLOCKED;
static volatile float latest_current = 0.0f;
static volatile bool latest_current_initialized = false;
static constexpr float CURRENT_FILTER_ALPHA = 0.2f;

static void acs712_task(void *pv)
{
    const TickType_t delay_ticks = (pdMS_TO_TICKS(1) > 0) ? pdMS_TO_TICKS(1) : 1;

    while (true)
    {
        float current_raw = current_sensor.getCurrentRaw();
        float current_filtered = current_raw;

        portENTER_CRITICAL(&current_lock);
        if (!latest_current_initialized || !std::isfinite(latest_current))
        {
            current_filtered = current_raw;
            latest_current_initialized = true;
        }
        else
        {
            current_filtered = latest_current + CURRENT_FILTER_ALPHA * (current_raw - latest_current);
        }

        latest_current = current_filtered;
        portEXIT_CRITICAL(&current_lock);

        vTaskDelay(delay_ticks);
    }
}

ACS712::ACS712(adc1_channel_t ch)
{
    channel = ch;
    slope = ACS712_SLOPE;
    intercept = ACS712_INTERCEPT;
    calibration_ready = false;
}

void ACS712::init()
{
    adc1_config_width(ADC_WIDTH_BIT_12);
    adc1_config_channel_atten(channel, ADC_ATTEN_DB_11);

    esp_adc_cal_value_t cal_type = esp_adc_cal_characterize(
        ADC_UNIT_1, ADC_ATTEN_DB_11, ADC_WIDTH_BIT_12, 0, &calibration_chars);

    calibration_ready = (cal_type != ESP_ADC_CAL_VAL_NOT_SUPPORTED);
}

float ACS712::preprocessAdc()
{
    uint32_t sum = 0;

    for (int i = 0; i < ACS712_WINDOW_SAMPLES; i++)
    {
        sum += static_cast<uint32_t>(adc1_get_raw(channel));
        // vTaskDelay(pdMS_TO_TICKS(1));
    }

    uint32_t adc12_for_cal = sum / ACS712_WINDOW_SAMPLES;

    if (!calibration_ready)
    {
        return static_cast<float>(adc12_for_cal);
    }

    uint32_t voltage_mv = esp_adc_cal_raw_to_voltage(adc12_for_cal, &calibration_chars);

    float adc_equiv = static_cast<float>(voltage_mv) / (ACS712_VREF_MV / ACS712_ADC_MAX);

    return adc_equiv;
}

void ACS712::calibrate(int samples)
{
    float sum = 0.0f;

    for (int i = 0; i < samples; i++)
    {
        sum += preprocessAdc();
        vTaskDelay(pdMS_TO_TICKS(1));
    }

    float adc_zero = sum / static_cast<float>(samples);
    float new_intercept = -(slope * adc_zero);

    intercept = new_intercept;
}

float ACS712::getCurrentRaw()
{
    float raw = preprocessAdc();
    float current = slope * raw + intercept;

    return current; 
}

void acs712_init(void)
{
    current_sensor.init();
}

void acs712_calibrate(int samples)
{
    current_sensor.calibrate(samples);
}

float acs712_get_latest_current(void)
{
    portENTER_CRITICAL(&current_lock);
    float current = latest_current;
    portEXIT_CRITICAL(&current_lock);

    return current;
}

void acs712_start_task(void)
{
    current_sensor.init();
    current_sensor.calibrate();

    portENTER_CRITICAL(&current_lock);
    latest_current = 0.0f;
    latest_current_initialized = false;
    portEXIT_CRITICAL(&current_lock);

    xTaskCreate(acs712_task, "acs712_task", ACS712_TASK_STACK, nullptr, ACS712_TASK_PRIORITY, nullptr);
}

