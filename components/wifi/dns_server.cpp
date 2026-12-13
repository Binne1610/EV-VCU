#include "dns_server.h"

#include <cstring>
#include "esp_log.h"
#include "esp_netif.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "lwip/inet.h"
#include "lwip/sockets.h"

static const char *TAG = "DNS_CAPTIVE";
static TaskHandle_t s_dns_task = nullptr;

#pragma pack(push, 1)
typedef struct {
    uint16_t id;
    uint16_t flags;
    uint16_t qdcount;
    uint16_t ancount;
    uint16_t nscount;
    uint16_t arcount;
} dns_header_t;

typedef struct {
    uint16_t name_ptr;
    uint16_t type;
    uint16_t cls;
    uint32_t ttl;
    uint16_t rdlength;
    uint32_t rdata;
} dns_answer_a_t;
#pragma pack(pop)

static uint32_t get_ap_ip_net_order(void) {
    esp_netif_t *ap_netif = esp_netif_get_handle_from_ifkey("WIFI_AP_DEF");
    if (ap_netif != nullptr) {
        esp_netif_ip_info_t ip_info{};
        if (esp_netif_get_ip_info(ap_netif, &ip_info) == ESP_OK && ip_info.ip.addr != 0) {
            return ip_info.ip.addr;
        }
    }
    return inet_addr("192.168.4.1");
}

static void dns_server_task(void *arg) {
    (void)arg;

    int sock = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (sock < 0) {
        ESP_LOGE(TAG, "Failed to create UDP socket");
        s_dns_task = nullptr;
        vTaskDelete(nullptr);
        return;
    }

    struct sockaddr_in bind_addr{};
    bind_addr.sin_family = AF_INET;
    bind_addr.sin_addr.s_addr = htonl(INADDR_ANY);
    bind_addr.sin_port = htons(53);

    if (bind(sock, (struct sockaddr *)&bind_addr, sizeof(bind_addr)) < 0) {
        ESP_LOGE(TAG, "Failed to bind UDP port 53");
        close(sock);
        s_dns_task = nullptr;
        vTaskDelete(nullptr);
        return;
    }

    ESP_LOGI(TAG, "Captive Portal DNS server listening on UDP/53");

    uint8_t rx_buf[512];
    uint8_t tx_buf[512];

    while (true) {
        struct sockaddr_in client_addr{};
        socklen_t client_len = sizeof(client_addr);
        int len = recvfrom(sock, rx_buf, sizeof(rx_buf), 0,
                           (struct sockaddr *)&client_addr, &client_len);
        if (len < (int)sizeof(dns_header_t)) {
            continue;
        }

        const auto *req_hdr = reinterpret_cast<const dns_header_t *>(rx_buf);
        if (ntohs(req_hdr->qdcount) == 0) {
            continue;
        }

        // Walk QNAME safely to find the end of the question section
        int pos = (int)sizeof(dns_header_t);
        bool valid_qname = false;
        while (pos < len) {
            uint8_t label_len = rx_buf[pos];
            if (label_len == 0) {
                pos += 1;
                valid_qname = true;
                break;
            }
            if ((label_len & 0xC0) != 0) {
                // Compressed pointer not expected in query, bail safely
                break;
            }
            pos += 1 + label_len;
        }

        if (!valid_qname || pos + 4 > len) {
            continue;
        }

        uint16_t qtype = ((uint16_t)rx_buf[pos] << 8) | rx_buf[pos + 1];
        uint16_t qclass = ((uint16_t)rx_buf[pos + 2] << 8) | rx_buf[pos + 3];
        int question_end = pos + 4;

        if (question_end + (int)sizeof(dns_answer_a_t) > (int)sizeof(tx_buf)) {
            continue;
        }

        std::memcpy(tx_buf, rx_buf, question_end);
        auto *resp_hdr = reinterpret_cast<dns_header_t *>(tx_buf);
        // QR=1 (response), AA=1 (authoritative), preserve RD, RA=1, RCODE=0
        uint16_t req_flags = ntohs(req_hdr->flags);
        uint16_t resp_flags = 0x8480u | (req_flags & 0x0100u);
        resp_hdr->flags = htons(resp_flags);
        resp_hdr->qdcount = htons(1);
        resp_hdr->nscount = 0;
        resp_hdr->arcount = 0;

        int tx_len = question_end;
        if (qtype == 1 && qclass == 1) {
            resp_hdr->ancount = htons(1);
            dns_answer_a_t ans{};
            ans.name_ptr = htons(0xC00C); // Pointer to QNAME at offset 12
            ans.type = htons(1);          // A record
            ans.cls = htons(1);           // IN class
            ans.ttl = htonl(60);          // 60s TTL
            ans.rdlength = htons(4);
            ans.rdata = get_ap_ip_net_order();

            std::memcpy(tx_buf + question_end, &ans, sizeof(ans));
            tx_len += (int)sizeof(ans);
        } else {
            // Return NOERROR with 0 answers for AAAA/other types to avoid IPv6 DNS timeouts
            resp_hdr->ancount = 0;
        }

        sendto(sock, tx_buf, tx_len, 0,
               (struct sockaddr *)&client_addr, client_len);
    }
}

void dns_server_start(void) {
    if (s_dns_task != nullptr) {
        return;
    }
    xTaskCreate(dns_server_task, "dns_captive", 3072, nullptr, tskIDLE_PRIORITY + 2, &s_dns_task);
}

