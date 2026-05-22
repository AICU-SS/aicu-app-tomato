#pragma once
#include <Arduino.h>

namespace BuzzerManager {
    void init();
    void playBeep();
    void playTone(uint16_t freq, uint16_t duration);
    void playHelloSound();
}