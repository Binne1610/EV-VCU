#pragma once

#include "driver/adc.h"
#include "driver/gpio.h"
#include "driver/uart.h"

// ── Phần cứng ──────────────────────────────────────────
#define ENCODER_PIN GPIO_NUM_32
#define ACS712_PIN GPIO_NUM_34
#define PWM_PIN GPIO_NUM_27         // PWM chính điều khiển motor
#define POT_PWM_OUTPUT_PIN GPIO_NUM_25   // Kênh PWM "biến trở" LabVIEW
#define PID_OUTPUT_PIN GPIO_NUM_27        // Giữ tương thích: PWM motor / SetSpeed / SetCurrent
#define PID_OUTPUT_PIN2 GPIO_NUM_23       // PWM riêng cho waveform / test
#define SLIDER_MODE_PWM_PIN PID_OUTPUT_PIN
#define WAVEFORM_MODE_PWM_PIN PID_OUTPUT_PIN2
#define POT_PIN GPIO_NUM_12
#define ANALOG_OUT_READ_PIN GPIO_NUM_35

#define PIN_RX GPIO_NUM_15                // Đảo khi nhận xong từ LabVIEW
#define PIN_TX GPIO_NUM_13                // Đảo khi gửi xong đến LabVIEW
#define TOGGLE_SPEED_PIN GPIO_NUM_14      // Đảo mỗi chu kỳ 50ms
#define TOGGLE_CURRENT_PIN GPIO_NUM_16    // Đảo mỗi chu kỳ 10ms

// ── Timer ──────────────────────────────────────────────
#define TIMER_DIVIDER 80
#define ALARM_TICKS 50000
#define TIMER_TOP_VALUE 50000
#define TIMER_RESOLUTION_S 1E-6
#define CURRENT_LOOP_DT_MS 10

// ── PWM ────────────────────────────────────────────────
#define PWM_FREQ 10000
#define PWM_RESOLUTION 10
#define PWM_MAX_VALUE ((1 << PWM_RESOLUTION) - 1)
#define PWM_MIN 300
#define PWM_MAX 1023.0
#define PWM_START_DUTY 0
#define PWM_INVERT 1
#define PWM_DEFAULT_DUTY_PERCENT 100

// ── Tốc độ ─────────────────────────────────────────────
#define NE_PULSES 90
#define MIN_RPM 10.0f
#define MAX_SPEED_RPM 750.0f
#define RPM_WINDOW_SIZE 5
#define SPEED_LOOP_RATIO 5
#define SPEED_PID_DT 0.05

// ── Task (Control) ─────────────────────────────────────
#define CONTROL_TASK_STACK 4096
#define CONTROL_TASK_PRIORITY 6

// ── Dòng điện ──────────────────────────────────────────
#define ACS712_ADC_CHANNEL ADC1_CHANNEL_6
#define ACS712_TASK_STACK 4096
#define ACS712_TASK_PRIORITY 5
#define ACS712_WINDOW_SAMPLES 2
#define ACS712_ADC_MAX 4095.0f
#define ACS712_VREF_MV 3300.0f
#define ACS712_SLOPE 0.013593f
#define ACS712_INTERCEPT -26.5940f
#define MAX_CURRENT_A 3.0f
#define CURRENT_PID_DT 0.01
#define CALIB_SAMPLES 2000

// ── Serial ─────────────────────────────────────────────
#define UART_NUM UART_NUM_0
#define UART_TX_PIN UART_PIN_NO_CHANGE
#define UART_RX_PIN UART_PIN_NO_CHANGE
#define BAUDRATE 115200
#define PID_DATA_SIZE 74
#define START_BYTE 'S'
