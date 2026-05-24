#pragma once
#include <Arduino.h>

namespace BuzzerManager {
    extern bool enabled;

    void init(int pin);
    void tone(uint16_t freq, uint16_t duration);
    void playBeep(uint16_t freq = 1000, uint16_t duration = 200);
    void off();

    void playCoinSound();
    void playMarioVictory();
    void playMarioPipeSound();
    void playAlarmSound();      // 报警音（连续急促）
    void playWarningSound();     // 警告音（单次长鸣）
    void playNotificationSound(); // 通知音（轻快短促）
}
