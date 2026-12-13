#include "wifi.h"
#include "dns_server.h"

#include <cstring>
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_wifi.h"
#include "nvs_flash.h"
#include "lwip/inet.h"

static const char *TAG = "WIFI";

/* --- AP configuration ------------------------------------------------------ */
static constexpr int         WIFI_AP_CHANNEL        = 6;
static constexpr int         WIFI_AP_MAX_CONNECTIONS = 4;
static constexpr const char *WIFI_AP_SSID            = "Motor Monitor";
static constexpr const char *WIFI_AP_PASSWORD        = "12345678";

/* --- STA configuration (leave empty if not used) -------------------------- */
static constexpr const char *WIFI_STA_SSID           = "";
static constexpr const char *WIFI_STA_PASSWORD       = "";

/* --- STA retry ------------------------------------------------------------ */
static constexpr int WIFI_STA_MAX_RETRY = 5;
static int           s_sta_retry_count  = 0;

/* --------------------------------------------------------------------------- */

static void wifi_event_handler(void *arg, esp_event_base_t event_base,
                               int32_t event_id, void *event_data)
{
    if (event_base == WIFI_EVENT) {
        switch (event_id) {
        case WIFI_EVENT_AP_STACONNECTED: {
            wifi_event_ap_staconnected_t *e =
                (wifi_event_ap_staconnected_t *)event_data;
            ESP_LOGI(TAG, "Client connected -- AID=%d  MAC=%02X:%02X:%02X:%02X:%02X:%02X",
                     e->aid,
                     e->mac[0], e->mac[1], e->mac[2],
                     e->mac[3], e->mac[4], e->mac[5]);
            break;
        }
        case WIFI_EVENT_AP_STADISCONNECTED: {
            wifi_event_ap_stadisconnected_t *e =
                (wifi_event_ap_stadisconnected_t *)event_data;
            ESP_LOGI(TAG, "Client disconnected -- AID=%d  MAC=%02X:%02X:%02X:%02X:%02X:%02X  reason=%d",
                     e->aid,
                     e->mac[0], e->mac[1], e->mac[2],
                     e->mac[3], e->mac[4], e->mac[5],
                     e->reason);
            break;
        }
        case WIFI_EVENT_AP_START:
            ESP_LOGI(TAG, "AP started -- SSID=\"%s\"  IP=192.168.4.1", WIFI_AP_SSID);
            break;

        case WIFI_EVENT_STA_START:
            if (std::strlen(WIFI_STA_SSID) > 0) {
                s_sta_retry_count = 0;
                ESP_LOGI(TAG, "STA started -- connecting to \"%s\"", WIFI_STA_SSID);
                esp_wifi_connect();
            }
            break;

        case WIFI_EVENT_STA_DISCONNECTED:
            if (std::strlen(WIFI_STA_SSID) > 0) {
                if (s_sta_retry_count < WIFI_STA_MAX_RETRY) {
                    s_sta_retry_count++;
                    ESP_LOGW(TAG, "STA disconnected -- retry %d/%d",
                             s_sta_retry_count, WIFI_STA_MAX_RETRY);
                    esp_wifi_connect();
                } else {
                    ESP_LOGE(TAG, "STA failed after %d retries -- AP still alive",
                             WIFI_STA_MAX_RETRY);
                }
            }
            break;

        default:
            break;
        }
    } else if (event_base == IP_EVENT && event_id == IP_EVENT_STA_GOT_IP) {
        ip_event_got_ip_t *e = (ip_event_got_ip_t *)event_data;
        ESP_LOGI(TAG, "STA got IP: " IPSTR, IP2STR(&e->ip_info.ip));
        s_sta_retry_count = 0;
    }
}

/* --------------------------------------------------------------------------- */

