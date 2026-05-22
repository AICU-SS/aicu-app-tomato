#pragma once
#include <Arduino.h>

namespace SensorManager {
    extern float temperature;
    extern float humidity;
    extern bool motionDetected;
    extern bool sensorAvailable;

    bool init();
    void update();
    float getTemperature();
    float getHumidity();
    bool hasMotion();
    bool isAvailable();
}