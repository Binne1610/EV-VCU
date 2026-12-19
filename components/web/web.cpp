#include "web.h"
#include "vesc_can.h"
#include "bms_can.h"
#include "web_assets.h"

#include <cstdint>
#include <cstdio>
#include <cstring>
#include <memory>
#include <atomic>

#include "esp_err.h"
#include "esp_http_server.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "nvs.h"
#include "nvs_flash.h"
#include "throttle_control.h"
#include "motor_app.h"
#include "driver/gpio.h"


static const char *TAG = "WEB";
static httpd_handle_t s_server = NULL;
static SemaphoreHandle_t s_client_mutex = NULL;
static QueueHandle_t s_can_ws_queue = NULL;
static int s_clients[8] = {-1, -1, -1, -1, -1, -1, -1, -1};
static uint64_t s_client_last_seen[8] = {0};

/* Tracks whether the client socket at index i is an authenticated admin */
static bool s_client_is_admin[8] = {false, false, false, false,
                                    false, false, false, false};

static TaskHandle_t s_ws_task = NULL;

/******************************************************************************
 * AUTH / SESSION MANAGEMENT
 *
 * Server-enforced auth: client submits password -> server issues a random
 * session token -> token is validated during WebSocket handshake (?token=...)
 * -> control commands are authorized per authenticated socket FD.
 ******************************************************************************/

#define MAX_SESSIONS 4
#define TOKEN_LEN 33
#define SESSION_TTL_US (30LL * 60 * 1000000) // 30 minutes

typedef struct {
  char token[TOKEN_LEN];
  bool active;
  bool admin;
  int64_t expires_at_us; // Monotonic esp_timer_get_time(), independent of RTC/NTP
} auth_session_t;

static auth_session_t s_sessions[MAX_SESSIONS];

static void auth_generate_token(char *out) {
  uint8_t raw[16];
  esp_fill_random(raw, sizeof(raw));

  for (int i = 0; i < 16; i++) {
    std::snprintf(out + i * 2, 3, "%02x", raw[i]);
  }
  out[32] = '\0';
}

static auth_session_t *auth_create_session(bool admin) {
  int64_t now = esp_timer_get_time();

  for (int i = 0; i < MAX_SESSIONS; i++) {
    if (!s_sessions[i].active) {
      auth_generate_token(s_sessions[i].token);
      s_sessions[i].expires_at_us = now + SESSION_TTL_US;
      s_sessions[i].active = true;
      s_sessions[i].admin = admin;
      return &s_sessions[i];
    }
  }

  // Prefer overwriting an existing guest slot so guest logins do not evict admin sessions
  int victim = 0;
  for (int i = 0; i < MAX_SESSIONS; i++) {
    if (!s_sessions[i].admin) {
      victim = i;
      break;
    }
  }
  auth_generate_token(s_sessions[victim].token);
  s_sessions[victim].expires_at_us = now + SESSION_TTL_US;
  s_sessions[victim].active = true;
  s_sessions[victim].admin = admin;
  return &s_sessions[victim];
}

static bool auth_token_is_admin(const char *token) {
  if (token == NULL || token[0] == '\0') {
    return false;
  }

  int64_t now = esp_timer_get_time();

  for (int i = 0; i < MAX_SESSIONS; i++) {
    if (s_sessions[i].active && std::strcmp(s_sessions[i].token, token) == 0) {
      if (s_sessions[i].expires_at_us < now) {
        s_sessions[i].active = false;
        return false;
      }
      return s_sessions[i].admin;
    }
  }

  return false;
}

static void auth_revoke_token(const char *token) {
  if (token == NULL) {
    return;
  }

  for (int i = 0; i < MAX_SESSIONS; i++) {
    if (s_sessions[i].active && std::strcmp(s_sessions[i].token, token) == 0) {
      s_sessions[i].active = false;
    }
  }
}

/******************************************************************************
 * Mat khau Admin luu trong NVS -- khong hardcode trong source.
 * Neu chua tung set qua NVS, fallback ve mat khau mac dinh
 * "admin123" -- DOI LAI NGAY sau khi flash lan dau.
 ******************************************************************************/

static esp_err_t auth_get_admin_password(char *out, size_t out_len) {
  nvs_handle_t handle;
  esp_err_t err = nvs_open("auth", NVS_READONLY, &handle);
  if (err != ESP_OK) {
    return err;
  }

  err = nvs_get_str(handle, "admin_pwd", out, &out_len);
  nvs_close(handle);
  return err;
}

esp_err_t web_set_admin_password(const char *password) {
  nvs_handle_t handle;
  esp_err_t err = nvs_open("auth", NVS_READWRITE, &handle);
  if (err != ESP_OK) {
    return err;
  }

  err = nvs_set_str(handle, "admin_pwd", password);
  if (err == ESP_OK) {
    err = nvs_commit(handle);
  }

  nvs_close(handle);
  return err;
}

/******************************************************************************
 * Trich 1 truong string tu JSON don gian, dung style parsing
 * thu cong (strstr/sscanf) da co san trong file nay thay vi
 * nhap them thu vien cJSON.
 * Vi du: extract_json_string(body, "password", out, sizeof(out));
 ******************************************************************************/

static bool extract_json_string(const char *json, const char *key, char *out,
                                size_t out_len) {
  char pattern[32];
  std::snprintf(pattern, sizeof(pattern), "\"%s\":\"", key);

  const char *start = std::strstr(json, pattern);
  if (start == NULL) {
    return false;
  }

  start += std::strlen(pattern);

  const char *end = std::strchr(start, '"');
  if (end == NULL) {
    return false;
  }

  size_t len = (size_t)(end - start);
  if (len >= out_len) {
    len = out_len - 1;
  }

  std::memcpy(out, start, len);
  out[len] = '\0';
  return true;
}

/******************************************************************************
 *
 * CLIENT LIST (mo rong them trang thai admin cho tung fd)
 *
 ******************************************************************************/

static void client_add(int sockfd, bool is_admin) {
  if (s_client_mutex == NULL) {
    return;
  }
  xSemaphoreTake(s_client_mutex, portMAX_DELAY);
  
  // Clear stale entry if the socket FD is being reused
  for (int i = 0; i < 8; i++) {
    if (s_clients[i] == sockfd) {
      s_clients[i] = -1;
      s_client_is_admin[i] = false;
      s_client_last_seen[i] = 0;
    }
  }

  for (int i = 0; i < 8; i++) {
    if (s_clients[i] == -1) {
      s_clients[i] = sockfd;
      s_client_is_admin[i] = is_admin;
      s_client_last_seen[i] = esp_timer_get_time();
      break;
    }
  }
  xSemaphoreGive(s_client_mutex);
}

