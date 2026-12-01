#pragma once

#include "BMS_VehicleCAN.h"
#include "hal/twai_types_deprecated.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

// Số lượng pack tối đa (thường BMS này hỗ trợ 4 bình, cứ để dư một chút)
#define BMS_MAX_PACKS 8

struct BmsTelemetry {
    BmsStatus status;
    BmsPack packs[BMS_MAX_PACKS];
    int64_t last_frame_time_us;
    bool connected;
};

void bms_can_init();
void bms_can_process_frame(const twai_message_t &message);

// Lấy bản sao dữ liệu (Thread-safe)
BmsTelemetry bms_telemetry_get_snapshot();
