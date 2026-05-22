#pragma once
#include <Adafruit_NeoPixel.h>

namespace LEDManager {
    extern Adafruit_NeoPixel* pixels;
    extern bool initialized;

    bool init();
    void update();
    void setColor(uint8_t r, uint8_t g, uint8_t b);
    void setBrightness(int brightness);
    void turnOff();
    void breathe(uint8_t r, uint8_t g, uint8_t b);
    void breatheStop();
    void clear();
}