static void client_remove(int sockfd) {
  if (s_client_mutex == NULL) return;
  xSemaphoreTake(s_client_mutex, portMAX_DELAY);
  for (int i = 0; i < 8; i++) {
    if (s_clients[i] == sockfd) {
      s_clients[i] = -1;
      s_client_is_admin[i] = false;
      s_client_last_seen[i] = 0;
    }
  }
  xSemaphoreGive(s_client_mutex);
}

static void client_touch(int sockfd) {
  if (s_client_mutex == NULL) return;
  xSemaphoreTake(s_client_mutex, portMAX_DELAY);
  for (int i = 0; i < 8; i++) {
    if (s_clients[i] == sockfd) {
      s_client_last_seen[i] = esp_timer_get_time();
      break;
    }
  }
  xSemaphoreGive(s_client_mutex);
}

static bool client_is_admin(int sockfd) {
  if (s_client_mutex == NULL) {
    return false;
  }

  bool result = false;

  xSemaphoreTake(s_client_mutex, portMAX_DELAY);
  for (int i = 0; i < 8; i++) {
    if (s_clients[i] == sockfd) {
      result = s_client_is_admin[i];
      break;
    }
  }
  xSemaphoreGive(s_client_mutex);

  return result;
}

static std::atomic<int> s_queued_frames(0);

struct ws_async_msg_t {
    int fd;
    char *payload;
};

static void ws_async_send_worker(void *arg) {
    ws_async_msg_t *msg = (ws_async_msg_t *)arg;
    if (!msg) return;

    if (s_server != NULL && msg->payload != NULL && msg->fd >= 0) {
        httpd_ws_client_info_t info = httpd_ws_get_fd_info(s_server, msg->fd);
        if (info == HTTPD_WS_CLIENT_WEBSOCKET) {
            httpd_ws_frame_t ws_pkt = {};
            ws_pkt.type = HTTPD_WS_TYPE_TEXT;
            ws_pkt.payload = (uint8_t *)msg->payload;
            ws_pkt.len = strlen(msg->payload);

            esp_err_t err = httpd_ws_send_frame_async(s_server, msg->fd, &ws_pkt);
            if (err != ESP_OK) {
                /* Async send failed (socket broken or closed) -> remove dead client immediately */
                client_remove(msg->fd);
            }
        } else {
            /* Client FD is no longer an active WebSocket -> remove dead client immediately */
            client_remove(msg->fd);
        }
    }

    if (msg->payload) free(msg->payload);
    free(msg);
    if (s_queued_frames > 0) s_queued_frames--;
}

static bool send_json_to_client(int sockfd, const char *json) {
  if (s_server == NULL || sockfd < 0) {
    return false;
  }

#if defined(CONFIG_HTTPD_WS_SUPPORT)
  if (s_queued_frames > 5) {
      return true; // Drop transient telemetry frame if queue is busy to prevent TCP congestion
  }

  ws_async_msg_t *msg = (ws_async_msg_t *)malloc(sizeof(ws_async_msg_t));
  if (!msg) {
      return true; // Allocation failed -- drop frame, keep connection alive
  }
  
  msg->fd = sockfd;
  msg->payload = strdup(json);
  if (!msg->payload) {
      free(msg);
      return true; 
  }

  s_queued_frames++;
  esp_err_t err = httpd_queue_work(s_server, ws_async_send_worker, msg);
  if (err != ESP_OK) {
      s_queued_frames--;
      ESP_LOGW(TAG, "WS queue failed to %d: %s", sockfd, esp_err_to_name(err));
      free(msg->payload);
      free(msg);
      /* Queue failed -> remove dead client so we don't keep trying */
      client_remove(sockfd);
      return true; // TCP buffer full -- drop frame, keep connection alive
  }
  return true;
#else
  (void)sockfd;
  (void)json;
  return false;
#endif
}

static esp_err_t send_asset(httpd_req_t *req, const web_asset_t &asset)
{
    httpd_resp_set_type(req, asset.mime);

    // Cache static libraries (/lib/...) in browser for 24h to avoid re-downloading 1MB echarts/bootstrap on every load
    if (std::strncmp(asset.uri, "/lib/", 5) == 0) {
        httpd_resp_set_hdr(req, "Cache-Control", "public, max-age=86400");
    } else {
        httpd_resp_set_hdr(req, "Cache-Control", "no-cache");
    }

    httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");

    const char  *content = asset.content;
    size_t       len     = asset.length;
    size_t       sent    = 0;
    const size_t CHUNK   = 4096; /* 4 KB per chunk -- balance speed vs heap */
    size_t       chunk_count = 0;

    while (sent < len) {
        size_t    to_send = (len - sent > CHUNK) ? CHUNK : (len - sent);
        esp_err_t err     = httpd_resp_send_chunk(req, content + sent, to_send);
        if (err != ESP_OK) {
            /* Terminate chunked transfer to release the socket cleanly */
            httpd_resp_send_chunk(req, NULL, 0);
            return err;
        }
        sent += to_send;
        chunk_count++;

        /* Yield CPU every 2 chunks (8 KB) to ensure safe execution for weak Wi-Fi clients without blocking CPU */
        if (chunk_count % 2 == 0) {
            vTaskDelay(pdMS_TO_TICKS(1));
        }
    }

    /* Terminate chunked transfer encoding */
    httpd_resp_send_chunk(req, NULL, 0);
    return ESP_OK;
}

#define CAPTIVE_PORTAL_HOST "bldc.vn"
#define CAPTIVE_PORTAL_URL  "http://bldc.vn/"

static bool is_local_or_portal_host(const char *host)
{
    if (host == NULL || host[0] == '\0') {
        return true;
    }
    if (std::strcmp(host, CAPTIVE_PORTAL_HOST) == 0 ||
        std::strcmp(host, "www." CAPTIVE_PORTAL_HOST) == 0 ||
        std::strcmp(host, "192.168.4.1") == 0) {
        return true;
    }
    // Allow direct numeric IP access (e.g. STA IP) without redirecting
    bool all_ip_chars = true;
    for (const char *p = host; *p != '\0'; p++) {
        if (!((*p >= '0' && *p <= '9') || *p == '.' || *p == ':')) {
            all_ip_chars = false;
            break;
        }
    }
    return all_ip_chars;
}

static esp_err_t send_captive_redirect(httpd_req_t *req)
{
    httpd_resp_set_status(req, "302 Found");
    httpd_resp_set_hdr(req, "Location", CAPTIVE_PORTAL_URL);
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    return httpd_resp_send(req, NULL, 0);
}

/* Wildcard GET handler: serves ALL static assets through a single handler.
 * Replaces the old loop that registered one handler per asset, which
 * could overflow max_uri_handlers when the www/ folder has many files. */
