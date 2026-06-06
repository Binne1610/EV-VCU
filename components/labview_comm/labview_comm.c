#include "labview_comm.h"

#include "config.h"
#include "driver/uart.h"
#include "esp_log.h"

static const char *TAG = "LABVIEW_COMM";
static const uint8_t kStartByte = START_BYTE;
static const size_t kLegacyRxSize = sizeof(labview_rx_t);

static int uart_num = UART_NUM_0;

void labview_comm_init(const labview_comm_config_t *config)
{
    if (config == NULL)
    {
        return;
    }

    uart_num = config->uart_num;

    uart_config_t uart_config = {
        .baud_rate = config->baud_rate,
        .data_bits = UART_DATA_8_BITS,
        .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1,
        .flow_ctrl = UART_HW_FLOWCTRL_DISABLE,
        .source_clk = UART_SCLK_DEFAULT,
    };

    esp_err_t err = uart_param_config(uart_num, &uart_config);
    if (err != ESP_OK)
    {
        ESP_LOGE(TAG, "uart_param_config failed: %s", esp_err_to_name(err));
        return;
    }

    err = uart_set_pin(uart_num, config->tx_pin, config->rx_pin, UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE);
    if (err != ESP_OK)
    {
        ESP_LOGE(TAG, "uart_set_pin failed: %s", esp_err_to_name(err));
        return;
    }

    err = uart_driver_install(uart_num, 2048, 0, 0, NULL, 0);
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE)
    {
        ESP_LOGE(TAG, "uart_driver_install failed: %s", esp_err_to_name(err));
    }
}

bool labview_comm_read(labview_rx_t *out_packet)
{
    if (out_packet == NULL) return false;

    size_t buffered_len = 0;
    if (uart_get_buffered_data_len(uart_num, &buffered_len) != ESP_OK) return false;

    // Vòng lặp quét bộ đệm để tìm đúng Start Byte 'S'
    while (buffered_len > 0) {
        uint8_t peek_byte = 0;
        // Đọc thử 1 byte đầu tiên mà không xóa khỏi bộ đệm (Timeout = 0)
        int read_check = uart_read_bytes(uart_num, &peek_byte, 1, 0); 
        
        if (read_check > 0) {
            if (peek_byte == kStartByte) {
                // Nếu đúng là Start Byte 'S', kiểm tra xem phần còn lại có đủ kích thước gói không
                if (buffered_len >= sizeof(labview_rx_t)) {
                    // Đọc toàn bộ gói tin đè thẳng vào struct
                    int read_len = uart_read_bytes(uart_num, out_packet, sizeof(labview_rx_t), 0);
                    return read_len == sizeof(labview_rx_t);
                }
                return false; // Chưa đủ byte thì đợi chu kỳ sau
            }
            // Nếu byte đầu không phải 'S', chứng tỏ là byte rác, bỏ qua và quét tiếp
            buffered_len--;
        } else {
            break;
        }
    }
    return false;
}

void labview_comm_send(const labview_tx_t *packet)
{
    if (packet == NULL)
    {
        return;
    }

    uart_write_bytes(uart_num, &kStartByte, 1);
    uart_write_bytes(uart_num, packet, sizeof(labview_tx_t));
}
