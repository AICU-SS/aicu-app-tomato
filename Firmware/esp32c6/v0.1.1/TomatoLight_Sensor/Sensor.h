#include <Arduino.h>

namespace Sensor {
    #define DHT11_PIN 21
    #define PIR_PIN 22

    float temperature = 0.0;
    float humidity = 0.0;
    bool motionDetected = false;
    bool lastMotionState = false;
    unsigned long lastMotionTime = 0;
    const unsigned long MOTION_TIMEOUT = 30000;

    void dht11Read() {
        pinMode(DHT11_PIN, OUTPUT);
        digitalWrite(DHT11_PIN, LOW);
        delay(18);
        digitalWrite(DHT11_PIN, HIGH);
        delayMicroseconds(40);
        pinMode(DHT11_PIN, INPUT);

        while(digitalRead(DHT11_PIN) == HIGH);
        while(digitalRead(DHT11_PIN) == LOW);
        while(digitalRead(DHT11_PIN) == HIGH);

        uint8_t data[5] = {0, 0, 0, 0, 0};
        for(int i = 0; i < 5; i++) {
            for(int j = 7; j >= 0; j--) {
                while(digitalRead(DHT11_PIN) == LOW);
                unsigned long startTime = micros();
                while(digitalRead(DHT11_PIN) == HIGH);
                unsigned long duration = micros() - startTime;
                if(duration > 40) {
                    data[i] |= (1 << j);
                }
            }
        }

        if(data[0] + data[1] + data[2] + data[3] == data[4]) {
            humidity = data[0];
            temperature = data[2];
        }
    }

    void pirInit() {
        pinMode(PIR_PIN, INPUT);
    }

    bool pirDetect() {
        motionDetected = digitalRead(PIR_PIN) == HIGH;
        if(motionDetected) {
            lastMotionTime = millis();
        }
        return motionDetected;
    }

    bool isMotionActive() {
        return (millis() - lastMotionTime) < MOTION_TIMEOUT;
    }

    void init() {
        pirInit();
        lastMotionTime = millis();
        Serial.println("Sensors initialized");
    }

    void update() {
        pirDetect();
    }

    float getTemperature() {
        return temperature;
    }

    float getHumidity() {
        return humidity;
    }

    bool hasMotion() {
        return motionDetected;
    }
}
