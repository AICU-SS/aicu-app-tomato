// MockTimeProvider.h — 可调速 ITimeProvider（C 模拟器平台实现）
// 关键：支持 --clock 60x 加速，让 25min 番茄钟在 25s 内跑完

#pragma once

#include <stdint.h>
#include "../shared/ITimeProvider.h"

namespace AICU {

class MockTimeProvider : public ITimeProvider {
public:
    MockTimeProvider();

    // 当前高精度时间戳（µs）
    // 内部用 gettimeofday 或 clock_gettime + 可调速倍率
    uint32_t nowMicros() override;

    uint16_t degradationThresholdMs() override { return _degradation_ms; }

    // ========== 模拟器专属 ==========
    // 设置倍率（1 = 实时，60 = 60x 加速）
    void setScale(float scale) { _scale = scale; }
    float getScale() const { return _scale; }

    // 手动制造降级（用于测试降级检测）
    void setJitterMs(uint32_t jitter_ms) { _jitter_ms = jitter_ms; }

private:
    float    _scale;          // 时间倍率
    uint32_t _jitter_ms;      // 模拟调度抖动（降级检测测试用）
    uint16_t _degradation_ms; // 降级阈值（默认 2ms）
    uint64_t _start_us;       // 模拟器启动时的真实时钟
};

} // namespace AICU
