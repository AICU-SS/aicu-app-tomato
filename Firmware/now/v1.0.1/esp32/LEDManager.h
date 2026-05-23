#pragma once
#include <Adafruit_NeoPixel.h>

namespace LEDManager {
    extern Adafruit_NeoPixel* strip;
    extern bool initialized;
    extern unsigned long breathStartTime;
    extern bool breathActive;
    extern int numLeds;
    extern uint8_t focusR, focusG, focusB;
    extern uint8_t breakR, breakG, breakB;
    extern uint8_t brightness;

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
}
