#include "can_driver.h"
#include "esp_log.h"
#include "hal/twai_types_deprecated.h"

CanDriver::CanDriver(gpio_num_t txPin, gpio_num_t rxPin,
                     twai_timing_config_t timing)
    : _txPin(txPin), _rxPin(rxPin), _timing(timing), _started(false) {}

esp_err_t CanDriver::begin() {
  twai_general_config_t generalConfig =
      TWAI_GENERAL_CONFIG_DEFAULT(_txPin, _rxPin, TWAI_MODE_NORMAL);

  generalConfig.tx_queue_len = 5;
  generalConfig.rx_queue_len = 20;

  twai_filter_config_t filterConfig = TWAI_FILTER_CONFIG_ACCEPT_ALL();

  esp_err_t ret = twai_driver_install(&generalConfig, &_timing, &filterConfig);

  if (ret != ESP_OK) {
    return ret;
  }

  ret = twai_start();

  if (ret != ESP_OK) {
    twai_driver_uninstall();
    return ret;
  }

  _started = true;

  return ESP_OK;
}

esp_err_t CanDriver::receive(twai_message_t &message, TickType_t timeout) {
  if (!_started) {
    return ESP_ERR_INVALID_STATE;
  }

  return twai_receive(&message, timeout);
}

esp_err_t CanDriver::transmit(const twai_message_t &message) {
  if (!_started) {
    return ESP_ERR_INVALID_STATE;
  }

  /* 0 tick timeout: non-blocking transmit to prevent CPU blocking when CAN bus is offline/disconnected */
  return twai_transmit(&message, 0);
}