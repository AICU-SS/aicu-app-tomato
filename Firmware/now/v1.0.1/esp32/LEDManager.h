#pragma once
#include <Adafruit_NeoPixel.h>

namespace LEDManager {
    // 常用颜色常量
    extern Adafruit_NeoPixel* strip;
    extern bool initialized;
    extern unsigned long breathStartTime;
    extern bool breathActive;
    extern int numLeds;
    extern uint8_t focusR, focusG, focusB;
    extern uint8_t breakR, breakG, breakB;
    extern uint8_t brightness;
    extern bool alarmActive;  // 报警状态
    extern unsigned long alarmStartTime;  // 报警开始时间

    // 颜色常量
    static const uint32_t COLOR_RED = 0xFF0000;
    static const uint32_t COLOR_BLUE = 0x0000FF;
    static const uint32_t COLOR_GREEN = 0x00FF00;
    static const uint32_t COLOR_YELLOW = 0xFFFF00;
    static const uint32_t COLOR_ORANGE = 0xFF8000;
    static const uint32_t COLOR_WHITE = 0xFFFFFF;

    void init(int pin, int leds);
    void update();
    void setColor(uint8_t r, uint8_t g, uint8_t b);
    void turnOff();
    void breatheStart();
    void breatheStop();
    void runDemo();
    void runMarquee(uint32_t color);
    void coinLightEffect();
    void setFocusColor(uint8_t r, uint8_t g, uint8_t b);
    void setBreakColor(uint8_t r, uint8_t g, uint8_t b);
    uint32_t getFocusColor();
    uint32_t getBreakColor();
    void startAlarm();
    void stopAlarm();
    void updateAlarm();
    void setWarningColor(uint32_t color);
    void setBreathingColor(uint32_t color);
}
