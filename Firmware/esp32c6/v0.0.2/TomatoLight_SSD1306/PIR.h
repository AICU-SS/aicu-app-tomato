#ifndef PIR_H
#define PIR_H

#include <Arduino.h>

#define PIR_DEFAULT_PIN 11
#define PIR_DELAY_MS 100
#define PIR_COOLDOWN_MS 2000

class PIR {
private:
    int pin;
    bool motionDetected;
    bool lastState;
    unsigned long lastTriggerTime;
    unsigned long lastStateChange;
    
public:
    PIR(int pin = PIR_DEFAULT_PIN);
    bool init();
    bool read();
    void update();
    bool hasMotion() { return motionDetected; }
    unsigned long getLastTriggerTime() { return lastTriggerTime; }
};

#endif