#pragma once

#include "driver/twai.h"
#include "esp_err.h"

class CanDriver {
public:
  CanDriver(gpio_num_t txPin, gpio_num_t rxPin, twai_timing_config_t timing);

  esp_err_t begin();
  esp_err_t receive(twai_message_t &message, TickType_t timeout);
  esp_err_t transmit(const twai_message_t &message);

private:
  gpio_num_t _txPin;
  gpio_num_t _rxPin;
  twai_timing_config_t _timing;
  bool _started;
};