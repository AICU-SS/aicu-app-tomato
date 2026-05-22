#ifndef DHT11_H
#define DHT11_H

#include <Arduino.h>

#define DHT11_DEFAULT_PIN 10
#define DHT11_SAMPLE_INTERVAL 3600000UL
#define DHT11_TIMEOUT 1000UL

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
    DHT11(int pin = DHT11_DEFAULT_PIN);
    bool init();
    bool read();
    void update();
    void triggerRead() { forceRead = true; }
    float getTemperature() { return temperature; }
    float getHumidity() { return humidity; }
    bool isAvailable() { return available; }
};

#endif