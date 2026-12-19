#include "can_router.h"
#include "esp_log.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

static const char *TAG = "CAN_ROUTER";

CanRouter::CanRouter(CanDriver &can) : _can(can) {}

void CanRouter::registerVescCallback(CanFrameCallback cb) {
  _vesc_cb = cb;
}

void CanRouter::registerBmsCallback(CanFrameCallback cb) {
  _bms_cb = cb;
}

esp_err_t CanRouter::transmit(const twai_message_t &message) {
  return _can.transmit(message);
}

void CanRouter::start() {
  ESP_LOGI(TAG, "Starting CAN Router task...");
  xTaskCreate(taskEntry, "can_router", 4096, this, 5, nullptr);
  xTaskCreate(statusTaskEntry, "can_status", 3072, this, 3, nullptr);
}

void CanRouter::taskEntry(void *arg) {
  auto *self = static_cast<CanRouter *>(arg);
  self->task();
  vTaskDelete(nullptr);
}

void CanRouter::task() {
  twai_message_t message{};

  esp_err_t wdt_err = esp_task_wdt_add(NULL);
  bool wdt_registered = (wdt_err == ESP_OK);

  ESP_LOGI(TAG, "CAN Router task is now running and waiting for frames!");

  while (true) {
    // Bounded timeout allows periodic watchdog feeding when the bus is idle
    esp_err_t ret = _can.receive(message, pdMS_TO_TICKS(1000));

    if (ret == ESP_OK) {
      if (!message.extd) {
        if (_bms_cb) {
          _bms_cb(message);
        }
      } else {
        if (_vesc_cb) {
          _vesc_cb(message);
        }
      }
    }

    if (wdt_registered) {
      esp_task_wdt_reset();
    }
  }
}

void CanRouter::statusTaskEntry(void *arg) {
  auto *self = static_cast<CanRouter *>(arg);
  self->statusTask();
  vTaskDelete(nullptr);
}

void CanRouter::statusTask() {
  while (true) {
    printStatus();
    vTaskDelay(pdMS_TO_TICKS(2000));
  }
}

void CanRouter::printStatus() {
  twai_status_info_t status;
  esp_err_t ret = twai_get_status_info(&status);

  if (ret != ESP_OK) {
    ESP_LOGW(TAG, "twai_get_status_info failed: %s", esp_err_to_name(ret));
    return;
  }

  const char *stateStr = "UNKNOWN";
  switch (status.state) {
  case TWAI_STATE_STOPPED:
    stateStr = "STOPPED";
    break;
  case TWAI_STATE_RUNNING:
    stateStr = "RUNNING";
    break;
  case TWAI_STATE_BUS_OFF:
    stateStr = "BUS_OFF";
    break;
  case TWAI_STATE_RECOVERING:
    stateStr = "RECOVERING";
    break;
  }

  ESP_LOGD(TAG,
           "state=%s tx_err=%lu rx_err=%lu bus_err=%lu "
           "msgs_to_rx=%lu msgs_to_tx=%lu arb_lost=%lu",
           stateStr, (unsigned long)status.tx_error_counter,
           (unsigned long)status.rx_error_counter,
           (unsigned long)status.bus_error_count,
           (unsigned long)status.msgs_to_rx, (unsigned long)status.msgs_to_tx,
           (unsigned long)status.arb_lost_count);

  if (status.state == TWAI_STATE_BUS_OFF) {
    ESP_LOGW(TAG, "Bus-off detected, initiating recovery...");
    twai_initiate_recovery();
  } else if (status.state == TWAI_STATE_STOPPED) {
    ESP_LOGW(TAG, "TWAI stopped after recovery, restarting driver...");
    twai_start();
  }
}
