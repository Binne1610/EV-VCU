#pragma once

#include <cstdint>

struct VescStatus1 {
  int32_t erpm;
  float current_a;
  float duty;
};
struct VescStatus2 {
  float amp_hours;
  float amp_hours_charged;
};
struct VescStatus3 {
  float watt_hours;
  float watt_hours_charged;
};
struct VescStatus4 {
  float temp_fet;
  float temp_motor;
  float current_in;
  float pid_pos;
};
struct VescStatus5 {
  int32_t tacho;
  float input_voltage;
};
struct VescStatus6 {
  float adc1, adc2, adc3, ppm;
};

struct VescTelemetry {
  float rpm;
  float motor_current;
  float duty;
  float input_voltage;
  float input_current;
  float temp_motor;
  float temp_fet;
  float amp_hours;
  float watt_hours;
  float tacho;
  float pid_pos;
  float adc1;                 // Throttle voltage from STATUS6
  int64_t last_frame_time_us; // Thời gian nhận gói tin cuối cùng
  uint32_t frame_counter;     // Số lượng gói tin đã nhận
  uint8_t fault_code;         // Mã lỗi (lấy từ COMM_GET_VALUES)
  bool connected;
};

static constexpr int MOTOR_POLE_PAIRS = 15;

inline int32_t be_int32(const uint8_t *d) {
  return (int32_t)((d[0] << 24) | (d[1] << 16) | (d[2] << 8) | d[3]);
}

inline int16_t be_int16(const uint8_t *d) {
  return (int16_t)((d[0] << 8) | d[1]);
}