static esp_err_t serve_asset_wildcard(httpd_req_t *req)
{
    /* Strip query string before matching against asset URIs */
    char path[128];
    std::strncpy(path, req->uri, sizeof(path) - 1);
    path[sizeof(path) - 1] = '\0';
    char *q = std::strchr(path, '?');
    if (q) *q = '\0';

    const char *lookup_path = path;
    if (std::strcmp(path, "/index.html") == 0 || std::strcmp(path, "/index.htm") == 0) {
        lookup_path = "/";
    }

    for (size_t i = 0; i < web_asset_count; i++) {
        const auto &asset = web_assets[i];
        if (std::strcmp(path, asset.uri) == 0 || std::strcmp(lookup_path, asset.uri) == 0) {
            return send_asset(req, asset);
        }
    }

    // Redirect unknown/OS captive-portal probe URIs (/generate_204, /hotspot-detect.html, etc.)
    return send_captive_redirect(req);
}

/* Root handler: serves index.html directly for requests to "/".
 * Avoids an extra round-trip that a 302 redirect would cause on
 * an AP connection where each HTTP request adds ~10 ms of latency. */
static esp_err_t root_redirect_handler(httpd_req_t *req)
{
    char host[96] = {0};
    if (httpd_req_get_hdr_value_str(req, "Host", host, sizeof(host)) == ESP_OK) {
        if (!is_local_or_portal_host(host)) {
            return send_captive_redirect(req);
        }
    }

    // web_assets.cpp stores index.html with URI "/" (not "/index.html").
    // Always search for "/" first, then fall back to "/index.html".
    for (size_t i = 0; i < web_asset_count; i++) {
        const auto &asset = web_assets[i];
        if (std::strcmp(asset.uri, "/") == 0 ||
            std::strcmp(asset.uri, "/index.html") == 0) {
            return send_asset(req, asset);
        }
    }
    // Should never happen if web_assets.cpp is generated correctly.
    httpd_resp_send_err(req, HTTPD_404_NOT_FOUND, "index.html not found in firmware");
    return ESP_FAIL;
}


static esp_err_t api_can_get_handler(httpd_req_t *req) {
  char response[768] = "{}";
  httpd_resp_set_type(req, "application/json");
  return httpd_resp_send(req, response, HTTPD_RESP_USE_STRLEN);
}

/******************************************************************************
 *
 * POST /api/guest
 *
 ******************************************************************************/

static esp_err_t api_guest_handler(httpd_req_t *req) {
  auth_session_t *s = auth_create_session(false);

  char response[128];
  std::snprintf(response, sizeof(response),
                "{\"token\":\"%s\",\"role\":\"user\",\"expiresIn\":1800}",
                s->token);

  ESP_LOGI(TAG, "Guest login OK, token issued");

  httpd_resp_set_type(req, "application/json");
  httpd_resp_sendstr(req, response);
  return ESP_OK;
}

/******************************************************************************
 *
 * POST /api/login
 *
 ******************************************************************************/

static esp_err_t api_login_handler(httpd_req_t *req) {
  char buf[192];
  int len = httpd_req_recv(req, buf, sizeof(buf) - 1);
  if (len <= 0) {
    return ESP_FAIL;
  }
  buf[len] = '\0';

  char password[64] = {0};
  extract_json_string(buf, "password", password, sizeof(password));

  char stored_pwd[64];
  if (auth_get_admin_password(stored_pwd, sizeof(stored_pwd)) != ESP_OK) {
    /* Chua tung set mat khau qua NVS -- fallback mac dinh.
       Nen goi web_set_admin_password() de doi lai ngay. */
    std::strcpy(stored_pwd, "admin123");
  }

  if (std::strcmp(password, stored_pwd) != 0) {
    ESP_LOGW(TAG, "Login failed: wrong password");

    httpd_resp_set_status(req, "401 Unauthorized");
    httpd_resp_set_type(req, "application/json");
    httpd_resp_sendstr(req, "{\"message\":\"Sai mat khau\"}");
    return ESP_OK;
  }

  auth_session_t *s = auth_create_session(true);

  char response[128];
  std::snprintf(response, sizeof(response),
                "{\"token\":\"%s\",\"role\":\"admin\",\"expiresIn\":1800}",
                s->token);

  ESP_LOGI(TAG, "Admin login OK, token issued");

  httpd_resp_set_type(req, "application/json");
  httpd_resp_sendstr(req, response);
  return ESP_OK;
}

/******************************************************************************
 *
 * POST /api/change-password
 *
 ******************************************************************************/

static esp_err_t api_change_password_handler(httpd_req_t *req) {
  size_t hdr_len = httpd_req_get_hdr_value_len(req, "Authorization");
  bool authorized = false;

  if (hdr_len > 0) {
    char auth_header[128];
    if (hdr_len < sizeof(auth_header) &&
        httpd_req_get_hdr_value_str(req, "Authorization", auth_header,
                                    sizeof(auth_header)) == ESP_OK) {
      const char *token = std::strstr(auth_header, "Bearer ");
      if (token != NULL) {
        token += 7;
        if (auth_token_is_admin(token)) {
          authorized = true;
        }
      }
    }
  }

  if (!authorized) {
    httpd_resp_set_status(req, "401 Unauthorized");
    httpd_resp_set_type(req, "application/json");
    httpd_resp_sendstr(req, "{\"message\":\"Khong co quyen truy cap\"}");
    return ESP_OK;
  }

  char buf[256];
  int len = httpd_req_recv(req, buf, sizeof(buf) - 1);
  if (len <= 0) {
    return ESP_FAIL;
  }
  buf[len] = '\0';

  char old_password[64] = {0};
  char new_password[64] = {0};
  extract_json_string(buf, "old_password", old_password, sizeof(old_password));
  extract_json_string(buf, "new_password", new_password, sizeof(new_password));

  char stored_pwd[64];
  if (auth_get_admin_password(stored_pwd, sizeof(stored_pwd)) != ESP_OK) {
    std::strcpy(stored_pwd, "admin123");
  }

  if (std::strcmp(old_password, stored_pwd) != 0) {
    httpd_resp_set_status(req, "400 Bad Request");
    httpd_resp_set_type(req, "application/json");
    httpd_resp_sendstr(req, "{\"message\":\"Mat khau cu khong dung\"}");
    return ESP_OK;
  }

  if (std::strlen(new_password) < 4) {
    httpd_resp_set_status(req, "400 Bad Request");
    httpd_resp_set_type(req, "application/json");
    httpd_resp_sendstr(req, "{\"message\":\"Mat khau moi qua ngan\"}");
    return ESP_OK;
  }

  esp_err_t err = web_set_admin_password(new_password);
  if (err != ESP_OK) {
    httpd_resp_set_status(req, "500 Internal Server Error");
    httpd_resp_set_type(req, "application/json");
    httpd_resp_sendstr(req, "{\"message\":\"Loi luu vao bo nho NV\"}");
    return ESP_OK;
  }

  httpd_resp_set_type(req, "application/json");
  httpd_resp_sendstr(req, "{\"ok\":true}");
  return ESP_OK;
}

/******************************************************************************
 *
 * POST /api/logout
 *
 ******************************************************************************/

