#pragma once

#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct
{
    int uart_num;
    int tx_pin;
    int rx_pin;
    int baud_rate;
} labview_comm_config_t;

#pragma pack(push, 1)
typedef struct
{
    int16_t pot_raw;
    double waveform_set_speed;
    double kp;
    double ki;
    double kd;
    double set_speed;
    double kp_current;
    double ki_current;
    double kd_current;
    double current_setpoint;
} labview_rx_t;

typedef struct
{
    float input_voltage;
    float output_voltage;
    int pot_value;
    int output_adc_raw;
    float rpm;
    float speed_pid_setpoint;
    float speed_pid_error;
    float speed_pid_integral;
    float speed_pid_derivative_rate;
    float speed_pid_output_raw;
    int speed_pid_output_pwm_final;
    float current_measured;
    float current_setpoint;
    float current_pid_error;
    float current_pid_integral;
    float current_pid_derivative_rate;
    float current_pid_output;
} labview_tx_t;
#pragma pack(pop)

void labview_comm_init(const labview_comm_config_t *config);
bool labview_comm_read(labview_rx_t *out_packet);
void labview_comm_send(const labview_tx_t *packet);

#ifdef __cplusplus
}
#endif
