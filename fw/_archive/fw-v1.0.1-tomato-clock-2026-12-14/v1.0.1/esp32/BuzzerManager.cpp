#include "BuzzerManager.h"

int buzzerPin = 19;
bool BuzzerManager::enabled = true;

void BuzzerManager::init(int pin) {
    buzzerPin = pin;
    pinMode(buzzerPin, OUTPUT);
    off();
}

void BuzzerManager::tone(uint16_t freq, uint16_t duration) {
    if (!enabled) return;
    ::tone(buzzerPin, freq, duration);
}

void BuzzerManager::off() {
    noTone(buzzerPin);
}

void BuzzerManager::playCoinSound() {
    if (!enabled) return;
    ::tone(buzzerPin, 800, 100);
    delay(150);
    ::tone(buzzerPin, 1000, 150);
    delay(150);
    off();
}

void BuzzerManager::playMarioVictory() {
    if (!enabled) return;

    const int notes[] = {
        523, 659, 784, 1047, 1319, 1568, 1047, 784,
        659, 523, 659, 784, 1047, 1319, 1568, 1047,
        784, 659, 784, 1047, 1319
    };
    const int durations[] = {
        150, 150, 150, 150, 300, 300, 150, 150,
        150, 150, 150, 150, 150, 150, 300, 150,
        150, 150, 150, 150, 300
    };

    for (size_t i = 0; i < sizeof(notes) / sizeof(notes[0]); i++) {
        ::tone(buzzerPin, notes[i], durations[i]);
        delay(durations[i] + 30);
    }
    off();
}

void BuzzerManager::playMarioPipeSound() {
    if (!enabled) return;

    for (int i = 0; i < 5; i++) {
        ::tone(buzzerPin, 800 - i * 100, 100);
        delay(150);
    }
    ::tone(buzzerPin, 1200, 50);
    delay(100);
    ::tone(buzzerPin, 1000, 50);
    delay(100);
    ::tone(buzzerPin, 800, 100);
    delay(150);
    off();
}

void BuzzerManager::playBeep(uint16_t freq, uint16_t duration) {
    if (!enabled) return;
    ::tone(buzzerPin, freq, duration);
}

void BuzzerManager::playAlarmSound() {
    if (!enabled) return;
    // 急促的报警音
    for (int i = 0; i < 3; i++) {
        ::tone(buzzerPin, 1000, 100);
        delay(200);
    }
    off();
}

void BuzzerManager::playWarningSound() {
    if (!enabled) return;
    // 单次长鸣警告
    ::tone(buzzerPin, 800, 500);
    delay(500);
    off();
}

void BuzzerManager::playNotificationSound() {
    if (!enabled) return;
    // 轻快短促的通知音
    ::tone(buzzerPin, 1000, 100);
    delay(150);
    ::tone(buzzerPin, 1500, 150);
    delay(200);
    off();
}
