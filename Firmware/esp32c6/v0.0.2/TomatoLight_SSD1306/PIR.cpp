#include "PIR.h"

PIR::PIR(int pin) {
    this->pin = pin;
    motionDetected = false;
    lastState = LOW;
    lastTriggerTime = 0;
    lastStateChange = 0;
}

bool PIR::init() {
    pinMode(pin, INPUT);
    delay(500);
    Serial.println("PIR sensor initialized on pin " + String(pin));
    return true;
}

bool PIR::read() {
    return digitalRead(pin) == HIGH;
}

void PIR::update() {
    unsigned long now = millis();
    bool currentState = read();
    
    if (currentState != lastState) {
        lastStateChange = now;
        lastState = currentState;
    }
    
    if (now - lastStateChange >= PIR_DELAY_MS) {
        if (currentState == HIGH && !motionDetected) {
            motionDetected = true;
            lastTriggerTime = now;
            Serial.println("PIR: Motion detected!");
        } else if (currentState == LOW && motionDetected) {
            if (now - lastTriggerTime >= PIR_COOLDOWN_MS) {
                motionDetected = false;
                Serial.println("PIR: Motion ended");
            }
        }
    }
}