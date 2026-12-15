// ITimeProvider.h — 时间源抽象接口
// 🔑 公版 vs 专属：DeviceClock 依赖此抽象，ArduinoTimeProvider/LinuxTimeProvider 是平台实现
//
//   ESP32 C6/S3 (Level 1/2) → ArduinoTimeProvider    // micros() 平台实现
//   全志 V853  (Level 3)    → LinuxTimeProvider      // clock_gettime() 平台实现

#pragma once

#include <stdint.h>

namespace AICU {

class ITimeProvider {
public:
    virtual ~ITimeProvider() = default;

    // 当前高精度时间戳（µs 单位）
    // Arduino: micros()  → ESP32 硬件定时器
    // Linux:   clock_gettime(CLOCK_MONOTONIC)
    virtual uint32_t nowMicros() = 0;

    // 降级检测阈值（ms）
    // ESP32 C6: 2ms（单核时间片隔离）
    // ESP32 S3: 可选（钉核后稳定）
    // Linux:    可选（进程隔离后稳定）
    virtual uint16_t degradationThresholdMs() = 0;
};

} // namespace AICU
