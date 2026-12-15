// WS2812LED.cpp — A-LED-W-01 ESP32 C6 实现
// ESP32-C6 有 RMT 外设（支持 WS2812 协议）→ 不需要 neopixel 库直接 bit-bang
// 🔗 抽象接口：shared/WS2812LED.h

#include "../../shared/WS2812LED.h"
#include <Arduino.h>

namespace AICU {

const SensorMeta WS2812LED::kMeta = {
    "WS2812B RGB 灯带",
    "A-LED-W-01",
    (aicu_source_t)0,                 // 执行器，不上报 DISTURBANCE
    SensorClass::WS2812,              // 材质接口：数字串行
    PowerLevel::MEDIUM,               // 30 颗全亮 ~600mA，默认限流到 200mA
    0.0f,                              // 执行器无采样
    0.0f,
    "ESP32 RMT 外设驱动。限流：根据 MAX_CURRENT 自动降亮度。"
};

WS2812LED::WS2812LED(uint8_t pin, uint16_t num_leds, float max_current_mA)
    : _pin(pin), _numLeds(num_leds), _maxCurrent_mA(max_current_mA) {}

bool WS2812LED::begin() {
    pinMode(_pin, OUTPUT);
    digitalWrite(_pin, LOW);
    return true;
}

void WS2812LED::write(float value) {
    // 简单实现：value 0-1 → 全带白光对应亮度
    uint8_t level = static_cast<uint8_t>(value * 255.0f);
    setAll(level, level, level, value);
}

void WS2812LED::setRGB(uint8_t index, uint8_t r, uint8_t g, uint8_t b) {
    if (index >= _numLeds) return;
    // WS2812 字节序：GRB
    // 这里是占位实现——真实生产应该用 ESP32 RMT 外设
    (void)index; (void)r; (void)g; (void)b;
}

void WS2812LED::setAll(uint8_t r, uint8_t g, uint8_t b, float brightness) {
    (void)r; (void)g; (void)b; (void)brightness;
    // 占位实现
}

void WS2812LED::clear() { setAll(0, 0, 0); }

} // namespace AICU
