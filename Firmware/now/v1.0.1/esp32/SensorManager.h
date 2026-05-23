#pragma once
#include <Arduino.h>
#include "config.h"

class DHT11 {
private:
    int pin;
    float temperature;
    float humidity;
    unsigned long lastReadTime;
    bool available;
    bool forceRead;

    bool readRawData(uint8_t* data);

public:
    DHT11(int pin = DHT11_PIN);
    bool init();
    bool read();
    void update();
    void triggerRead() { forceRead = true; }
    float getTemperature() { return temperature; }
    float getHumidity() { return humidity; }
    bool isAvailable() { return available; }
};

class PIR {
private:
    int pin;
    bool motionDetected;
    bool lastState;
    unsigned long lastTriggerTime;
    unsigned long lastStateChange;

public:
    PIR(int pin = PIR_PIN);
    bool init();
    bool read();
    void update();
    bool hasMotion() { return motionDetected; }
    unsigned long getLastTriggerTime() { return lastTriggerTime; }
};

namespace SensorManager {
    extern DHT11* dht11;
    extern PIR* pir;

    void init(int dht11Pin, int pirPin);
    void update();
    void triggerDHT11Read();

    float getTemperature();
    float getHumidity();
    bool hasMotion();
    bool isDHT11Available();
}
