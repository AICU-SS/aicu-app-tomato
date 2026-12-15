// RCIntegrator.cpp — 跨平台 RC 积分器（读 ISensor*[] 数组）

#include "RCIntegrator.h"

namespace AICU {

RCIntegrator::RCIntegrator()
    : _count(0), _config(nullptr), _seal(nullptr) {
    memset(_states, 0, sizeof(_states));
    memset(_sensors, 0, sizeof(_sensors));
<<<<<<< HEAD
    for (int i = 0; i < 8; i++) _weights[i] = 1.0f;  // Phase 3: 默认全 1.0
=======
>>>>>>> origin/master
}

void RCIntegrator::registerSensors(ISensor** sensors, uint16_t count) {
    uint16_t n = (count > 8) ? 8 : count;
    for (uint16_t i = 0; i < n; i++) {
        _sensors[i] = sensors[i];
        _states[i].v = 0.0f;
        _states[i].rc_tau_ms = RC_DEFAULT_TAU_MS;
        _states[i].enabled = true;
<<<<<<< HEAD
        // Phase 3: 按 source_id 自动设默认权重
        // 硬件渠道 0x01-0x1F 默认 1.0，通信渠道 0x20-0x2F 默认 0.7
        uint8_t src = (uint8_t)sensors[i]->sourceId();
        _weights[i] = (src >= 0x20 && src <= 0x2F) ? 0.7f : 1.0f;
=======
>>>>>>> origin/master
    }
    _count = n;
}

void RCIntegrator::begin(ConfigManager& config, EventSeal& seal) {
    _config = &config;
    _seal = &seal;
    // 默认全部启用——ARM/DISARM 由 ConfigManager.setArmed() 控制
    for (uint16_t i = 0; i < _count; i++) {
        _states[i].enabled = true;
        // 🐛 shared: lastFireTs 初值 0 会把开机前 RC_FIRE_COOLDOWN_MS(5s) 误判为冷却中，
        // 导致真机与模拟器"开机头 5 秒持续 HIGH 也不触发"。用 0-冷却值做哨兵，
        // ts=0 时差值恰为 5000 ≥ 冷却阈值 → 首次触发不受阻；uint32 回绕后仍单调。
        _states[i].lastFireTs = 0u - RC_FIRE_COOLDOWN_MS;
    }
}

// ========== 核心：快系统 tick ==========
// 遍历已注册传感器 → read() → RC 积分 → 阈值检测 → sealDisturbance
// 耗时：4 个 sensor × (read() 2µs + expf 5µs) ≈ 28µs + seal 25µs = 53µs << 1ms

void RCIntegrator::tick(uint32_t device_ts) {
    if (!_config || !_seal) return;
    bool armed = _config->isArmed();
    if (!armed) return;  // DISARM → 整个积分器暂停（省电）

    // RC 公式参数（dt = 1ms，默认 tau = 100ms）
    // 直觉：decay=0.99 → 每秒衰减到 37% → 持续 HIGH 约 1s 到 0.63
    const float decay = _dtFactor(RC_DEFAULT_TAU_MS, 1.0f);  // 1ms tick
    const float gain  = 1.0f - decay;

    for (uint16_t i = 0; i < _count; i++) {
        if (!_states[i].enabled || !_sensors[i]) continue;

        // 1. 读传感器（快系统调用，必须 < 10µs）
        float raw = _sensors[i]->read();

<<<<<<< HEAD
        // 1.5 Phase 3: source 渠道加权（硬件 1.0 / 通信 0.7）
        raw *= _weights[i];

=======
>>>>>>> origin/master
        // 2. RC 积分（v = v*decay + raw*gain）
        _states[i].v = _states[i].v * decay + raw * gain;

        // 3. 阈值检测（从 ConfigManager 读动态阈值）
        float threshold = _config->getThreshold(_sensors[i]->sourceId());
        if (_states[i].v > threshold) {
            // 4. 冷却时间检查（防止同 source 连续触发）
            if ((device_ts - _states[i].lastFireTs) >= RC_FIRE_COOLDOWN_MS) {
                // 5. intensity 分级（越界相对幅度 0-1）
                float intensity = (_states[i].v - threshold) / (1.0f - threshold);
                if (intensity > 1.0f) intensity = 1.0f;

                // 6. 封印 DISTURBANCE（EventSeal.sealDisturbance → RAM fast path ~25µs）
                _seal->sealDisturbance(_sensors[i]->sourceId(), intensity, device_ts);

                _states[i].lastFireTs = device_ts;
                _states[i].lastFired = true;
            }
        } else {
            _states[i].lastFired = false;
        }
    }
}

float RCIntegrator::getV(uint16_t sensor_index) const {
    if (sensor_index >= _count) return 0.0f;
    return _states[sensor_index].v;
}

void RCIntegrator::enable(uint16_t sensor_index, bool on) {
    if (sensor_index >= _count) return;
    _states[sensor_index].enabled = on;
    if (!on) _states[sensor_index].v = 0.0f;  // 停用时膜电位归零
}

<<<<<<< HEAD
// Phase 3: source 权重设置（允许显式覆盖自动默认值）
void RCIntegrator::setSourceWeight(uint16_t sensor_index, float weight) {
    if (sensor_index >= _count) return;
    if (weight < 0.0f) weight = 0.0f;
    if (weight > 1.0f) weight = 1.0f;
    _weights[sensor_index] = weight;
}

float RCIntegrator::getSourceWeight(uint16_t sensor_index) const {
    if (sensor_index >= _count) return 0.0f;
    return _weights[sensor_index];
}

=======
>>>>>>> origin/master
float RCIntegrator::_dtFactor(float tau_ms, float dt_ms) const {
    // RC 低通滤波：v(t+dt) = v(t)*exp(-dt/τ) + input*(1-exp(-dt/τ))
    // dt=1ms, τ=100ms → decay≈0.99, gain≈0.01
    float rc_s = tau_ms / 1000.0f;
    float dt_s = dt_ms / 1000.0f;
    return expf(-dt_s / rc_s);
}

} // namespace AICU
