#include "SensorManager.h"

DHT11* SensorManager::dht11 = nullptr;
PIR* SensorManager::pir = nullptr;

DHT11::DHT11(int pin) : pin(pin), temperature(0), humidity(0),
    lastReadTime(0), available(false), forceRead(false) {}

bool DHT11::init() {
    pinMode(pin, INPUT);
    available = false;
    return true;
}

bool DHT11::readRawData(uint8_t* data) {
    uint8_t currBit = 0;
    uint8_t cmpBit = 0;
    uint8_t mask = 0;
    unsigned long timeout = micros() + DHT11_TIMEOUT;

    delayMicroseconds(40);

    if (digitalRead(pin) != LOW) {
        return false;
    }
    delayMicroseconds(80);
    if (digitalRead(pin) != HIGH) {
        return false;
    }
    delayMicroseconds(40);

    for (int i = 0; i < 40; i++) {
        while (digitalRead(pin) == LOW && micros() < timeout) {}
        delayMicroseconds(30);
        currBit = digitalRead(pin);
        while (digitalRead(pin) == HIGH && micros() < timeout) {}
        cmpBit = digitalRead(pin);
        mask = currBit ? (mask << 1) | 1 : mask << 1;
        if (cmpBit == 0) break;
    }

    timeout = micros() + DHT11_TIMEOUT;
    while (digitalRead(pin) == LOW && micros() < timeout) {}

    data[0] = mask;
    return true;
}

bool DHT11::read() {
    uint8_t data[5] = {0};

    if (!readRawData(data)) {
        available = false;
        return false;
    }

    if (data[4] == ((data[0] + data[1] + data[2] + data[3]) & 0xFF)) {
        humidity = data[0] + data[1] * 0.1;
        temperature = data[2] + data[3] * 0.1;
        available = true;
        lastReadTime = millis();
        return true;
    }

    available = false;
    return false;
}

void DHT11::update() {
    unsigned long now = millis();

    if (forceRead || (now - lastReadTime >= DHT11_SAMPLE_INTERVAL)) {
        read();
        forceRead = false;
    }
}

PIR::PIR(int pin) : pin(pin), motionDetected(false), lastState(false),
    lastTriggerTime(0), lastStateChange(0) {}

bool PIR::init() {
    pinMode(pin, INPUT);
    motionDetected = false;
    lastState = digitalRead(pin);
    return true;
}

bool PIR::read() {
    return digitalRead(pin) == HIGH;
}

void PIR::update() {
    bool currentState = read();
    unsigned long now = millis();

    if (currentState != lastState) {
        lastStateChange = now;
        lastState = currentState;
    }

    if (currentState && (now - lastTriggerTime) > PIR_COOLDOWN_MS) {
        motionDetected = true;
        lastTriggerTime = now;
    } else if (!currentState) {
        motionDetected = false;
    }
}

void SensorManager::init(int dht11Pin, int pirPin) {
    dht11 = new DHT11(dht11Pin);
    pir = new PIR(pirPin);
    dht11->init();
    pir->init();
}

void SensorManager::update() {
    if (dht11) dht11->update();
    if (pir) pir->update();
}

void SensorManager::triggerDHT11Read() {
    if (dht11) dht11->triggerRead();
}

float SensorManager::getTemperature() {
    return dht11 ? dht11->getTemperature() : 0;
}

float SensorManager::getHumidity() {
    return dht11 ? dht11->getHumidity() : 0;
}

bool SensorManager::hasMotion() {
    return pir ? pir->hasMotion() : false;
}

bool SensorManager::isDHT11Available() {
    return dht11 ? dht11->isAvailable() : false;
}