static esp_err_t api_logout_handler(httpd_req_t *req) {
  size_t hdr_len = httpd_req_get_hdr_value_len(req, "Authorization");

  if (hdr_len > 0) {
    char auth_header[128];
    if (hdr_len < sizeof(auth_header) &&
        httpd_req_get_hdr_value_str(req, "Authorization", auth_header,
                                    sizeof(auth_header)) == ESP_OK) {
      const char *token = std::strstr(auth_header, "Bearer ");
      if (token != NULL) {
        token += 7;
        auth_revoke_token(token);
        ESP_LOGI(TAG, "Session revoked via /api/logout");
      }
    }
  }

  httpd_resp_set_type(req, "application/json");
  httpd_resp_sendstr(req, "{\"ok\":true}");
  return ESP_OK;
}

/******************************************************************************
 * Trich 1 truong so thuc (float) tu JSON don gian, cung style
 * voi extract_json_string().
 * Vi du: {"cmd":"pid_speed","kp":1.5,"ki":0.2,"kd":0.0}
 *        extract_json_float(payload, "kp", &kp)
 ******************************************************************************/

static bool extract_json_float(const char *json, const char *key, float *out) {
  char pattern[32];
  std::snprintf(pattern, sizeof(pattern), "\"%s\":", key);

  const char *start = std::strstr(json, pattern);
  if (start == NULL) {
    return false;
  }

  start += std::strlen(pattern);

  return std::sscanf(start, "%f", out) == 1;
}

/******************************************************************************
 * Xu ly lenh dieu khien nhan qua WebSocket.
 *
 * QUAN TRONG: gate quyen admin o day, TRUOC KHI thuc thi bat
 * ky lenh nao -- day la bien gioi bao mat that su.
 ******************************************************************************/

static void handle_ws_command(const char *payload, int sockfd,
                               char *response_out, size_t response_out_len) {
  client_touch(sockfd);

  /* ---------- Ping/Pong handler ---------- */
  if (std::strstr(payload, "\"cmd\":\"ping\"")) {
    std::snprintf(response_out, response_out_len,
                  "{\"type\":\"pong\",\"cmd\":\"pong\",\"timestamp\":%lld}",
                  esp_timer_get_time() / 1000);
    return;
  }

  /* Mac dinh: khong co response tuy chinh -- ws_handler() se
     tu gui ack mac dinh neu response_out van rong sau khi
     ham nay chay xong. */
  response_out[0] = '\0';

  if (!client_is_admin(sockfd)) {
    ESP_LOGW(TAG, "WS fd=%d bi tu choi lenh: chua xac thuc admin", sockfd);

    std::snprintf(response_out, response_out_len,
                  "{\"ok\":false,\"message\":\"Khong co quyen dieu khien\"}");
    return;
  }

  if (strstr(payload, "\"command\":\"set_drive_mode\"")) {
    float mode_val = 0.0f;
    if (extract_json_float(payload, "value", &mode_val)) {
      throttle_control_set_drive_mode((drive_mode_t)(int)mode_val);
    }
    return;
  }

  if (strstr(payload, "\"command\":\"set_reverse\"")) {
    int state = 1;
    const char *value_ptr = strstr(payload, "\"value\":");
    if (value_ptr != NULL) {
      std::sscanf(value_ptr + 8, "%d", &state);
    }
    throttle_control_set_virtual_reverse(state != 0);
    return;
  }

  if (strstr(payload, "\"command\":\"motor_brake\"")) {
    int state = 1;
    const char *value_ptr = strstr(payload, "\"value\":");
    if (value_ptr != NULL) {
      std::sscanf(value_ptr + 8, "%d", &state);
    }
    throttle_control_set_virtual_brake(state != 0);
    return;
  }

  if (strstr(payload, "\"command\":\"motor_enable\"")) {
    throttle_control_set_virtual_mode(true);
    throttle_control_set_virtual_brake(false);
    return;
  }

  if (strstr(payload, "\"command\":\"motor_disable\"")) {
    throttle_control_set_virtual_mode(false);
    return;
  }

  if (strstr(payload, "\"command\":\"motor_suspend\"")) {
    int state = 1;
    const char *value_ptr = strstr(payload, "\"value\":");
    if (value_ptr != NULL) {
      std::sscanf(value_ptr + 8, "%d", &state);
    }
    motor_app_set_suspended(state != 0);
    return;
  }

  if (strstr(payload, "\"motor_reset_fault\"") ||
      strstr(payload, "\"clear_faults\"")) {
    throttle_control_clear_faults();
    return;
  }

  if (strstr(payload, "\"command\":\"set_current\"")) {
    float val = 0.0f;
    const char *value_ptr = strstr(payload, "\"value\":");
    if (value_ptr != NULL) {
      std::sscanf(value_ptr + 8, "%f", &val);
      throttle_control_set_virtual_target(MODE_CURRENT, val);
    }
    return;
  }

  if (strstr(payload, "\"command\":\"set_duty\"")) {
    float duty = 0.0f;
    const char *value_ptr = strstr(payload, "\"value\":");
    if (value_ptr != NULL) {
      std::sscanf(value_ptr + 8, "%f", &duty);
      throttle_control_set_virtual_target(MODE_DUTY, duty / 100.0f);
    }
    return;
  }

  if (strstr(payload, "\"command\":\"set_rpm\"")) {
    float rpm = 0.0f;
    const char *value_ptr = strstr(payload, "\"value\":");
    if (value_ptr != NULL) {
      std::sscanf(value_ptr + 8, "%f", &rpm);
      throttle_control_set_virtual_target(MODE_RPM, rpm);
    }
    return;
  }

  if (strstr(payload, "\"command\":\"get_motor_limits\"")) {
    motor_soft_limits_t limits;
    throttle_control_get_soft_limits(&limits);
    std::snprintf(response_out, response_out_len,
                  "{\"type\":\"motor_limits\",\"fwd\":%.1f,\"rev\":%.1f,\"brk\":%.1f,\"slew\":%.1f,"
                  "\"v_alarm\":%.1f,\"v_start\":%.1f,\"v_end\":%.1f,\"erpm\":%.0f,\"t_alarm\":%.1f,\"t_start\":%.1f,\"t_end\":%.1f,"
                  "\"v_in_min\":%.1f,\"v_in_max\":%.1f,\"duty_min\":%.1f,\"duty_max\":%.1f,\"fault_t\":%lu}",
                  limits.fwd, limits.rev, limits.brk, limits.slew,
                  limits.v_alarm, limits.v_start, limits.v_end, limits.erpm, limits.t_alarm, limits.t_start, limits.t_end,
                  limits.v_in_min, limits.v_in_max, limits.duty_min, limits.duty_max, limits.fault_stop_time_ms);
    return;
  }

  if (strstr(payload, "\"command\":\"set_motor_limits\"")) {
    motor_soft_limits_t limits;
    throttle_control_get_soft_limits(&limits); // load current as defaults
    
    extract_json_float(payload, "fwd", &limits.fwd);
    extract_json_float(payload, "rev", &limits.rev);
    extract_json_float(payload, "brk", &limits.brk);
    extract_json_float(payload, "slew", &limits.slew);
    extract_json_float(payload, "v_alarm", &limits.v_alarm);
    extract_json_float(payload, "v_start", &limits.v_start);
    extract_json_float(payload, "v_end", &limits.v_end);
    extract_json_float(payload, "erpm", &limits.erpm);
    extract_json_float(payload, "t_alarm", &limits.t_alarm);
    extract_json_float(payload, "t_start", &limits.t_start);
    extract_json_float(payload, "t_end", &limits.t_end);
    extract_json_float(payload, "v_in_min", &limits.v_in_min);
    extract_json_float(payload, "v_in_max", &limits.v_in_max);
    extract_json_float(payload, "duty_min", &limits.duty_min);
    extract_json_float(payload, "duty_max", &limits.duty_max);
    float fault_t = 0;
    if (extract_json_float(payload, "fault_t", &fault_t)) {
        limits.fault_stop_time_ms = (uint32_t)fault_t;
    }
    
    throttle_control_update_soft_limits(&limits);
    ESP_LOGD(TAG, "Web updated motor soft limits");
    return;
  }

  if (strstr(payload, "\"type\":\"pid\"")) {
    if (strstr(payload, "\"action\":\"write\"")) {
      float kp = 0.0f, ki = 0.0f, kd = 0.0f;
      extract_json_float(payload, "kp", &kp);
      extract_json_float(payload, "ki", &ki);
      extract_json_float(payload, "kd", &kd);

      ESP_LOGI(TAG, "Speed PID updated: kp=%.3f ki=%.3f kd=%.3f", kp, ki, kd);
      return;
    }

    if (strstr(payload, "\"action\":\"read\"")) {
      double kp = 0.0, ki = 0.0, kd = 0.0;

      std::snprintf(response_out, response_out_len,
                    "{\"type\":\"pid\",\"kp\":%.4f,\"ki\":%.4f,\"kd\":%.4f}",
                    kp, ki, kd);

      return;
    }

    return;
  }

  if (strstr(payload, "\"cmd\":\"start\"")) {
    return;
  }

  if (strstr(payload, "\"motor_reset_fault\"") ||
      strstr(payload, "\"clear_faults\"")) {
    throttle_control_clear_faults();
    ESP_LOGI(TAG, "Clear faults commanded by Web UI");
    return;
  }
}

