// BuzzerManager.h — AICU-SS v2.0.0 蜂鸣器驱动（直接搬自 v1.0.1）
// 定位：纯硬件层。tone/noTone 封装。不含业务语义。

#pragma once
#include <Arduino.h>

namespace AICU {

class BuzzerManager {
public:
    static void init(int pin);
    static void tone(uint16_t freq, uint16_t duration);
    static void playBeep(uint16_t freq = 1000, uint16_t duration = 200);
    static void off();

private:
    static int _pin;
};

} // namespace AICU

// 向后兼容（如果其他地方用老命名空间）
using namespace AICU;
