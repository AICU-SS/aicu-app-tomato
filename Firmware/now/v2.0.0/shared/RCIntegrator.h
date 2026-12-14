// RCIntegrator.h — AICU-SS v2.0.0 RC 膜电位积分器
// 定位：模拟 LIF（Leaky Integrate-and-Fire）神经元的基础
// 设计：
//   - 每个 source 独立积分器（PIR / MIC / TOUCH / BUTTON）
//   - dt = 1ms（快系统 tick）
//   - RC 时间常数（默认 100ms）= 放电速度
//   - 输入 = 传感器原始读数（归一化 0.0-1.0）
//   - 输出 = 膜电位 v（0.0-1.0）
//   - 阈值比较：v > threshold → DISTURBANCE 事件
//
// 🔗 参考：aicu-ref-tarski（分立元件 LIF 实现）

#pragma once

#include <Arduino.h>
#include <cmath>
#include "../c6/config.h"
#include "../../../aicu-ss/specs/aicu_bus_protocol.h"
#include "ConfigManager.h"
#include "EventSeal.h"

namespace AICU {

// 单个 source 的积分器状态
struct IntegratorState {
    float v;              // 当前膜电位（0.0-1.0）
    float rc_tau_ms;      // RC 时间常数（ms）
    bool  lastFired;      // 上一 tick 是否触发过越界（防止连火）
    uint32_t lastFireTs;  // 上次越界的 device_ts（冷却时间用）
    bool  enabled;        // 是否启用
};

class RCIntegrator {
public:
    RCIntegrator();

    // 初始化（4 个 source 默认启用）
    void begin(ConfigManager& config, EventSeal& seal);

    // ========== 快系统每个 tick 调用 ==========
    // 对每个 enabled 的 source 做积分 + 阈值检测
    // raw_readings: 各 source 的原始归一化读数（0.0-1.0），长度 8
    void tick(const float* raw_readings, uint32_t device_ts);

    // 手动触发某 source 的积分（调试用）
    float integrate(aicu_source_t source, float raw_input, uint32_t dt_ms);

    // 查询当前膜电位
    float getV(aicu_source_t source) const;

    // 设置/启用某 source（SET_THRESHOLD 指令会启用该 source）
    void enable(aicu_source_t source);
    void disable(aicu_source_t source);

    // ========== 参数 ==========
    // 冷却时间（ms）：同 source 越界后至少等多久才能再次触发
    static constexpr uint32_t FIRE_COOLDOWN_MS = 5000;  // 5s 冷却
    // 默认 RC 时间常数（ms）
    static constexpr float DEFAULT_RC_TAU_MS = 100.0f;

private:
    IntegratorState _states[8];  // 8 个 source slot（index = source_id）
    ConfigManager*  _config;
    EventSeal*      _seal;

    float _dtFactor(float tau_ms, float dt_ms) const;
};

} // namespace AICU