static esp_err_t ws_handler(httpd_req_t *req) {
#if defined(CONFIG_HTTPD_WS_SUPPORT)
  if (req->method == HTTP_GET) {
    int sockfd = httpd_req_to_sockfd(req);

    /* Browser WebSocket API cannot set custom headers; pass auth token via query string */
    bool is_admin = false;
    char query[160] = {0};

    if (httpd_req_get_url_query_str(req, query, sizeof(query)) == ESP_OK) {
      char token[TOKEN_LEN] = {0};
      if (httpd_query_key_value(query, "token", token, sizeof(token)) ==
          ESP_OK) {
        is_admin = auth_token_is_admin(token);
      }
    }

    client_add(sockfd, is_admin);

    ESP_LOGI(TAG, "WS connected: %d (%s)", sockfd,
             is_admin ? "ADMIN" : "user/read-only");

    return ESP_OK;
  }

  int sockfd = httpd_req_to_sockfd(req);

  httpd_ws_frame_t ws_pkt = {};
  ws_pkt.type = HTTPD_WS_TYPE_TEXT;
  esp_err_t ret = httpd_ws_recv_frame(req, &ws_pkt, 0);
  if (ret != ESP_OK) {
    return ret;
  }

  if (ws_pkt.len == 0) {
    return ESP_OK;
  }

  // Ignore non-TEXT frames (e.g. CLOSE, PING, PONG) to avoid
  // misinterpreting them as invalid commands.
  if (ws_pkt.type != HTTPD_WS_TYPE_TEXT) {
      return ESP_OK;
  }

  std::unique_ptr<uint8_t[]> buf(new uint8_t[ws_pkt.len + 1]);
  ws_pkt.payload = buf.get();
  ret = httpd_ws_recv_frame(req, &ws_pkt, ws_pkt.len);
  if (ret != ESP_OK) {
    return ret;
  }

  buf[ws_pkt.len] = 0;

  char response_buf[512] = {0};

  handle_ws_command(reinterpret_cast<const char *>(buf.get()), sockfd,
                    response_buf, sizeof(response_buf));

  const char *ack;

  if (response_buf[0] != '\0') {
    ack = response_buf;
  } else {
    ack = client_is_admin(sockfd)
              ? "{\"ok\":true}"
              : "{\"ok\":false,\"message\":\"Khong co quyen dieu khien\"}";
  }

  httpd_ws_frame_t reply = {};
  reply.type = HTTPD_WS_TYPE_TEXT;
  reply.payload = (uint8_t *)ack;
  reply.len = strlen(ack);
  
  esp_err_t err = httpd_ws_send_frame(req, &reply);
  if (err != ESP_OK) {
      ESP_LOGW(TAG, "Failed to send WS ack: %s", esp_err_to_name(err));
  }
  return ESP_OK; // Always return OK so the server does not drop the connection on congestion
#else
  if (req->method == HTTP_GET) {
    int sockfd = httpd_req_to_sockfd(req);
    client_add(sockfd, false);
    ESP_LOGI(TAG, "WS (stub) connected: %d", sockfd);
    return httpd_resp_send(req, "WebSocket not enabled", HTTPD_RESP_USE_STRLEN);
  }
  return ESP_ERR_NOT_SUPPORTED;
#endif
}

static const char *fault_code_to_text(unsigned int code) {
  switch (code) {
  case 0:
    return "NONE";
  case 1:
    return "OVER_VOLTAGE";
  case 2:
    return "UNDER_VOLTAGE";
  case 3:
    return "DRV";
  case 4:
    return "ABS_OVER_CURRENT";
  case 5:
    return "OVER_TEMP_FET";
  case 6:
    return "OVER_TEMP_MOTOR";
  case 7:
    return "GATE_DRIVER_OVER_VOLTAGE";
  case 8:
    return "GATE_DRIVER_UNDER_VOLTAGE";
  case 9:
    return "MCU_UNDER_VOLTAGE";
  case 10:
    return "BOOTING_FROM_WATCHDOG_RESET";
  case 11:
    return "ENCODER_SPI";
  case 12:
    return "ENCODER_SINCOS_BELOW_MIN_AMPLITUDE";
  case 13:
    return "ENCODER_SINCOS_ABOVE_MAX_AMPLITUDE";
  case 14:
    return "FLASH_CORRUPTION";
  case 15:
    return "HIGH_OFFSET_CURRENT_SENSOR_1";
  case 16:
    return "HIGH_OFFSET_CURRENT_SENSOR_2";
  case 17:
    return "HIGH_OFFSET_CURRENT_SENSOR_3";
  case 18:
    return "UNBALANCED_CURRENTS";
  default:
    return "UNKNOWN";
  }
}

