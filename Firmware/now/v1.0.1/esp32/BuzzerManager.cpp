#include "BuzzerManager.h"

#define BUZZER_CHANNEL 0

int buzzerPin = 19;
int buzzerFreq = 5000;

bool BuzzerManager::enabled = true;

void BuzzerManager::init(int pin) {
    buzzerPin = pin;
    ledcAttach(buzzerPin, buzzerFreq, 8);
    off();
}

void BuzzerManager::tone(uint16_t freq, uint16_t duration) {
    if (!enabled) return;
    ledcWriteTone(BUZZER_CHANNEL, freq);
    delay(duration);
    ledcWriteTone(BUZZER_CHANNEL, 0);
}

void BuzzerManager::off() {
    ledcWriteTone(BUZZER_CHANNEL, 0);
}

void BuzzerManager::playCoinSound() {
    if (!enabled) return;
    tone(800, 100);
    delay(50);
    tone(1000, 150);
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
        tone(notes[i], durations[i]);
        delay(30);
    }
    off();
}

void BuzzerManager::playMarioPipeSound() {
    if (!enabled) return;

    for (int i = 0; i < 5; i++) {
        tone(800 - i * 100, 100);
        delay(50);
    }
    tone(1200, 50);
    tone(1000, 50);
    tone(800, 100);
    off();
}

void BuzzerManager::playBeep() {
    if (!enabled) return;
    tone(800, 100);
}
