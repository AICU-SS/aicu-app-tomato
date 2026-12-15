#pragma once
#include <Arduino.h>

namespace PowerButtonManager {
    extern bool initialized;
    extern int powerButtonPin;
    extern unsigned long shutdownRequestTime;
    extern bool shutdownRequested;

    void init(int pin);
    void update();
    void shutdown();
    bool checkShutdownRequest();
}