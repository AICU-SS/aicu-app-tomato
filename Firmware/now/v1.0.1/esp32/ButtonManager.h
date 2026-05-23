#pragma once

namespace ButtonManager {
    extern bool buttonPressed;
    extern unsigned long buttonPressStartTime;
    extern int buttonPin;
    extern int currentButtonState;
    extern int lastButtonState;
    extern unsigned long lastDebounceTime;

    void init(int pin);
    void update();
}
