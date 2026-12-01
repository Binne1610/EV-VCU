#include "bms_can.h"
#include "can_driver.h"
#include "can_router.h"
#include "motor_app.h"
#include "vesc_can.h"
#include "web.h"
#include "wifi.h"

#include "esp_log.h"
#include "nvs.h"
#include "nvs_flash.h"
#include "driver/gpio.h"

static CanDriver *s_can = nullptr;
static CanRouter *s_router = nullptr;

void init_can_from_nvs() {
  nvs_handle_t handle;
  esp_err_t err = nvs_open("storage", NVS_READONLY, &handle);

  int32_t tx_pin = 21;
  int32_t rx_pin = 22;

  if (err == ESP_OK) {
    nvs_get_i32(handle, "can_tx_pin", &tx_pin);
    nvs_get_i32(handle, "can_rx_pin", &rx_pin);
    nvs_close(handle);
    ESP_LOGI("MAIN", "Loaded CAN config from NVS - TX: %ld, RX: %ld", tx_pin,
             rx_pin);
  } else {
    ESP_LOGW("MAIN",
             "NVS 'storage' not found or empty, using default CAN pins (TX: "
             "%ld, RX: %ld)",
             tx_pin, rx_pin);
  }

  s_can = new CanDriver((gpio_num_t)tx_pin, (gpio_num_t)rx_pin,
                        TWAI_TIMING_CONFIG_500KBITS());
  s_router = new CanRouter(*s_can);
}




extern "C" void app_main() {
  esp_err_t wifi_err = wifi_start_default(); // Initializes NVS flash internally
  if (wifi_err != ESP_OK) {
    ESP_LOGE("MAIN", "wifi_start_default failed: %s",
             esp_err_to_name(wifi_err));
  }

  init_can_from_nvs();

  // Initialize VESC module first so its mutex and initial timestamp are ready
  // before any CAN frames or throttle_task snapshots occur.
  vesc_can_init(s_router);

  // Register frame callbacks before starting the router task to avoid missing initial frames.
  bms_can_init();
  s_router->registerBmsCallback(bms_can_process_frame);
  s_router->registerVescCallback(vesc_can_process_frame);

  esp_err_t net_err = s_can->begin();
  if (net_err != ESP_OK) {
    ESP_LOGE("MAIN", "s_can->begin() failed: %s", esp_err_to_name(net_err));
  } else {
    s_router->start();
  }

  motor_app_start(s_router, 5);

  esp_err_t ui_err = web_start_server();
  if (ui_err != ESP_OK) {
    ESP_LOGE("MAIN", "web_start_server failed: %s", esp_err_to_name(ui_err));
  }
}
