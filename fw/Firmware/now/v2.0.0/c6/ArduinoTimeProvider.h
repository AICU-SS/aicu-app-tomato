// ArduinoTimeProvider.h — ESP32 C6/S3 的 ITimeProvider 实现（micros()）
// 🔑 专属层（平台实现）

#pragma once

#include "../../shared/ITimeProvider.h"
#include <Arduino.h>

namespace AICU {

class ArduinoTimeProvider : public ITimeProvider {
public:
    ArduinoTimeProvider(uint16_t degradation_threshold_ms = 2)
        : _degradationThresholdMs(degradation_threshold_ms) {}

    uint32_t nowMicros() override { return micros(); }
    uint16_t degradationThresholdMs() const override { return _degradationThresholdMs; }

private:
    uint16_t _degradationThresholdMs;
};

} // namespace AICU
