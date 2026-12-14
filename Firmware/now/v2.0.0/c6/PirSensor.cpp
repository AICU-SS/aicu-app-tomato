// PirSensor.cpp — S-PIR-D-01 ESP32 C6 实现
// 🔗 抽象接口：shared/PirSensor.h

#include "../../shared/PirSensor.h"
#include <Arduino.h>

namespace AICU {

const SensorMeta PirSensor::kMeta = {
    "PIR 人体红外",
    "S-PIR-D-01",
    PIR,                              // 协议 source 枚举
    SensorClass::DIGITAL_GPIO,        // 材质接口：数字 GPIO
    PowerLevel::LOW,                  // 功耗：~65µA
    25.0f,                            // 典型采样：25Hz（PIR 慢）
    0.5f,                             // 默认阈值
    "数字 GPIO 低电平=有人。IRQ 触发 + 硬件消抖 ~2s。"
};

PirSensor::PirSensor(uint8_t pin)
    : _pin(pin), _triggered(false), _cb(nullptr) {}

bool PirSensor::begin() {
    pinMode(_pin, INPUT);
    attachInterrupt(digitalPinToInterrupt(_pin), _isr, CHANGE);
    return true;
}

// 快系统调用：必须 < 10µs
float PirSensor::read() {
    // 读硬件电平（PIR 高电平=有人）
    bool state = (digitalRead(_pin) == HIGH);
    // 有触发标志 → 上报，清标志
    if (_triggered) { _triggered = false; return 1.0f; }
    return state ? 1.0f : 0.0f;
}

void IRAM_ATTR PirSensor::_isr(void* arg) {
    auto* self = static_cast<PirSensor*>(arg);
    self->_triggered = true;
    if (self->_cb) self->_cb();
}

} // namespace AICU
