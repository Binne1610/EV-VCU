#include "motor_app.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "throttle_control.h"
#include "vesc_can.h"
#include "vesc_control_cmd.h"

static const char *TAG = "MOTOR_APP";

static volatile bool s_app_suspended = false;

void motor_app_set_suspended(bool suspend) {
  s_app_suspended = suspend;
  vesc_can_set_polling(!suspend);
  ESP_LOGI(TAG, "Motor App Suspended: %s (Nhuong duong cho VESC Tool)",
           suspend ? "TRUE" : "FALSE");
}

static void throttle_task(void *arg) {
  (void)arg;
  int64_t last_fault_us = 0;

  for (;;) {
    if (s_app_suspended) {
      vTaskDelay(pdMS_TO_TICKS(100));
      continue;
    }

    VescTelemetry t = vesc_telemetry_get_snapshot();
    motor_soft_limits_t lim{};
    throttle_control_get_soft_limits(&lim);
    int64_t hold_us = (int64_t)((lim.fault_stop_time_ms > 0) ? lim.fault_stop_time_ms : 500) * 1000LL;
    int64_t now_us = esp_timer_get_time();

    bool should_lock = false;
    const char *reason = nullptr;

    if (t.fault_code != 0) {
      last_fault_us = now_us;
      should_lock = true;
      reason = "VESC fault active";
    } else if (last_fault_us != 0 && (now_us - last_fault_us) < hold_us) {
      should_lock = true;
      reason = "VESC fault holdoff";
    } else if (!t.connected) {
      should_lock = true;
      reason = "CAN link disconnected";
    }

    throttle_control_set_lockout(should_lock, reason);

    /* Only send CAN throttle control frames when VESC is actually connected
     * over CAN. Prevents CAN bus timeout spam from starving Web Server CPU
     * tasks when VESC is off. */
    if (t.connected && !s_app_suspended) {
      throttle_control_update();
      vTaskDelay(pdMS_TO_TICKS(20)); // 50 Hz control loop
    } else {
      vTaskDelay(pdMS_TO_TICKS(100)); // 10 Hz idle polling when VESC offline
    }
  }
}

void motor_app_start(CanRouter *router, uint8_t vesc_id) {
  if (router == nullptr) {
    ESP_LOGE(TAG, "CanRouter is null!");
    return;
  }

  vesc_motor_cmd_init(router, vesc_id);

  throttle_control_config_t cfg = {};
  cfg.throttle_adc_channel = ADC_CHANNEL_6; // GPIO34
  cfg.brake_switch_pin = GPIO_NUM_18;
  cfg.forward_switch_pin = GPIO_NUM_19;
  cfg.reverse_switch_pin = GPIO_NUM_23;

  cfg.throttle_mv_min = 800;
  cfg.throttle_mv_max = 4200;
  cfg.deadzone_frac = 0.03f;

  cfg.max_current_forward_a = 40.0f;
  cfg.max_current_reverse_a = 15.0f;
  cfg.brake_current_a = 20.0f;
  cfg.max_current_slew_a_per_s = 60.0f;
  cfg.fault_stop_time_ms = 500;

  throttle_control_init(&cfg);

  xTaskCreate(throttle_task, "throttle_ctrl", 4096, NULL, 5, NULL);

  ESP_LOGI(TAG, "Motor App & Throttle Task started");
}
