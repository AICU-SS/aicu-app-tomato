#pragma once

namespace ButtonManager {
    extern bool buttonPressed;
    extern unsigned long buttonPressStartTime;

    void init(int pin);
    void update();
}
