#pragma once

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief Start the lightweight Captive Portal DNS server (UDP port 53).
 *        Resolves all A-record queries to the ESP32 AP IPv4 address (192.168.4.1).
 */
void dns_server_start(void);

#ifdef __cplusplus
}
#endif

