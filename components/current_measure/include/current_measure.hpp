#pragma once

#include "driver/adc.h"
#include "esp_adc_cal.h"

class ACS712
{
private:
    adc1_channel_t channel;
    float slope;
    float intercept;
    bool calibration_ready;
    esp_adc_cal_characteristics_t calibration_chars;

    float preprocessAdc();

public:
    ACS712(adc1_channel_t ch);

    void init();
    void calibrate(int samples = 2000);
    float getCurrentRaw();
};

#ifdef __cplusplus
extern "C" {
#endif

void acs712_init(void);
void acs712_calibrate(int samples);
float acs712_get_latest_current(void);
void acs712_start_task(void);

#ifdef __cplusplus
}
#endif