#pragma once

#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief Initialize NVS and start the Wi-Fi Access Point/Station.
 * 
 * @return esp_err_t ESP_OK on success.
 */
esp_err_t wifi_start_default(void);

#ifdef __cplusplus
}
#endif