static esp_err_t start_wifi_ap(void)
{
    /* 1. Init TCP/IP stack -- skip if already done */
    esp_err_t err = esp_netif_init();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
        ESP_LOGE(TAG, "esp_netif_init failed: %s", esp_err_to_name(err));
        return err;
    }

    /* 2. Create default event loop -- skip if already exists */
    err = esp_event_loop_create_default();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
        ESP_LOGE(TAG, "esp_event_loop_create_default failed: %s", esp_err_to_name(err));
        return err;
    }

    /* 3. Create AP netif (mandatory) */
    esp_netif_t *ap_netif = esp_netif_create_default_wifi_ap();
    if (ap_netif == NULL) {
        ESP_LOGE(TAG, "esp_netif_create_default_wifi_ap returned NULL");
        return ESP_FAIL;
    }

    /* 4. Only create STA netif when an SSID is actually configured.
          If left empty but STA netif is still created, the DHCP client
          runs alongside the AP DHCP server and causes IP address conflicts. */
    bool use_sta = (std::strlen(WIFI_STA_SSID) > 0);
    if (use_sta) {
        esp_netif_t *sta_netif = esp_netif_create_default_wifi_sta();
        if (sta_netif == NULL) {
            ESP_LOGW(TAG, "esp_netif_create_default_wifi_sta returned NULL");
        }
    }

    /* 5. Init WiFi driver */
    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));

    /* 6. Register event handlers */
    ESP_ERROR_CHECK(esp_event_handler_instance_register(
        WIFI_EVENT, ESP_EVENT_ANY_ID, &wifi_event_handler, NULL, NULL));
    ESP_ERROR_CHECK(esp_event_handler_instance_register(
        IP_EVENT, IP_EVENT_STA_GOT_IP, &wifi_event_handler, NULL, NULL));

    /* 7. Configure AP */
    wifi_config_t ap_config = {};
    std::strncpy((char *)ap_config.ap.ssid, WIFI_AP_SSID, sizeof(ap_config.ap.ssid) - 1);
    std::strncpy((char *)ap_config.ap.password, WIFI_AP_PASSWORD, sizeof(ap_config.ap.password) - 1);
    ap_config.ap.ssid_len        = (uint8_t)std::strlen(WIFI_AP_SSID);
    ap_config.ap.channel         = WIFI_AP_CHANNEL;
    ap_config.ap.max_connection  = WIFI_AP_MAX_CONNECTIONS;
    ap_config.ap.authmode        = (std::strlen(WIFI_AP_PASSWORD) == 0)
                                       ? WIFI_AUTH_OPEN
                                       : WIFI_AUTH_WPA2_PSK; /* WPA2 only -- more secure */
    ap_config.ap.beacon_interval = 100; /* ms, default 100 */

    /* 8. Set WiFi mode:
          AP-only when no STA SSID is configured (avoids DHCP client conflict).
          APSTA when both AP and STA are needed. */
    if (use_sta) {
        wifi_config_t sta_config = {};
        std::strncpy((char *)sta_config.sta.ssid, WIFI_STA_SSID, sizeof(sta_config.sta.ssid) - 1);
        std::strncpy((char *)sta_config.sta.password, WIFI_STA_PASSWORD, sizeof(sta_config.sta.password) - 1);

        ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_APSTA));
        ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_AP,  &ap_config));
        ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &sta_config));
    } else {
        /* AP-only -- completely avoids DHCP client interference */
        ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_AP));
        ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_AP, &ap_config));
    }

    /* 9. Start WiFi */
    ESP_ERROR_CHECK(esp_wifi_start());

    /* Disable WiFi power saving to guarantee rock-solid AP connection without packet drops */
    esp_wifi_set_ps(WIFI_PS_NONE);

    dns_server_start();

    ESP_LOGI(TAG, "-----------------------------------------");
    ESP_LOGI(TAG, "  WiFi AP ready");
    ESP_LOGI(TAG, "  SSID    : %s", WIFI_AP_SSID);
    ESP_LOGI(TAG, "  Password: %s", WIFI_AP_PASSWORD);
    ESP_LOGI(TAG, "  URL     : http://bldc.vn/ (or http://192.168.4.1/)");
    ESP_LOGI(TAG, "  Channel : %d", WIFI_AP_CHANNEL);
    ESP_LOGI(TAG, "-----------------------------------------");

    return ESP_OK;
}

/* --------------------------------------------------------------------------- */

esp_err_t wifi_start_default(void)
{
    /* NVS must be initialized before esp_wifi_init */
    esp_err_t nvs_err = nvs_flash_init();
    if (nvs_err == ESP_ERR_NVS_NO_FREE_PAGES || nvs_err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_LOGW(TAG, "NVS dirty -- erasing and re-initializing");
        ESP_ERROR_CHECK(nvs_flash_erase());
        ESP_ERROR_CHECK(nvs_flash_init());
    } else if (nvs_err != ESP_OK) {
        ESP_LOGE(TAG, "nvs_flash_init failed: %s", esp_err_to_name(nvs_err));
        return nvs_err;
    }

    return start_wifi_ap();
}
