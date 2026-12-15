#pragma once
#include <Arduino.h>

namespace DemoManager {
    extern bool isInDemoMode;
    extern int demoStep;
    extern unsigned long demoStartTime;

    void start();
    void reset();
}
