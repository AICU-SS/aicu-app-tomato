#pragma once
#include <Adafruit_NeoPixel.h>

namespace LEDManager {
    extern Adafruit_NeoPixel* strip;
    extern bool initialized;

    void init(int pin, int numLeds);
    void update();
    void breatheLED();
    void turnOff();
}
