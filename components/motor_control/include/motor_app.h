#pragma once

#include "can_router.h"

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief Khởi tạo và chạy task điều khiển động cơ.
 *
 * Chứa logic khởi tạo throttle_control, vesc_motor_cmd,
 * và chạy một FreeRTOS task liên tục kiểm tra lỗi CAN (lockout)
 * cũng như cập nhật tay ga mỗi 20ms (50Hz).
 *
 * @param router Pointer tới CanRouter để VESC gửi lệnh CAN.
 * @param vesc_id ID của mạch VESC cần điều khiển.
 */
void motor_app_start(CanRouter *router, uint8_t vesc_id);

/**
 * @brief Tạm dừng luồng gửi lệnh CAN của ESP32.
 * Dùng để nhường đường cho VESC Tool cấu hình motor.
 */
void motor_app_set_suspended(bool suspend);

#ifdef __cplusplus
}
#endif
