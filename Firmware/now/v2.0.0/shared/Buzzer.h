// Buzzer.h — A-BZR-D-01 PWM 无源蜂鸣器
// 功耗等级：LOW（无源 ~15mA 响，< 1mA 停）
// 接口材质：PWM
// 协议 source：无（执行器）
// ========================================================================

#pragma once

#include "ISensor.h"

namespace AICU {

class Buzzer : public IActuator {
public:
    Buzzer(uint8_t pin, uint16_t frequency_hz = 5000);

    bool begin() override;

    // 写入：0.0=停, 0.5=半响, 1.0=全响（不同强度）
    void write(float value) override;

    void beep(uint16_t duration_ms, float intensity = 1.0f);

    const SensorMeta& getMeta() const override { return kMeta; }

private:
    uint8_t  _pin;
    uint16_t _freqHz;

    static const SensorMeta kMeta;
};

} // namespace AICU
