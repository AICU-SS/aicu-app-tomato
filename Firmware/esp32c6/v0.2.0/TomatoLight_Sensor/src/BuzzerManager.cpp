#include "BuzzerManager.h"
#include "Config.h"

namespace BuzzerManager {
    bool initialized = false;
    const int BUZZER_CHANNEL = 0;

    bool init() {
        if (!Config::buzzer.enabled) {
            initialized = false;
            return false;
        }

        ledcAttachPin(Config::buzzer.pin, BUZZER_CHANNEL);
        ledcSetup(BUZZER_CHANNEL, 5000, 8);
        turnOff();
        initialized = true;

        if (Config::system.debugMode) {
            Serial.println("Buzzer Manager initialized");
        }
        return true;
    }

    void playHelloSound() {
        if (!initialized || !Config::buzzer.enabled) return;
        
        int notes[] = {523, 659, 659, 698, 659, 622, 523};
        int durations[] = {200, 100, 100, 200, 100, 100, 200};
        
        for (int i = 0; i < 7; i++) {
            ledcWriteTone(BUZZER_CHANNEL, notes[i]);
            delay(durations[i]);
            ledcWriteTone(BUZZER_CHANNEL, 0);
            delay(30);
        }
    }

    void playBeep() {
        if (!initialized || !Config::buzzer.enabled) return;
        ledcWriteTone(BUZZER_CHANNEL, 800);
        delay(100);
        ledcWriteTone(BUZZER_CHANNEL, 0);
    }

    void playTone(uint16_t freq, uint16_t duration) {
        if (!initialized || !Config::buzzer.enabled) return;
        ledcWriteTone(BUZZER_CHANNEL, freq);
        delay(duration);
        ledcWriteTone(BUZZER_CHANNEL, 0);
    }

    void turnOff() {
        ledcWriteTone(BUZZER_CHANNEL, 0);
    }
}