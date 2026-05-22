#pragma once
#include <Arduino.h>

namespace BuzzerManager {
    extern bool initialized;

    bool init();
    void playHelloSound();
    void playBeep();
    void playTone(uint16_t freq, uint16_t duration);
    void turnOff();
}