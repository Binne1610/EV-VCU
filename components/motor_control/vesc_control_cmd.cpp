#include "esp_log.h"
#include "esp_timer.h"
#include "vesc_control_cmd.h"

static const char *TAG = "VESC_CMD";

static CanRouter *s_router = nullptr;
static uint8_t s_target_id = 0;

/* VESC CAN Simple Command packet IDs */
enum {
  CMD_SET_DUTY = 0,
  CMD_SET_CURRENT = 1,
  CMD_SET_CURRENT_BRAKE = 2,
  CMD_SET_RPM = 3,
  CMD_CONF_CURRENT_LIMITS = 21,
};

static void send_scaled_i32(uint8_t packet_id, float value, float scaling) {
  if (s_router == nullptr) {
    ESP_LOGW(TAG, "CanRouter not initialized, dropping command");
    return;
  }

  int32_t scaled = (int32_t)(value * scaling);

  twai_message_t msg{};
  msg.extd = 1;
  msg.identifier = ((uint32_t)packet_id << 8) | s_target_id;
  msg.data_length_code = 4;
  // VESC CAN protocol uses big-endian byte order
  msg.data[0] = (scaled >> 24) & 0xFF;
  msg.data[1] = (scaled >> 16) & 0xFF;
  msg.data[2] = (scaled >> 8) & 0xFF;
  msg.data[3] = scaled & 0xFF;

  esp_err_t err = s_router->transmit(msg);
  if (err != ESP_OK) {
    static int64_t last_log = 0;
    int64_t now = esp_timer_get_time();
    if (now - last_log > 3000000) {
      last_log = now;
      ESP_LOGW(TAG, "Gui lenh packet_id=%u that bai: %s", packet_id, esp_err_to_name(err));
    }
  }
}

void vesc_motor_cmd_init(CanRouter *router, uint8_t target_vesc_id) {
  s_router = router;
  s_target_id = target_vesc_id;
}

void vesc_motor_cmd_set_current(float amps) {
  send_scaled_i32(CMD_SET_CURRENT, amps, 1000.0f);
}

void vesc_motor_cmd_set_current_brake(float amps) {
  send_scaled_i32(CMD_SET_CURRENT_BRAKE, amps, 1000.0f);
}

void vesc_motor_cmd_set_duty(float duty) {
  send_scaled_i32(CMD_SET_DUTY, duty, 100000.0f);
}

void vesc_motor_cmd_set_rpm(float erpm) {
  send_scaled_i32(CMD_SET_RPM, erpm, 1.0f);
}

void vesc_motor_cmd_conf_current_limits(float min_a, float max_a) {
  if (s_router == nullptr) {
    ESP_LOGW(TAG, "CanRouter not initialized, dropping command");
    return;
  }

  int32_t scaled_min = (int32_t)(min_a * 1000.0f);
  int32_t scaled_max = (int32_t)(max_a * 1000.0f);

  twai_message_t msg{};
  msg.extd = 1;
  msg.identifier = ((uint32_t)CMD_CONF_CURRENT_LIMITS << 8) | s_target_id;
  msg.data_length_code = 8;

  msg.data[0] = (scaled_min >> 24) & 0xFF;
  msg.data[1] = (scaled_min >> 16) & 0xFF;
  msg.data[2] = (scaled_min >> 8) & 0xFF;
  msg.data[3] = scaled_min & 0xFF;

  msg.data[4] = (scaled_max >> 24) & 0xFF;
  msg.data[5] = (scaled_max >> 16) & 0xFF;
  msg.data[6] = (scaled_max >> 8) & 0xFF;
  msg.data[7] = scaled_max & 0xFF;

  s_router->transmit(msg);
}