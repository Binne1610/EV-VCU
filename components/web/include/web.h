#pragma once

#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

#include "hal/twai_types.h"

// Start the HTTP server and register UI + API routes. Returns ESP_OK on success.
esp_err_t web_start_server(void);

// Broadcast a CAN frame over WebSocket
void web_broadcast_can_frame(const twai_message_t *frame);

// Set/change the Admin password used by POST /api/login.
// Stored in NVS (namespace "auth", key "admin_pwd") -- persists across reboots.
// Call this once (e.g. from app_main on first boot, or from a temporary debug
// command) to replace the "admin123" fallback with a real password.
esp_err_t web_set_admin_password(const char *password);

#ifdef __cplusplus
}
#endif