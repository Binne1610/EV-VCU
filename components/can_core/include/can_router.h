#pragma once

#include "can_driver.h"

// Define callback type for CAN messages
typedef void (*CanFrameCallback)(const twai_message_t &message);

class CanRouter {
public:
  explicit CanRouter(CanDriver &can);

  void start();
  void registerVescCallback(CanFrameCallback cb);
  void registerBmsCallback(CanFrameCallback cb);
  
  esp_err_t transmit(const twai_message_t &message);

private:
  CanDriver &_can;
  CanFrameCallback _vesc_cb = nullptr;
  CanFrameCallback _bms_cb = nullptr;

  static void taskEntry(void *arg);
  void task();

  static void statusTaskEntry(void *arg);
  void statusTask();
  void printStatus();
};
