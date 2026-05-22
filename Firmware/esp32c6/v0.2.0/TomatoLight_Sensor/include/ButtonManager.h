#pragma once
#include <Arduino.h>

namespace ButtonManager {
    extern bool buttonPressed;
    extern bool longPressDetected;

    void init();
    void update();
    bool isPressed();
    bool hasLongPress();
    void resetLongPress();
}