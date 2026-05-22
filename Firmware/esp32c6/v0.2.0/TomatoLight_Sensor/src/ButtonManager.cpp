#include "ButtonManager.h"

namespace ButtonManager {
    bool buttonPressed = false;
    bool longPressDetected = false;
    unsigned long lastButtonTime = 0;
    const unsigned long LONG_PRESS_THRESHOLD = 5000;
    const int BUTTON_PIN = 9;

    void init() {
        pinMode(BUTTON_PIN, INPUT_PULLUP);
        buttonPressed = false;
        longPressDetected = false;
    }

    void update() {
        int btn = digitalRead(BUTTON_PIN);
        
        if (btn == LOW) {
            if (!buttonPressed) {
                buttonPressed = true;
                lastButtonTime = millis();
                longPressDetected = false;
            } else if (!longPressDetected && millis() - lastButtonTime >= LONG_PRESS_THRESHOLD) {
                longPressDetected = true;
            }
        } else {
            buttonPressed = false;
        }
    }

    bool isPressed() {
        return buttonPressed;
    }

    bool hasLongPress() {
        return longPressDetected;
    }

    void resetLongPress() {
        longPressDetected = false;
    }
}