static void ws_broadcast_task(void *param) {
  (void)param;
  char payload[640];

  while (true) {
    VescTelemetry t =
        vesc_telemetry_get_snapshot(); // snapshot -- replaces direct g_vesc_telemetry access

    std::snprintf(payload, sizeof(payload),
                  "{"
                  "\"type\":\"telemetry\","
                  "\"motor\":{"
                  "\"rpm\":%.2f,"
                  "\"motorCurrent\":%.2f,"
                  "\"power\":%.2f,"
                  "\"duty\":%.2f,"
                  "\"throttle\":%.2f,"
                  "\"pidPos\":%.2f,"
                  "\"brake\":%s,"
                  "\"reverse\":%s,"
                  "\"virtualMode\":%s,"
                  "\"driveMode\":%d"
                  "},"
                  "\"battery\":{"
                  "\"voltage\":%.2f,"
                  "\"current\":%.2f,"
                  "\"soc\":%.1f"
                  "},"
                  "\"temperature\":{"
                  "\"motor\":%.1f,"
                  "\"mos\":%.1f"
                  "},"
                  "\"fault\":{"
                  "\"code\":%u,"
                  "\"text\":\"%s\","
                  "\"warning\":%s"
                  "},"
                  "\"can\":{"
                  "\"connected\":%s,"
                  "\"frameCounter\":%lu"
                  "},"
                  "\"system\":{"
                  "\"websocket\":true"
                  "}"
                  "}",
                  t.rpm, t.motor_current,
                  t.input_voltage * t.input_current, t.duty * 100.0f,
                  t.adc1 * 100.0f, t.pid_pos, 
                  throttle_control_is_braking() ? "true" : "false", 
                  throttle_control_is_reversing() ? "true" : "false",
                  throttle_control_get_virtual_mode() ? "true" : "false",
                  (int)throttle_control_get_drive_mode(),
                  t.input_voltage, t.input_current, t.rpm > 100 ? 50.0f : 0.0f,
                  t.temp_motor, t.temp_fet,
                  t.fault_code, 
                  throttle_control_get_fault_text() != NULL ? throttle_control_get_fault_text() : fault_code_to_text(t.fault_code), 
                  throttle_control_get_fault_text() != NULL ? "true" : "false",
                  t.connected ? "true" : "false",
                  (unsigned long)t.frame_counter);

    /* FIX DEADLOCK: Snapshot the client list BEFORE releasing the mutex.
     * Never call httpd_queue_work() while holding s_client_mutex --
     * the httpd task also needs that mutex to process close events,
     * which would cause a deadlock and freeze the server permanently. */

    int snapshot_fds[8];
    int snapshot_count = 0;

    if (s_client_mutex != NULL) {
        xSemaphoreTake(s_client_mutex, portMAX_DELAY);
        for (int i = 0; i < 8; i++) {
            if (s_clients[i] >= 0) {
                snapshot_fds[snapshot_count++] = s_clients[i];
            }
        }
        xSemaphoreGive(s_client_mutex); /* Release BEFORE sending -- prevents deadlock */
    }

    for (int i = 0; i < snapshot_count; i++) {
        send_json_to_client(snapshot_fds[i], payload);
        /* httpd_queue_work is non-blocking -- safe to call outside the mutex */
    }

    /* --- BMS telemetry --- */
    BmsTelemetry bms = bms_telemetry_get_snapshot();
    char bms_payload[1024];
    int pos = std::snprintf(bms_payload, sizeof(bms_payload),
                  "{"
                  "\"type\":\"bms\","
                  "\"connected\":%s,"
                  "\"voltage\":%.2f,"
                  "\"current\":%.2f,"
                  "\"soc\":%d,"
                  "\"state\":%d,"
                  "\"flags\":%d,"
                  "\"aliveCounter\":%d,"
                  "\"packs\":[",
                  bms.connected ? "true" : "false",
                  bms.status.total_voltage_v,
                  bms.status.current_a,
                  bms.status.sys_soc,
                  bms.status.state,
                  bms.status.flags,
                  bms.status.alive_counter);

    for (int i = 0; i < 5; i++) {
        pos += std::snprintf(bms_payload + pos, sizeof(bms_payload) - pos,
                      "{\"index\":%d,\"voltage\":%.2f,\"soc\":%d,\"temp\":%d,\"online\":%s,\"flags\":%d}%s",
                      i + 1,
                      bms.packs[i].voltage_v,
                      bms.packs[i].soc,
                      bms.packs[i].temp_c,
                      bms.packs[i].online ? "true" : "false",
                      bms.packs[i].flags,
                      (i < 4) ? "," : "");
    }
    if (pos < (int)sizeof(bms_payload)) {
        std::snprintf(bms_payload + pos, sizeof(bms_payload) - pos, "]}");
    }

    for (int i = 0; i < snapshot_count; i++) {
        send_json_to_client(snapshot_fds[i], bms_payload);
    }

    /* --- Heartbeat & Dead Client Active Purging (45s timeout to allow background browser tab throttling) --- */
    int dead_fds[8];
    int dead_count = 0;
    int64_t now_us = esp_timer_get_time();

    if (s_client_mutex != NULL) {
        xSemaphoreTake(s_client_mutex, portMAX_DELAY);
        for (int i = 0; i < 8; i++) {
            if (s_clients[i] >= 0 && (now_us - s_client_last_seen[i] > 45000000LL)) {
                dead_fds[dead_count++] = s_clients[i];
            }
        }
        xSemaphoreGive(s_client_mutex);
    }

    for (int i = 0; i < dead_count; i++) {
        ESP_LOGW(TAG, "WS fd=%d inactive for >45s -- active purge", dead_fds[i]);
        client_remove(dead_fds[i]);
    }

    /* --- Periodic Heap Fragmentation Monitor (every 10s) --- */
    static int64_t s_last_heap_log_us = 0;
    if (now_us - s_last_heap_log_us > 10000000LL) {
        s_last_heap_log_us = now_us;
        ESP_LOGD(TAG, "System Heap -- Free: %u, Largest Free Block: %u",
                 (unsigned)heap_caps_get_free_size(MALLOC_CAP_8BIT),
                 (unsigned)heap_caps_get_largest_free_block(MALLOC_CAP_8BIT));
    }

    vTaskDelay(pdMS_TO_TICKS(200));
  }
}

