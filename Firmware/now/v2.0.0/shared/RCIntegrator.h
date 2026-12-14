// RCIntegrator.h — AICU-SS v2.0.0 RC 膜电位积分器
//
// ========================================================================
// ⚠️ RC 积分在 Level 1 (C6 单核) 的实际角色 — 必须读这段！
// ========================================================================
//
// 这不是"模拟 LIF 神经元网络"。Level 1 固件里，每个 source 独立阈值检测，
// source 之间不耦合、不做突触加权、不做网络传播。
//
// RC 积分在这里的**实际作用**只有三个：
//
//   1. **带时间常数的低通滤波** — 传感器原始读数（比如 PIR 的
//      数字信号偶尔抖 HIGH、MIC 偶尔有 10ms 短脉冲）不应每次都触发
//      DISTURBANCE。RC 把短脉冲过滤掉，只响应持续输入。
//
//   2. **Leaky 冷却** — 传感器恢复正常后，膜电位 v 以 100ms 时间常数
//      自动衰减到 0。比"触发后等固定 5s"更自然：如果传感器只抖了
//      一下，v 快速回落；如果持续干扰，v 持续维持。
//
//   3. **intensity 分级** — 归一化越界幅度 (v - thresh) / (1 - thresh)
//      给 HTML 侧 A/B/C 分档提供连续值，而不是只有"超阈值"的布尔。
//
// 为什么不用更简单的施密特滞回？
//   - 施密特（hi/lo 双阈值 + peak hold）效果等价，但会在 Level 2
//     （S3 双核、多 source 耦合）时需要重写回 RC 积分。
//   - RC 积分直接对齐 specs/aicu_neuron_interface.h 宪法级接口。
//   - 4 个 source × 1ms tick × 1 次 expf = CPU 开销 < 1%，不是瓶颈。
//
// 预期 Level 2/3 扩展：
//   - 多 source 突触耦合（PIR 触发 MIC source 权重提高）
//   - 可调 τ（不同硬件 / 不同场景用不同时间常数）
//   - 模拟突触可塑性（setthreshold per source 不再独立，而是权重）
//
// ========================================================================
//
// 设计（简化）：
//   - 每个 source 独立积分器（PIR / MIC / TOUCH / BUTTON）
//   - dt = 1ms（快系统 tick）
//   - RC 时间常数（默认 100ms）= 放电速度
//   - 输入 = 传感器原始读数（归一化 0.0-1.0）
//   - 输出 = 膜电位 v（0.0-1.0）
//   - 阈值比较：v > threshold → DISTURBANCE 事件
//
// 🔗 宪法接口：specs/aicu_neuron_interface.h（物理原型 = RC 积分器）
// 🔗 参考实现：aicu-ref/tarski（分立元件 LIF：V(t+dt)=V_ss+(V-V_ss)*exp(-dt/τ)）
// 🔗 教案：knowledge/C01-LIF生物原型.md + C02-时间总和与突触整合.md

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
