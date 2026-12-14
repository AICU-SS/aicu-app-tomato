// DeviceClock.h — 固件独立时钟（重构版，依赖 ITimeProvider）
//
// 🔑 公版 vs 专属：DeviceClock 计时逻辑跨平台共用，时间源 + 降级阈值可替换
//
//   shared/DeviceClock      — tick() / 降级检测（公版）
//   c6/ArduinoTimeProvider  — micros() 平台实现 + degradation=2ms
//   linux/LinuxTimeProvider — clock_gettime() + 可选降级阈值

#pragma once

#include <stdint.h>
#include "ITimeProvider.h"

namespace AICU {

class DeviceClock {
public:
    DeviceClock(ITimeProvider* time_provider);

    // 从存储锚点恢复
    void begin(uint32_t saved_nvs_anchor);

    // ========== 快系统调用（1ms tick）==========
    uint32_t tickMs();

    // 当前 device_ts（只读）
    uint32_t nowMs() const { return _deviceTs; }

    // 快系统调用：降级检测
    bool isDegraded() const;
    uint32_t actualIntervalUs() const { return _actualIntervalUs; }

private:
    ITimeProvider* _time;       // 🔑 抽象时间源
    uint32_t _deviceTs;         // 设备时钟（ms）
    uint32_t _lastTickMicros;   // 上一次 tick 的高精度时间
    uint32_t _actualIntervalUs; // 最近一次 tick 实际间隔
};

} // namespace AICU