static void ws_can_broadcast_task(void *param) {
  (void)param;
  twai_message_t frame;
  char payload[512];
  
  while (true) {
    if (xQueueReceive(s_can_ws_queue, &frame, portMAX_DELAY) == pdTRUE) {
      char raw_str[40] = "";
      for (int i = 0; i < frame.data_length_code; i++) {
        char hex[4];
        std::snprintf(hex, sizeof(hex), "%02X ", frame.data[i]);
        strcat(raw_str, hex);
      }
      if (strlen(raw_str) > 0) {
          raw_str[strlen(raw_str)-1] = '\0'; // remove last space
      }
      
      char decode_str[256] = "{}";
      uint8_t commandId = (frame.identifier >> 8) & 0xFF;
      
      if (frame.extd) {
          switch (commandId) {
          case 5: {
            std::snprintf(decode_str, sizeof(decode_str), "{\"Node\":\"VESC\",\"Info\":\"Fault Code Chunk (FILL_RX_BUFFER)\"}");
            break;
          }
          case 7: {
            std::snprintf(decode_str, sizeof(decode_str), "{\"Node\":\"VESC\",\"Info\":\"Fault Code End (PROCESS_RX_BUFFER)\"}");
            break;
          }
          case 8: {
            std::snprintf(decode_str, sizeof(decode_str), "{\"Node\":\"VESC\",\"Info\":\"PROCESS_SHORT_BUFFER Reply\"}");
            break;
          }
          case 9: {
            int32_t erpm = (frame.data[0] << 24) | (frame.data[1] << 16) | (frame.data[2] << 8) | frame.data[3];
            float current = ((int16_t)((frame.data[4] << 8) | frame.data[5])) / 10.0f;
            float duty = ((int16_t)((frame.data[6] << 8) | frame.data[7])) / 10.0f;
            std::snprintf(decode_str, sizeof(decode_str), "{\"ERPM\":%ld,\"Current\":\"%.1fA\",\"Duty Cycle\":\"%.1f%%\"}", (long)erpm, current, duty);
            break;
          }
          case 14: {
            float ah = ((int32_t)((frame.data[0] << 24) | (frame.data[1] << 16) | (frame.data[2] << 8) | frame.data[3])) / 10000.0f;
            float ah_chg = ((int32_t)((frame.data[4] << 24) | (frame.data[5] << 16) | (frame.data[6] << 8) | frame.data[7])) / 10000.0f;
            std::snprintf(decode_str, sizeof(decode_str), "{\"Ah Used\":\"%.2f Ah\",\"Ah Charged\":\"%.2f Ah\"}", ah, ah_chg);
            break;
          }
          case 15: {
            float wh = ((int32_t)((frame.data[0] << 24) | (frame.data[1] << 16) | (frame.data[2] << 8) | frame.data[3])) / 10000.0f;
            float wh_chg = ((int32_t)((frame.data[4] << 24) | (frame.data[5] << 16) | (frame.data[6] << 8) | frame.data[7])) / 10000.0f;
            std::snprintf(decode_str, sizeof(decode_str), "{\"Wh Used\":\"%.0f Wh\",\"Wh Charged\":\"%.0f Wh\"}", wh, wh_chg);
            break;
          }
          case 16: {
            float temp_fet = ((int16_t)((frame.data[0] << 8) | frame.data[1])) / 10.0f;
            float temp_motor = ((int16_t)((frame.data[2] << 8) | frame.data[3])) / 10.0f;
            float current_in = ((int16_t)((frame.data[4] << 8) | frame.data[5])) / 10.0f;
            float pid_pos = ((int16_t)((frame.data[6] << 8) | frame.data[7])) / 50.0f;
            std::snprintf(decode_str, sizeof(decode_str), "{\"Temp Fet\":\"%.1fC\",\"Temp Motor\":\"%.1fC\",\"Current In\":\"%.1fA\",\"PID position\":%.1f}", temp_fet, temp_motor, current_in, pid_pos);
            break;
          }
          case 27: {
            int32_t tacho = (frame.data[0] << 24) | (frame.data[1] << 16) | (frame.data[2] << 8) | frame.data[3];
            float voltage_in = ((int16_t)((frame.data[4] << 8) | frame.data[5])) / 10.0f;
            std::snprintf(decode_str, sizeof(decode_str), "{\"Tachometer\":%ld,\"Voltage In\":\"%.1fV\"}", (long)tacho, voltage_in);
            break;
          }
          case 58: {
            float adc1 = ((int16_t)((frame.data[0] << 8) | frame.data[1])) / 1000.0f;
            float adc2 = ((int16_t)((frame.data[2] << 8) | frame.data[3])) / 1000.0f;
            float adc3 = ((int16_t)((frame.data[4] << 8) | frame.data[5])) / 1000.0f;
            float ppm = ((int16_t)((frame.data[6] << 8) | frame.data[7])) / 1000.0f;
            std::snprintf(decode_str, sizeof(decode_str), "{\"ADC1\":\"%.2fV\",\"ADC2\":\"%.2fV\",\"ADC3\":\"%.2fV\",\"PPM\":\"%.0f%%\"}", adc1, adc2, adc3, ppm * 100.0f);
            break;
          }
          }
      } else {
          // Standard Frame (BMS)
          if (frame.identifier == 0x200) {
              float vol = ((frame.data[0] << 8) | frame.data[1]) * 0.01f;
              int16_t cur_raw = (frame.data[2] << 8) | frame.data[3];
              float cur = cur_raw * 0.01f;
              uint8_t soc = frame.data[4];
              std::snprintf(decode_str, sizeof(decode_str), "{\"Pack Volts\":\"%.2fV\",\"Current\":\"%.2fA\",\"SOC\":\"%d%%\"}", vol, cur, soc);
          } else if (frame.identifier == 0x201) {
              uint8_t index = frame.data[0];
              float vol = ((frame.data[1] << 8) | frame.data[2]) * 0.01f;
              uint8_t soc = frame.data[3];
              int8_t temp = frame.data[4];
              std::snprintf(decode_str, sizeof(decode_str), "{\"Cell\":\"%d\",\"Volts\":\"%.2fV\",\"SOC\":\"%d%%\",\"Temp\":\"%dC\"}", index, vol, soc, temp);
          }
      }
      
      int len = std::snprintf(payload, sizeof(payload),
         "{\"type\":\"can\",\"id\":\"0x%08lX\",\"dlc\":%u,\"raw\":\"%s\",\"decode\":%s}",
         (unsigned long)frame.identifier, frame.data_length_code, raw_str, decode_str);
         
      /* FIX DEADLOCK: snapshot client list before releasing mutex */
      if (s_client_mutex != NULL && len > 0) {
          int can_fds[8];
          int can_count = 0;
          xSemaphoreTake(s_client_mutex, portMAX_DELAY);
          for (int i = 0; i < 8; i++) {
              if (s_clients[i] >= 0) {
                  can_fds[can_count++] = s_clients[i];
              }
          }
          xSemaphoreGive(s_client_mutex); /* Release before sending */

          for (int i = 0; i < can_count; i++) {
              send_json_to_client(can_fds[i], payload);
          }
      }
      
      // Rate-limit CAN frames pushed to web (~10 Hz).
      // Prevents httpd queue overflow and RAM exhaustion when the CAN bus is busy.
      vTaskDelay(pdMS_TO_TICKS(100));
    }
  }
}

