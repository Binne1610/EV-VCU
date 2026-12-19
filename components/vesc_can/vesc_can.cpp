#include "vesc_can.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "vesc_parser.h"
#include "web.h"

#define TARGET_VESC_ID 5
#define ESP32_CAN_ID 10

static const char *TAG = "VESC_CAN";

static CanRouter *s_can_router = nullptr;
static esp_timer_handle_t s_poll_timer = nullptr;

VescTelemetry g_vesc_telemetry = {};
SemaphoreHandle_t g_vesc_telemetry_mutex = nullptr;

VescTelemetry vesc_telemetry_get_snapshot() {
  VescTelemetry copy{};
  if (g_vesc_telemetry_mutex != nullptr &&
      xSemaphoreTake(g_vesc_telemetry_mutex, pdMS_TO_TICKS(50)) == pdTRUE) {
    copy = g_vesc_telemetry;
    xSemaphoreGive(g_vesc_telemetry_mutex);
  }
  return copy;
}

static void vesc_poll_timer_cb(void *arg) {
  if (s_can_router == nullptr)
    return;

  twai_message_t tx_msg{};
  tx_msg.extd = 1;
  tx_msg.rtr = 0;
  tx_msg.ss = 0;

  // CAN_PACKET_PROCESS_SHORT_BUFFER (cmd=8): [sender_id, send_reply=1, COMM_GET_VALUES=4]
  tx_msg.identifier = (8 << 8) | TARGET_VESC_ID;
  tx_msg.data_length_code = 3;
  tx_msg.data[0] = ESP32_CAN_ID;
  tx_msg.data[1] = 0x01;
  tx_msg.data[2] = 0x04;

  int64_t now = esp_timer_get_time();

  /* Mark disconnected if no CAN frame received from VESC for over 1.5 seconds
   */
  if (g_vesc_telemetry_mutex != nullptr &&
      xSemaphoreTake(g_vesc_telemetry_mutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    if (now - g_vesc_telemetry.last_frame_time_us > 1500000) {
      g_vesc_telemetry.connected = false;
    }
    xSemaphoreGive(g_vesc_telemetry_mutex);
  }

  esp_err_t err = s_can_router->transmit(tx_msg);
  static int64_t last_tx_log = 0;
  if (now - last_tx_log > 3000000) {
    last_tx_log = now;
    if (err == ESP_OK) {
      ESP_LOGD(TAG, "Sent COMM_GET_VALUES poll request to VESC ID %d",
               TARGET_VESC_ID);
    } else {
      ESP_LOGW(TAG, "VESC poll transmit failed: %s", esp_err_to_name(err));
    }
  }
}

void vesc_can_init(CanRouter *router) {
  s_can_router = router;
  if (g_vesc_telemetry_mutex == nullptr) {
    g_vesc_telemetry_mutex = xSemaphoreCreateMutex();
  }

  // Initialize timestamp to now to prevent false-disconnect during the first 1.5s after boot
  g_vesc_telemetry.last_frame_time_us = esp_timer_get_time();

  if (s_poll_timer == nullptr) {
    esp_timer_create_args_t timer_args = {};
    timer_args.callback = &vesc_poll_timer_cb;
    timer_args.name = "vesc_poll";
    ESP_ERROR_CHECK(esp_timer_create(&timer_args, &s_poll_timer));
    ESP_ERROR_CHECK(esp_timer_start_periodic(
        s_poll_timer, 200000)); // 5 Hz poll to catch transient faults
  }
}

void vesc_can_set_polling(bool enable) {
  if (s_poll_timer == nullptr)
    return;
  if (enable) {
    esp_timer_start_periodic(s_poll_timer, 200000);
    ESP_LOGI(TAG, "CAN Polling Resumed");
  } else {
    esp_timer_stop(s_poll_timer);
    ESP_LOGI(TAG, "CAN Polling Paused");
  }
}

void vesc_can_process_frame(const twai_message_t &message) {
  if (!message.extd) {
    return;
  }

  uint8_t controllerId = message.identifier & 0xFF;
  if (controllerId != TARGET_VESC_ID && controllerId != ESP32_CAN_ID) {
    return;
  }

  if (g_vesc_telemetry_mutex == nullptr ||
      xSemaphoreTake(g_vesc_telemetry_mutex, pdMS_TO_TICKS(50)) != pdTRUE) {
    return;
  }

  g_vesc_telemetry.connected = true;
  g_vesc_telemetry.frame_counter++;
  g_vesc_telemetry.last_frame_time_us = esp_timer_get_time();

  VescParser::parseMessage(message, g_vesc_telemetry);

  static int64_t last_log_time = 0;
  int64_t now = esp_timer_get_time();
  if (now - last_log_time > 1000000) {
    last_log_time = now;
    ESP_LOGD(TAG,
             "[VESC %d] RPM:%5.0f | I_mot:%4.1fA | Duty:%4.1f%% | V_in:%4.1fV "
             "| I_in:%4.1fA | T_mot:%4.1fC | T_fet:%4.1fC | Ah:%.2f | Wh:%.2f "
             "| Pos:%.1f | Fault:%d",
             controllerId, g_vesc_telemetry.rpm, g_vesc_telemetry.motor_current,
             g_vesc_telemetry.duty * 100.0f, g_vesc_telemetry.input_voltage,
             g_vesc_telemetry.input_current, g_vesc_telemetry.temp_motor,
             g_vesc_telemetry.temp_fet, g_vesc_telemetry.amp_hours,
             g_vesc_telemetry.watt_hours, g_vesc_telemetry.pid_pos,
             g_vesc_telemetry.fault_code);
  }

  xSemaphoreGive(g_vesc_telemetry_mutex);

  web_broadcast_can_frame(&message);
}
