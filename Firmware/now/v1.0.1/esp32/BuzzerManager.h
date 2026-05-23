#pragma once
#include <Arduino.h>

namespace BuzzerManager {
    extern bool enabled;

    void init(int pin);
    void tone(uint16_t freq, uint16_t duration);
    void off();

    void playCoinSound();
    void playMarioVictory();
    void playMarioPipeSound();
    void playBeep();
}