void web_broadcast_can_frame(const twai_message_t *frame) {
  if (s_can_ws_queue != NULL) {
    xQueueSend(s_can_ws_queue, frame, 0); 
  }
}

static void ws_close_handler(httpd_handle_t hd, int sockfd) {
  (void)hd;
  client_remove(sockfd);
}

esp_err_t web_start_server(void) {
  if (s_server != NULL) {
    return ESP_OK;
  }

  if (s_client_mutex == NULL) {
    s_client_mutex = xSemaphoreCreateMutex();
  }
  
  if (s_can_ws_queue == NULL) {
    s_can_ws_queue = xQueueCreate(20, sizeof(twai_message_t));
  }

  httpd_config_t config   = HTTPD_DEFAULT_CONFIG();
  config.server_port      = 80;
  config.ctrl_port        = 32768;
  /* 7 handlers needed: /, wildcard, ws, api-can, login, guest, logout */
  config.max_uri_handlers = 16;
  config.max_open_sockets = 7;
  config.backlog_conn     = 8;
  config.lru_purge_enable = true;   /* Auto-close least-used socket when full */
  config.recv_wait_timeout = 10;
  config.send_wait_timeout = 10;
  config.close_fn         = ws_close_handler;
  // Enable wildcard URI matching so that the wildcard pattern works correctly
  config.uri_match_fn     = httpd_uri_match_wildcard;

  if (httpd_start(&s_server, &config) != ESP_OK) {
    return ESP_FAIL;
  }

  // IMPORTANT: Register SPECIFIC handlers BEFORE the wildcard handler.
  // With httpd_uri_match_wildcard enabled, the wildcard pattern matches every GET.
  // Any specific GET handler registered AFTER the wildcard will NEVER be reached.
  // Correct order: root "/" -> /ws -> /api/can -> POST handlers -> wildcard last.

  // 1. Root "/" -- serves index.html directly
  httpd_uri_t root_uri = {};
  root_uri.uri          = "/";
  root_uri.method       = HTTP_GET;
  root_uri.handler      = root_redirect_handler;
  root_uri.user_ctx     = NULL;
  root_uri.is_websocket = false;
  esp_err_t reg_err = httpd_register_uri_handler(s_server, &root_uri);
  if (reg_err != ESP_OK) {
      ESP_LOGE(TAG, "Failed to register root handler: %s", esp_err_to_name(reg_err));
  }

  // 1b. "/index.html" -- also serves index.html directly if client explicitly requests /index.html
  httpd_uri_t index_uri = {};
  index_uri.uri          = "/index.html";
  index_uri.method       = HTTP_GET;
  index_uri.handler      = root_redirect_handler;
  index_uri.user_ctx     = NULL;
  index_uri.is_websocket = false;
  httpd_register_uri_handler(s_server, &index_uri);

  // 2. WebSocket "/ws*" -- GET + Upgrade header.
  // Must use "/ws*" with httpd_uri_match_wildcard so that query strings
  // like "/ws?token=..." match this handler instead of falling through
  // to the static asset wildcard handler ("/*") and returning 404!
  httpd_uri_t ws_uri = {};
  ws_uri.uri          = "/ws*";
  ws_uri.method       = HTTP_GET;
  ws_uri.handler      = ws_handler;
  ws_uri.user_ctx     = NULL;
  ws_uri.is_websocket = true;
  reg_err = httpd_register_uri_handler(s_server, &ws_uri);
  if (reg_err != ESP_OK) {
      ESP_LOGE(TAG, "Failed to register /ws* handler: %s", esp_err_to_name(reg_err));
  }

  // 3. GET /api/can* -- also a GET handler, must come before the wildcard.
  httpd_uri_t api_can_uri = {};
  api_can_uri.uri          = "/api/can*";
  api_can_uri.method       = HTTP_GET;
  api_can_uri.handler      = api_can_get_handler;
  api_can_uri.user_ctx     = NULL;
  api_can_uri.is_websocket = false;
  reg_err = httpd_register_uri_handler(s_server, &api_can_uri);
  if (reg_err != ESP_OK) {
      ESP_LOGE(TAG, "Failed to register /api/can* handler: %s", esp_err_to_name(reg_err));
  }

  // 4. POST handlers -- POST does not match the GET wildcard, so order
  // does not strictly matter here, but register early for clarity.
  httpd_uri_t login_uri = {};
  login_uri.uri   = "/api/login";
  login_uri.method  = HTTP_POST;
  login_uri.handler = api_login_handler;
  login_uri.user_ctx = NULL;
  httpd_register_uri_handler(s_server, &login_uri);

  httpd_uri_t guest_uri = {};
  guest_uri.uri    = "/api/guest";
  guest_uri.method   = HTTP_POST;
  guest_uri.handler  = api_guest_handler;
  guest_uri.user_ctx = NULL;
  httpd_register_uri_handler(s_server, &guest_uri);

  httpd_uri_t logout_uri = {};
  logout_uri.uri    = "/api/logout";
  logout_uri.method   = HTTP_POST;
  logout_uri.handler  = api_logout_handler;
  logout_uri.user_ctx = NULL;
  httpd_register_uri_handler(s_server, &logout_uri);

  httpd_uri_t change_pwd_uri = {};
  change_pwd_uri.uri    = "/api/change-password";
  change_pwd_uri.method   = HTTP_POST;
  change_pwd_uri.handler  = api_change_password_handler;
  change_pwd_uri.user_ctx = NULL;
  httpd_register_uri_handler(s_server, &change_pwd_uri);

  // 5. Wildcard -- MUST be registered LAST.
  // Catches all remaining GET requests (CSS, JS, images, fonts...).
  // Any specific GET handler registered after this will be shadowed.
  httpd_uri_t assets_uri = {};
  assets_uri.uri          = "/*";
  assets_uri.method       = HTTP_GET;
  assets_uri.handler      = serve_asset_wildcard;
  assets_uri.user_ctx     = NULL;
  assets_uri.is_websocket = false;
  reg_err = httpd_register_uri_handler(s_server, &assets_uri);
  if (reg_err != ESP_OK) {
      ESP_LOGE(TAG, "Failed to register wildcard handler: %s", esp_err_to_name(reg_err));
  }

#if defined(CONFIG_HTTPD_WS_SUPPORT)
  /* create broadcast task if not already created */
  if (s_ws_task == NULL) {
    xTaskCreate(ws_broadcast_task, "ws_bcast", 4096, NULL, tskIDLE_PRIORITY + 1,
                &s_ws_task);
    xTaskCreate(ws_can_broadcast_task, "ws_can_broadcast", 4096, NULL, tskIDLE_PRIORITY + 1, NULL);
  }
#endif

  return ESP_OK;
}