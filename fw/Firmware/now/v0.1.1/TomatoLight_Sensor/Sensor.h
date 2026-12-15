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

        unsigned long timeout = micros() + 100000; // 100ms timeout
        
        while(digitalRead(DHT11_PIN) == HIGH) {
            if(micros() > timeout) {
                Serial.println("DHT11 timeout 1");
                return;
            }
        }
        while(digitalRead(DHT11_PIN) == LOW) {
            if(micros() > timeout) {
                Serial.println("DHT11 timeout 2");
                return;
            }
        }
        while(digitalRead(DHT11_PIN) == HIGH) {
            if(micros() > timeout) {
                Serial.println("DHT11 timeout 3");
                return;
            }
        }

        uint8_t data[5] = {0, 0, 0, 0, 0};
        for(int i = 0; i < 5; i++) {
            for(int j = 7; j >= 0; j--) {
                while(digitalRead(DHT11_PIN) == LOW) {
                    if(micros() > timeout) {
                        Serial.println("DHT11 timeout 4");
                        return;
                    }
                }
                unsigned long startTime = micros();
                while(digitalRead(DHT11_PIN) == HIGH) {
                    if(micros() > timeout) {
                        Serial.println("DHT11 timeout 5");
                        return;
                    }
                }
                unsigned long duration = micros() - startTime;
                if(duration > 40) {
                    data[i] |= (1 << j);
                }
            }
        }

        if(data[0] + data[1] + data[2] + data[3] == data[4]) {
            humidity = data[0];
            temperature = data[2];
            Serial.print("Temp: "); Serial.print(temperature); Serial.println("C");
            Serial.print("Humid: "); Serial.print(humidity); Serial.println("%");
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
