// Buzzer.cpp — A-BZR-D-01 ESP32 C6 实现
// ESP32 C6 有 6 路 LEDC PWM → 用通道 0 驱动无源蜂鸣器
// 🔗 抽象接口：shared/Buzzer.h

#include "../../shared/Buzzer.h"
#include <Arduino.h>

namespace AICU {

const SensorMeta Buzzer::kMeta = {
    "PWM 无源蜂鸣器",
    "A-BZR-D-01",
    (aicu_source_t)0,                 // 执行器
    SensorClass::PWM,                  // 材质接口：PWM
    PowerLevel::LOW,                   // ~15mA 响，< 1mA 停
    0.0f,
    0.0f,
    "LEDC PWM 驱动，频率 5kHz。"
};

Buzzer::Buzzer(uint8_t pin, uint16_t frequency_hz)
    : _pin(pin), _freqHz(frequency_hz) {}

bool Buzzer::begin() {
    ledcAttach(_pin, _freqHz, 8);  // 8-bit 分辨率
    ledcWrite(_pin, 0);             // 初始静音
    return true;
}

void Buzzer::write(float value) {
    // 0.0 = 静音，0.5 = 半响，1.0 = 全响
    uint32_t duty = static_cast<uint32_t>(value * 255.0f);
    ledcWrite(_pin, duty);
}

void Buzzer::beep(uint16_t duration_ms, float intensity) {
    write(intensity);
    delay(duration_ms);
    write(0.0f);
}

} // namespace AICU
