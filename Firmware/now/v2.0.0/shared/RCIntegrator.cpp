// RCIntegrator.cpp — RC 膜电位积分实现

#include "RCIntegrator.h"
#include <cmath>

namespace AICU {

RCIntegrator::RCIntegrator() {
    for (auto& s : _states) {
        s.v = 0.0f;
        s.rc_tau_ms = DEFAULT_RC_TAU_MS;
        s.lastFired = false;
        s.lastFireTs = 0;
        s.enabled = false;  // 默认关闭——ARM 后才开启
    }
}

void RCIntegrator::begin(ConfigManager& config, EventSeal& seal) {
    _config = &config;
    _seal = &seal;

    // 默认启用 PIR / MIC / TOUCH 三个 source
    _states[SRC_TOUCH].enabled = true;
    _states[SRC_MIC].enabled   = true;
    _states[SRC_PIR].enabled   = true;

    Serial.println("[RCIntegrator] begin: TOUCH/MIC/PIR enabled, RC_tau=100ms");
}

float RCIntegrator::_dtFactor(float tau_ms, float dt_ms) const {
    // RC 低通滤波公式（一阶）：
    //   v(t+dt) = v(t) * exp(-dt/τ) + input * (1 - exp(-dt/τ))
    //
    // 直觉：τ=100ms, dt=1ms → decay=0.99, gain=0.01
    //   - 如果 input 持续 HIGH: v 每次 +1%，约 1s 到 0.63（时间常数特性）
    //   - 如果 input 恢复 0:   v 每次衰减到 99%，约 1s 基本归零
    //   - 10ms 短脉冲:          v 涨 10 次 → ~10% → 掉 9 次 → 几乎归零（滤波效果）
    float rc_s = tau_ms / 1000.0f;
    float dt_s = dt_ms / 1000.0f;
    return expf(-dt_s / rc_s);
}

float RCIntegrator::integrate(aicu_source_t source, float raw_input, uint32_t dt_ms) {
    int idx = static_cast<int>(source);
    if (idx < 1 || idx > 7) return 0.0f;

    float decay = _dtFactor(_states[idx].rc_tau_ms, dt_ms);
    _states[idx].v = _states[idx].v * decay + raw_input * (1.0f - decay);
    if (_states[idx].v > 1.0f) _states[idx].v = 1.0f;
    if (_states[idx].v < 0.0f) _states[idx].v = 0.0f;
    return _states[idx].v;
}

float RCIntegrator::getV(aicu_source_t source) const {
    int idx = static_cast<int>(source);
    if (idx < 1 || idx > 7) return 0.0f;
    return _states[idx].v;
}

void RCIntegrator::enable(aicu_source_t source) {
    int idx = static_cast<int>(source);
    if (idx >= 1 && idx <= 7) _states[idx].enabled = true;
}

void RCIntegrator::disable(aicu_source_t source) {
    int idx = static_cast<int>(source);
    if (idx >= 1 && idx <= 7) {
        _states[idx].enabled = false;
        _states[idx].v = 0.0f;  // 关闭时清零膜电位
    }
}

void RCIntegrator::tick(const float* raw_readings, uint32_t device_ts) {
    if (!_config || !_seal) return;
    if (!_config->get().armed) return;  // DISARM 时整个积分器停摆

    for (int idx = 1; idx <= 7; idx++) {
        if (!_states[idx].enabled) continue;

        // 1. 积分
        float raw = raw_readings[idx] > 0.0f ? raw_readings[idx] : 0.0f;
        integrate(static_cast<aicu_source_t>(idx), raw, 1.0f);

        // 2. 阈值比较
        float thresh = _config->thresholdFor(static_cast<aicu_source_t>(idx));
        if (_states[idx].v > thresh) {
            // 冷却检查（防止连火）
            if (_states[idx].lastFired && (device_ts - _states[idx].lastFireTs) < FIRE_COOLDOWN_MS) {
                continue;  // 冷却中，跳过
            }

            // 3. 封印 DISTURBANCE 事件
            float intensity = (_states[idx].v - thresh) / (1.0f - thresh);  // 归一化越界幅度
            intensity = intensity < 0.0f ? 0.0f : (intensity > 1.0f ? 1.0f : intensity);

            _seal->sealDisturbance(static_cast<aicu_source_t>(idx), intensity, device_ts);

            _states[idx].lastFired = true;
            _states[idx].lastFireTs = device_ts;
            _states[idx].v = 0.0f;  // 触发后膜电位复位（LIF 行为）
        } else {
            _states[idx].lastFired = false;
        }
    }
}

} // namespace AICU
