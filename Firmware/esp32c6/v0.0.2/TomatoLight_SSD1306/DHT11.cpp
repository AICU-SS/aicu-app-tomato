#include "DHT11.h"

DHT11::DHT11(int pin) {
    this->pin = pin;
    temperature = 0.0f;
    humidity = 0.0f;
    lastReadTime = 0;
    available = false;
    forceRead = false;
}

bool DHT11::init() {
    pinMode(pin, INPUT);
    delay(100);
    Serial.println("DHT11 initialized on pin " + String(pin));
    return true;
}

bool DHT11::readRawData(uint8_t* data) {
    unsigned long timeoutStart = micros();
    
    pinMode(pin, OUTPUT);
    digitalWrite(pin, LOW);
    delay(18);
    digitalWrite(pin, HIGH);
    pinMode(pin, INPUT);
    delayMicroseconds(40);
    
    while (digitalRead(pin) == HIGH) {
        if (micros() - timeoutStart > DHT11_TIMEOUT * 1000) {
            Serial.println("DHT11 timeout waiting for response");
            return false;
        }
    }
    
    timeoutStart = micros();
    while (digitalRead(pin) == LOW) {
        if (micros() - timeoutStart > DHT11_TIMEOUT * 1000) {
            Serial.println("DHT11 timeout waiting for LOW");
            return false;
        }
    }
    
    timeoutStart = micros();
    while (digitalRead(pin) == HIGH) {
        if (micros() - timeoutStart > DHT11_TIMEOUT * 1000) {
            Serial.println("DHT11 timeout waiting for HIGH");
            return false;
        }
    }
    
    for (int i = 0; i < 5; i++) {
        data[i] = 0;
        for (int j = 7; j >= 0; j--) {
            timeoutStart = micros();
            while (digitalRead(pin) == LOW) {
                if (micros() - timeoutStart > DHT11_TIMEOUT * 1000) {
                    Serial.println("DHT11 timeout reading bit");
                    return false;
                }
            }
            
            unsigned long t = micros();
            timeoutStart = micros();
            while (digitalRead(pin) == HIGH) {
                if (micros() - timeoutStart > DHT11_TIMEOUT * 1000) {
                    Serial.println("DHT11 timeout reading bit HIGH");
                    return false;
                }
            }
            
            if (micros() - t > 40) {
                data[i] |= (1 << j);
            }
        }
    }
    
    return true;
}

bool DHT11::read() {
    uint8_t data[5] = {0};
    
    if (!readRawData(data)) {
        available = false;
        Serial.println("DHT11 read failed or timeout");
        return false;
    }
    
    if ((data[0] + data[1] + data[2] + data[3]) == data[4]) {
        humidity = data[0];
        temperature = data[2];
        available = true;
        Serial.printf("DHT11: Temp=%.1fC, Humidity=%.1f%%\n", temperature, humidity);
        return true;
    } else {
        available = false;
        Serial.println("DHT11 checksum error");
        return false;
    }
}

void DHT11::update() {
    unsigned long now = millis();
    
    if ((now - lastReadTime >= DHT11_SAMPLE_INTERVAL) || forceRead) {
        lastReadTime = now;
        forceRead = false;
        read();
    }
}