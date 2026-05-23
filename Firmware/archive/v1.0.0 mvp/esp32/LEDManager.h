#pragma once
#include <Adafruit_NeoPixel.h>

namespace LEDManager {
    extern Adafruit_NeoPixel* strip;
    extern bool initialized;
    extern unsigned long breathStartTime;
    extern bool breathActive;

    void init(int pin, int leds);
    void update();
    void setColor(uint8_t r, uint8_t g, uint8_t b);
    void turnOff();
    void breatheStart();
    void breatheStop();
    void runDemo();
    void runMarquee(uint32_t color);
}
