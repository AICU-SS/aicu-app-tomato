#include "LEDManager.h"
#include "Config.h"

#define BREATHE_FREQUENCY 0.3  // 呼吸频率 0.3Hz
#define BREATHE_PERIOD (1000.0 / BREATHE_FREQUENCY)

namespace LEDManager {
    Adafruit_NeoPixel* pixels = nullptr;
    bool initialized = false;
    unsigned long breathStartTime = 0;
    bool breathActive = false;

    bool init() {
        if (!Config::led.enabled || Config::led.count <= 0) {
            initialized = false;
            return false;
        }

        pixels = new Adafruit_NeoPixel(Config::led.count, Config::led.pin, NEO_GRB + NEO_KHZ800);
        if (pixels) {
            pixels->begin();
            pixels->clear();
            pixels->show();
            initialized = true;
            if (Config::system.debugMode) {
                Serial.println("LED Manager initialized");
            }
        }
        return initialized;
    }

    void update() {
        if (!initialized || !Config::led.enabled) return;
    }

    void setColor(uint8_t r, uint8_t g, uint8_t b) {
        if (!initialized || !Config::led.enabled) return;
        pixels->fill(pixels->Color(r, g, b));
        pixels->setBrightness(Config::led.brightness);
        pixels->show();
    }

    void setBrightness(int brightness) {
        if (!initialized) return;
        Config::led.brightness = constrain(brightness, 0, 255);
        pixels->setBrightness(Config::led.brightness);
        pixels->show();
    }

    void turnOff() {
        if (!initialized) return;
        pixels->clear();
        pixels->show();
    }

    void breathe(uint8_t r, uint8_t g, uint8_t b) {
        if (!initialized || !Config::led.enabled) return;
        
        if (!breathActive) {
            breathStartTime = millis();
            breathActive = true;
        }
        
        unsigned long elapsed = millis() - breathStartTime;
        float phase = (elapsed / BREATHE_PERIOD) * 2 * PI;
        float brightness = (1.0 + cos(phase)) * 127.5;  // 0-255 范围
        
        uint8_t r_val = map((uint8_t)brightness, 0, 255, 0, r);
        uint8_t g_val = map((uint8_t)brightness, 0, 255, 0, g);
        uint8_t b_val = map((uint8_t)brightness, 0, 255, 0, b);
        
        pixels->fill(pixels->Color(r_val, g_val, b_val));
        pixels->show();
    }
    
    void breatheStop() {
        breathActive = false;
    }

    void clear() {
        if (!initialized) return;
        pixels->clear();
        pixels->show();
    }
}