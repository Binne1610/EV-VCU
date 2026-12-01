#pragma once

#include "vesc_types.h"
#include "hal/twai_types_deprecated.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "can_router.h"

extern VescTelemetry g_vesc_telemetry;
extern SemaphoreHandle_t g_vesc_telemetry_mutex;

VescTelemetry vesc_telemetry_get_snapshot();

// Callback to be registered with CanRouter
void vesc_can_process_frame(const twai_message_t &message);

void vesc_can_init(CanRouter *router);
void vesc_can_set_polling(bool enable);

