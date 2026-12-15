// DeviceClock.cpp — 跨平台独立时钟实现

#include "DeviceClock.h"
#include <cstdio>

namespace AICU {

DeviceClock::DeviceClock(ITimeProvider* time_provider)
    : _time(time_provider)
    , _deviceTs(0)
    , _lastTickMicros(0)
    , _actualIntervalUs(0) {}

void DeviceClock::begin(uint32_t saved_nvs_anchor) {
    _deviceTs = saved_nvs_anchor;
    if (_time) _lastTickMicros = _time->nowMicros();
    printf("[DeviceClock] started at device_ts=%lu\n", (unsigned long)_deviceTs);
}

uint32_t DeviceClock::tickMs() {
    if (!_time) return _deviceTs++;
    uint32_t now_us = _time->nowMicros();
    uint32_t diff = now_us - _lastTickMicros;
    _actualIntervalUs = diff;
    _lastTickMicros = now_us;
    _deviceTs++;
    return _deviceTs;
}

bool DeviceClock::isDegraded() const {
    if (!_time) return false;
    return _actualIntervalUs > (_time->degradationThresholdMs() * 1000);
}

} // namespace AICU
