// WS2812LED.h — A-LED-W-01 WS2812B 三通道 RGB LED（数字串行）
// 功耗等级：MEDIUM（30 颗全亮白光 ~600mA，默认限流 30% → 180mA）
// 接口材质：数字单线（WS2812 协议，800kHz）
// 协议 source：无（执行器不上报 DISTURBANCE）
//
// ESP32 C6 实现：neopixel 库 / RMT 外设
// 全志 Linux 实现：SPI + LPD8806 兼容位序
// ========================================================================

#pragma once

#include "ISensor.h"

namespace AICU {

class WS2812LED : public IActuator {
public:
    WS2812LED(uint8_t pin, uint16_t num_leds, float max_current_mA = 200.0f);

    bool begin() override;

    // 写入：0.0-1.0 亮度比例（全带）
    void write(float value) override;

    // 分级控制（比 write(float) 更精确）
    void setRGB(uint8_t index, uint8_t r, uint8_t g, uint8_t b);
    void setAll(uint8_t r, uint8_t g, uint8_t b, float brightness = 1.0f);
    void clear();

    const SensorMeta& getMeta() const override { return kMeta; }

    uint16_t numLeds() const { return _numLeds; }

private:
    uint8_t  _pin;
    uint16_t _numLeds;
    float    _maxCurrent_mA;

    static const SensorMeta kMeta;
};

} // namespace AICU
