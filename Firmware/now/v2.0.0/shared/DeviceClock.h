// DeviceClock.h — AICU-SS v2.0.0 固件独立时钟
// 定位：与 Arduino millis() 解耦的 device_ts，快系统唯一时间锚点
// 设计：快系统任务每个 tick +1（ms），断电恢复时从 NVS 上次锚点继续
// 硬约束：HTML 只读 device_ts，不允许用本地时间覆盖

#pragma once

#include <Arduino.h>
#include "../c6/config.h"

namespace AICU {

class DeviceClock {
public:
    DeviceClock();

    // 从 NVS 锚点恢复 + 用 millis() 做启动时间补偿
    void begin(uint32_t saved_nvs_anchor);

    // ========== 快系统调用（1ms tick）==========
    // 快系统任务每个周期调一次，返回当前 device_ts
    uint32_t tickMs();

    // 当前 device_ts（只读）
    uint32_t nowMs() const { return _deviceTs; }

    // 快系统调用：记录实际 tick 间隔（用于降级检测）
    void recordActualIntervalUs(uint32_t interval_us) { _actualIntervalUs = interval_us; }
    uint32_t actualIntervalUs() const { return _actualIntervalUs; }

    // 降级检测：快系统 tick 间隔 > 阈值 ms → true
    bool isDegraded() const { return _actualIntervalUs > (DEGRADATION_THRESHOLD_MS * 1000); }

private:
    uint32_t _deviceTs;        // 设备时钟（ms）
    uint32_t _lastTickMicros;  // 上一次 tick 的 micros() 值
    uint32_t _actualIntervalUs;// 最近一次 tick 实际间隔
};

} // namespace AICU
