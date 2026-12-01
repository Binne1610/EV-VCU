#pragma once

#include "hal/twai_types_deprecated.h"
#include "vesc_types.h"

class VescParser {
public:
  static void parseMessage(const twai_message_t &message,
                           VescTelemetry &telemetry);
};