#include "BuzzerManager.h"

#define BUZZER_CHANNEL 0

int buzzerPin = 19;

void BuzzerManager::init(int pin) {
    buzzerPin = pin;
    ledcAttach(buzzerPin, 5000, 8);
    off();
}

void BuzzerManager::tone(uint16_t freq, uint16_t duration) {
    ledcWriteTone(BUZZER_CHANNEL, freq);
    delay(duration);
    ledcWriteTone(BUZZER_CHANNEL, 0);
}

void BuzzerManager::off() {
    ledcWriteTone(BUZZER_CHANNEL, 0);
}

void BuzzerManager::playHelloSound() {
    int notes[] = {523, 659, 659, 698, 659, 622, 523};
    int durations[] = {200, 100, 100, 200, 100, 100, 200};
    for(int i = 0; i < 7; i++) {
        tone(notes[i], durations[i]);
        delay(30);
    }
}

void BuzzerManager::playBeep() {
    tone(800, 100);
}
