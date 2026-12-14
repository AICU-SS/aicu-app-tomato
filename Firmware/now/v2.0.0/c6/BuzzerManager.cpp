// BuzzerManager.cpp — 蜂鸣器驱动实现

#include "BuzzerManager.h"

namespace AICU {

int BuzzerManager::_pin = BUZZER_PIN;

void BuzzerManager::init(int pin) {
    _pin = pin;
    pinMode(_pin, OUTPUT);
    off();
}

void BuzzerManager::tone(uint16_t freq, uint16_t duration) {
    ::tone(_pin, freq, duration);
}

void BuzzerManager::playBeep(uint16_t freq, uint16_t duration) {
    ::tone(_pin, freq, duration);
}

void BuzzerManager::off() {
    noTone(_pin);
}

} // namespace AICU
