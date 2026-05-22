#pragma once
#include <Arduino.h>

namespace SensorManager {
    float getTemperature();
    float getHumidity();
    bool hasMotion();
    bool isAvailable();
    void init();
    void update();
}