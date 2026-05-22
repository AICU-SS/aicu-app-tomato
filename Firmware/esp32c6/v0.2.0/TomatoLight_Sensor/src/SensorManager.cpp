#include "SensorManager.h"
#include "Config.h"

namespace SensorManager {
    float temperature = 0.0;
    float humidity = 0.0;
    bool motionDetected = false;
    bool sensorAvailable = false;
    bool dht11Available = false;
    bool pirAvailable = false;
    unsigned long lastDht11ReadTime = 0;

    bool dht11Read() {
        if (!Config::sensor.enabled) return false;
        
        pinMode(Config::sensor.dht11Pin, OUTPUT);
        digitalWrite(Config::sensor.dht11Pin, LOW);
        delay(18);
        digitalWrite(Config::sensor.dht11Pin, HIGH);
        delayMicroseconds(40);
        pinMode(Config::sensor.dht11Pin, INPUT);

        unsigned long timeout = micros() + Config::sensor.timeout * 1000;
        
        while (digitalRead(Config::sensor.dht11Pin) == HIGH) {
            if (micros() > timeout) {
                return false;
            }
        }
        while (digitalRead(Config::sensor.dht11Pin) == LOW) {
            if (micros() > timeout) {
                return false;
            }
        }
        while (digitalRead(Config::sensor.dht11Pin) == HIGH) {
            if (micros() > timeout) {
                return false;
            }
        }

        uint8_t data[5] = {0, 0, 0, 0, 0};
        for (int i = 0; i < 5; i++) {
            for (int j = 7; j >= 0; j--) {
                while (digitalRead(Config::sensor.dht11Pin) == LOW) {
                    if (micros() > timeout) return false;
                }
                unsigned long startTime = micros();
                while (digitalRead(Config::sensor.dht11Pin) == HIGH) {
                    if (micros() > timeout) return false;
                }
                unsigned long duration = micros() - startTime;
                if (duration > 40) {
                    data[i] |= (1 << j);
                }
            }
        }

        if (data[0] + data[1] + data[2] + data[3] == data[4]) {
            humidity = data[0];
            temperature = data[2];
            return true;
        }
        return false;
    }

    void pirInit() {
        pinMode(Config::sensor.pirPin, INPUT);
    }

    bool init() {
        if (!Config::sensor.enabled) {
            sensorAvailable = false;
            return false;
        }

        unsigned long startTime = millis();
        bool dht11Ok = false;
        
        while (millis() - startTime < Config::sensor.timeout) {
            if (dht11Read()) {
                dht11Ok = true;
                break;
            }
            delay(100);
        }

        pirInit();
        pirAvailable = true;

        sensorAvailable = dht11Ok || pirAvailable;
        
        if (Config::system.debugMode) {
            Serial.print("Sensor init - DHT11: ");
            Serial.print(dht11Ok ? "OK" : "FAIL");
            Serial.print(", PIR: ");
            Serial.println(pirAvailable ? "OK" : "FAIL");
        }
        
        return sensorAvailable;
    }

    void update() {
        if (!Config::sensor.enabled || !sensorAvailable) return;

        // 更新 PIR 数据
        motionDetected = digitalRead(Config::sensor.pirPin) == HIGH;

        // 定期读取 DHT11 数据（默认每 5 秒读取一次）
        unsigned long now = millis();
        unsigned long readInterval = Config::sensor.readInterval > 0 ? 
                                    Config::sensor.readInterval : 5000;
        
        if (now - lastDht11ReadTime >= readInterval) {
            lastDht11ReadTime = now;
            if (dht11Read()) {
                dht11Available = true;
            } else {
                dht11Available = false;
            }
        }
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

    bool isAvailable() {
        return sensorAvailable;
    }
}