#include "bms_can.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "web.h"

static const char *TAG = "BMS_CAN";

static BmsTelemetry g_bms_telemetry = {};
static SemaphoreHandle_t g_bms_telemetry_mutex = nullptr;

void bms_can_init() {
  if (g_bms_telemetry_mutex == nullptr) {
    g_bms_telemetry_mutex = xSemaphoreCreateMutex();
  }
}

void bms_can_process_frame(const twai_message_t &message) {
  // BMS uses Standard 11-bit CAN IDs
  if (message.extd) {
    return;
  }

  if (g_bms_telemetry_mutex != nullptr) {
    xSemaphoreTake(g_bms_telemetry_mutex, portMAX_DELAY);

    BmsStatus st;
    if (BmsVcan_DecodeStatus(message.identifier, message.data, message.data_length_code, &st)) {
        g_bms_telemetry.status = st;
        g_bms_telemetry.connected = true;
        g_bms_telemetry.last_frame_time_us = esp_timer_get_time();
    }

    BmsPack pk;
    if (BmsVcan_DecodePack(message.identifier, message.data, message.data_length_code, &pk)) {
        if (pk.index < BMS_MAX_PACKS) {
            g_bms_telemetry.packs[pk.index] = pk;
        }
        g_bms_telemetry.connected = true;
        g_bms_telemetry.last_frame_time_us = esp_timer_get_time();
    }

    xSemaphoreGive(g_bms_telemetry_mutex);
  }

  web_broadcast_can_frame(&message);
}

BmsTelemetry bms_telemetry_get_snapshot() {
  BmsTelemetry snapshot = {};
  if (g_bms_telemetry_mutex != nullptr) {
    xSemaphoreTake(g_bms_telemetry_mutex, portMAX_DELAY);

    // Mark disconnected if no BMS frame received for > 2s
    int64_t now = esp_timer_get_time();
    if (now - g_bms_telemetry.last_frame_time_us > 2000000) {
        g_bms_telemetry.connected = false;
    }

    snapshot = g_bms_telemetry;
    xSemaphoreGive(g_bms_telemetry_mutex);
  }
  return snapshot;
}
