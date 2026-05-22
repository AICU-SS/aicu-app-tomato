#pragma once
#include <Arduino.h>

namespace ButtonManager {
    void init();
    void update();
    bool isPressed();
    bool hasLongPress();
    void resetLongPress();
}