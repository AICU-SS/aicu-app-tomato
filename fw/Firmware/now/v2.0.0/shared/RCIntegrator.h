// RCIntegrator.h — AICU-SS v2.0.0 RC 膜电位积分器（重构版）
//
// ========================================================================
// ⚠️ RC 积分在 Level 1 (C6 单核) 的实际角色 + 蜕皮边界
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
//      自动衰减到 0。比"触发后等固定 5s"更自然。
//
//   3. **intensity 分级** — 归一化越界幅度 (v - thresh) / (1 - thresh)
//      给 HTML 侧 A/B/C 分档提供连续值。
//
// 🔑 **蜕皮边界**（公版契约锁死，实现可以换）：
//
//   公版契约（锁死）：tick() 遍历传感器 → integrate → 阈值检测 → sealDisturbance
//   专属实现（可换）：RC 积分 → 施密特滞回（真机实测 expf > 10% 时）
//   蜕皮信号：RC 积分实现（带 expf）→ 施密特滞回（零 expf，快 5x）
//
// ========================================================================
//
// 🔗 协议：specs/aicu_bus_protocol.h
// 🔗 抽象接口：shared/ISensor.h
// 🔗 教案：knowledge/C01-LIF生物原型.md + TM-05 §公版 vs 专属

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include <cmath>
#include <aicu_bus_protocol.h>
#include "ISensor.h"
#include "ConfigManager.h"
#include "EventSeal.h"

namespace AICU {

// 单个传感器的积分器状态（每个 ISensor 对应一个）
struct IntegratorState {
    float v;              // 当前膜电位（0.0-1.0）
    float rc_tau_ms;      // RC 时间常数（ms）
    bool  lastFired;      // 上一 tick 是否触发过越界（防连火）
    uint32_t lastFireTs;  // 上次越界的 device_ts（冷却用）
    bool  enabled;        // 是否启用（ARM 时 true，DISARM 时 false）
};

// 跨平台常量（不能 include c6/config.h！）
static constexpr uint32_t RC_FIRE_COOLDOWN_MS  = 5000;   // 5s 冷却
static constexpr float    RC_DEFAULT_TAU_MS     = 100.0f; // 默认时间常数

class RCIntegrator {
public:
    RCIntegrator();

    // 注册传感器数组（跨平台：main.ino / linux_main.cpp 传 ISensor*[]）
    void registerSensors(ISensor** sensors, uint16_t count);

    // 绑定 ConfigManager + EventSeal
    void begin(ConfigManager& config, EventSeal& seal);

    // ========== 快系统每个 tick 调用 ==========
    // 遍历已注册的所有 ISensor，调 sensor->read() → RC 积分 → 阈值检测
    // 触发 → sealDisturbance（EventSeal）
    // device_ts 由 DeviceClock 提供（独立时钟，HTML 对账锚点）
    void tick(uint32_t device_ts);

    // 查询当前膜电位（调试用）
    float getV(uint16_t sensor_index) const;

    // 启用/停用（SET_THRESHOLD / ARM / DISARM 指令会调）
    void enable(uint16_t sensor_index, bool on);

<<<<<<< HEAD
    // 2026-12-15 Phase 3：设置传感器 source 权重（多源融合加权）
    // 默认权重 1.0；硬件渠道通常 1.0，通信渠道通常 0.7
    void setSourceWeight(uint16_t sensor_index, float weight);

    // 查询当前权重（调试用）
    float getSourceWeight(uint16_t sensor_index) const;

=======
>>>>>>> origin/master
    uint16_t sensorCount() const { return _count; }

private:
    IntegratorState _states[8];  // 最多 8 个传感器
    ISensor*        _sensors[8]; // 已注册传感器（跨平台抽象）
<<<<<<< HEAD
    float           _weights[8]; // 2026-12-15 Phase 3：source 权重表
=======
>>>>>>> origin/master
    uint16_t        _count;      // 已注册数量
    ConfigManager*  _config;
    EventSeal*      _seal;

    float _dtFactor(float tau_ms, float dt_ms) const;
};

} // namespace AICU
