// DeviceClock.cpp — 固件独立时钟实现

#include "DeviceClock.h"
#include "../c6/config.h"

namespace AICU {

DeviceClock::DeviceClock()
    : _deviceTs(0)
    , _lastTickMicros(0)
    , _actualIntervalUs(0) {}

void DeviceClock::begin(uint32_t saved_nvs_anchor) {
    _deviceTs = saved_nvs_anchor;  // 从 NVS 恢复
    _lastTickMicros = micros();
    Serial.printf("[DeviceClock] started at device_ts=%lu (saved anchor)\n",
                  (unsigned long)_deviceTs);
}

uint32_t DeviceClock::tickMs() {
    uint32_t now_us = micros();
    uint32_t diff = now_us - _lastTickMicros;
    _actualIntervalUs = diff;
    _lastTickMicros = now_us;
    _deviceTs++;  // 每 tick 固定 +1ms（即使实际有抖动）
    return _deviceTs;
}

} // namespace AICU
