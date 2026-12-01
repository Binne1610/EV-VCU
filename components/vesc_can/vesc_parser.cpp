#include "vesc_parser.h"
#include "esp_log.h"
#include "esp_timer.h"

static uint8_t s_rx_buffer[256];

static uint16_t crc16_ccitt(const uint8_t *data, uint16_t len) {
  uint16_t crc = 0x0000;
  for (uint16_t i = 0; i < len; i++) {
    crc ^= ((uint16_t)data[i] << 8);
    for (uint8_t j = 0; j < 8; j++) {
      if (crc & 0x8000) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc = (crc << 1);
      }
    }
  }
  return crc;
}

void VescParser::parseMessage(const twai_message_t &message,
                              VescTelemetry &telemetry) {
  if (!message.extd) {
    return;
  }

  uint8_t commandId = (message.identifier >> 8) & 0xFF;

  if (commandId != 9 && commandId != 14 && commandId != 15 && commandId != 16) {
    ESP_LOGD("VESC_CAN_RX", "Rx EID=0x%08lX (cmd=%d), DLC=%d | %02X %02X %02X %02X %02X %02X %02X %02X",
             (unsigned long)message.identifier, commandId, message.data_length_code,
             message.data[0], message.data[1], message.data[2], message.data[3],
             message.data[4], message.data[5], message.data[6], message.data[7]);
  }

  switch (commandId) {
  case 18: { // CAN_PACKET_PONG
    ESP_LOGW("VESC", "CAN_PACKET_PONG received from VESC ID %d! VESC IS RESPONDING TO CAN QUERIES!", message.data_length_code > 0 ? message.data[0] : 0);
    break;
  }
  case 5: { // CAN_PACKET_FILL_RX_BUFFER
    if (message.data_length_code < 1)
      break;
    int offset = message.data[0];
    int len = message.data_length_code - 1;
    for (int i = 0; i < len; i++) {
      if (offset + i < sizeof(s_rx_buffer)) {
        s_rx_buffer[offset + i] = message.data[1 + i];
      }
    }
    break;
  }
  case 7: { // CAN_PACKET_PROCESS_RX_BUFFER
    if (message.data_length_code < 6)
      break;

    // In PROCESS_RX_BUFFER frame:
    // data[0] = sender_id (VESC)
    // data[1] = send flag
    // data[2..3] = payload length
    // data[4..5] = CRC16
    uint16_t len = ((uint16_t)message.data[2] << 8) | message.data[3];
    uint16_t crc_expected = ((uint16_t)message.data[4] << 8) | message.data[5];
    uint16_t crc_actual = crc16_ccitt(s_rx_buffer, len);

    ESP_LOGD("VESC", "PROCESS_RX_BUFFER nhan duoc! len=%u, s_rx_buffer[0]=%d, crc_expected=0x%04X, crc_actual=0x%04X",
             len, s_rx_buffer[0], crc_expected, crc_actual);

    if (crc_actual != crc_expected) {
      ESP_LOGW("VESC",
               "CRC mismatch (actual: %04X, expected: %04X), drop buffer",
               crc_actual, crc_expected);
      break;
    }

    if (len > 0 && s_rx_buffer[0] == 4) { // COMM_GET_VALUES
      if (len > 53) {
        telemetry.fault_code = s_rx_buffer[53];
        if (telemetry.fault_code != 0) {
          ESP_LOGW("VESC", "Active fault code detected via COMM_GET_VALUES: %u", telemetry.fault_code);
        }
      } else {
        telemetry.fault_code = 0;
      }
    } else if (len > 0 && s_rx_buffer[0] == 50) { // COMM_GET_VALUES_SELECTIVE
      if (len >= 6) {
        telemetry.fault_code = s_rx_buffer[5];
        if (telemetry.fault_code != 0) {
          ESP_LOGW("VESC", "Selective Fault Code via RX buffer: %u", telemetry.fault_code);
        }
      }
    }
    break;
  }
  case 8: { // CAN_PACKET_PROCESS_SHORT_BUFFER
    if (message.data_length_code >= 3) {
      uint8_t echoCmd = message.data[2];
      ESP_LOGD("VESC", "CAN_PACKET_PROCESS_SHORT_BUFFER nhan duoc! DLC=%d, echoCmd=%d", message.data_length_code, echoCmd);
      if (echoCmd == 50 && message.data_length_code >= 8) {
        telemetry.fault_code = message.data[7];
        ESP_LOGW("VESC", "Selective Fault Code received via SHORT_BUFFER: %u", telemetry.fault_code);
      } else if (echoCmd == 4 && message.data_length_code >= 4) {
        telemetry.fault_code = message.data[3];
        ESP_LOGW("VESC", "Fault Code received via SHORT_BUFFER (cmd 4): %u", telemetry.fault_code);
      }
    }
    break;
  }
  case 9: {
    if (message.data_length_code < 8)
      break;
    VescStatus1 s;
    s.erpm = be_int32(&message.data[0]);
    s.current_a = be_int16(&message.data[4]) / 10.0f;
    s.duty = be_int16(&message.data[6]) / 1000.0f;

    telemetry.rpm = (float)s.erpm / MOTOR_POLE_PAIRS;
    telemetry.motor_current = s.current_a;
    telemetry.duty = s.duty;

    // Fallback: estimate battery current from buck-stage duty when STATUS_4 is absent
    if (telemetry.input_current == 0.0f && s.duty > 0.0f) {
        telemetry.input_current = s.current_a * s.duty;
    }
    break;
  }
  case 14: {
    if (message.data_length_code < 8)
      break;
    telemetry.amp_hours = be_int32(&message.data[0]) / 10000.0f;
    break;
  }
  case 15: {
    if (message.data_length_code < 8)
      break;
    telemetry.watt_hours = be_int32(&message.data[0]) / 10000.0f;
    break;
  }
  case 16: {
    if (message.data_length_code < 8)
      break;
    float temp_fet = be_int16(&message.data[0]) / 10.0f;
    float temp_motor = be_int16(&message.data[2]) / 10.0f;
    float current_in = be_int16(&message.data[4]) / 10.0f;
    float pid_pos = be_int16(&message.data[6]) / 50.0f;

    telemetry.temp_fet = temp_fet;
    telemetry.temp_motor = temp_motor;
    telemetry.input_current = current_in;
    telemetry.pid_pos = pid_pos;
    break;
  }
  case 27: {
    if (message.data_length_code < 6)
      break;
    VescStatus5 s;
    s.tacho = be_int32(&message.data[0]);
    s.input_voltage = be_int16(&message.data[4]) / 10.0f;

    telemetry.tacho = s.tacho;
    telemetry.input_voltage = s.input_voltage;

    if (message.data_length_code >= 7) {
      telemetry.fault_code = message.data[6];
      if (telemetry.fault_code != 0) {
        ESP_LOGW("VESC", "Active fault code detected in STATUS_5 frame: %u", telemetry.fault_code);
      }
    }
    static int64_t last_s5_log = 0;
    int64_t now_us = esp_timer_get_time();
    if (now_us - last_s5_log > 3000000) {
      last_s5_log = now_us;
      ESP_LOGD("VESC_STATUS5", "STATUS_5 DLC=%d, fault_byte=%d", message.data_length_code, message.data_length_code >= 7 ? message.data[6] : -1);
    }
    break;
  }
  case 58: {
    if (message.data_length_code < 8)
      break;
    VescStatus6 s;
    s.adc1 = be_int16(&message.data[0]) / 1000.0f;
    s.adc2 = be_int16(&message.data[2]) / 1000.0f;
    s.adc3 = be_int16(&message.data[4]) / 1000.0f;
    s.ppm = be_int16(&message.data[6]) / 1000.0f;
    telemetry.adc1 = s.adc1;
    break;
  }
  default:
    break;
  }
}
