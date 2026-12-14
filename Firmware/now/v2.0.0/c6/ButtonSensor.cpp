// ButtonSensor.cpp — S-BTN-D-01 ESP32 C6 实现
// 🔗 抽象接口：shared/ButtonSensor.h

#include "../../shared/ButtonSensor.h"
#include <Arduino.h>

namespace AICU {

const SensorMeta ButtonSensor::kMeta = {
    "按键",
    "S-BTN-D-01",
    BUTTON,                           // 协议 source 枚举
    SensorClass::DIGITAL_GPIO,        // 材质接口：数字 GPIO
    PowerLevel::NANOWATT,             // INPUT_PULLUP + 按键 → 静态几乎为 0
    100.0f,                           // 100Hz 扫描
    0.5f,
    "INPUT_PULLUP，按下=低电平。硬件级消抖 20ms。"
};

ButtonSensor::ButtonSensor(uint8_t pin, uint32_t debounce_ms)
    : _pin(pin), _debounce_ms(debounce_ms)
    , _stable_state(HIGH), _last_change_ms(0), _press_start_ms(0) {}

bool ButtonSensor::begin() {
    pinMode(_pin, INPUT_PULLUP);
    _stable_state = digitalRead(_pin);
    return true;
}

// 快系统调用
float ButtonSensor::read() {
    int raw = digitalRead(_pin);
    uint32_t now = millis();

    if (raw != _stable_state) {
        if ((now - _last_change_ms) > _debounce_ms) {
            _stable_state = raw;
            _last_change_ms = now;
            if (_stable_state == LOW) _press_start_ms = now;
            else                      _press_start_ms = 0;
        }
    }

    return (_stable_state == LOW) ? 1.0f : 0.0f;
}

bool ButtonSensor::isPressed() const { return _stable_state == LOW; }

bool ButtonSensor::isLongPressed(uint32_t hold_ms) const {
    if (_stable_state != LOW || _press_start_ms == 0) return false;
    return (millis() - _press_start_ms) >= hold_ms;
}

} // namespace AICU
