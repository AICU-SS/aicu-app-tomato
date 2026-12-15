#pragma once

namespace BuzzerManager {
    void init(int pin);
    void tone(uint16_t freq, uint16_t duration);
    void off();
    void playHelloSound();
    void playBeep();
}
