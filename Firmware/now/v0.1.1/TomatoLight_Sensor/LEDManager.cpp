#include "LEDManager.h"
#include "Sensor.h"
#include "ConfigManager.h"

Adafruit_NeoPixel* LEDManager::strip = nullptr;
bool LEDManager::initialized = false;

#define BREATHE_FREQUENCY 0.3
#define BREATHE_PERIOD (1000.0 / BREATHE_FREQUENCY)

void LEDManager::init(int pin, int numLeds) {
    strip = new Adafruit_NeoPixel(numLeds, pin, NEO_GRB + NEO_KHZ800);
    strip->begin();
    strip->clear();
    strip->show();
    initialized = true;
}

void LEDManager::update() {
    breatheLED();
}

void LEDManager::breatheLED() {
    static unsigned long startTime = 0;
    static bool breatheActive = false;
    
    if(Sensor::hasMotion()) {
        if(!breatheActive) {
            startTime = millis();
            breatheActive = true;
        }
        
        unsigned long elapsed = millis() - startTime;
        float phase = (elapsed / BREATHE_PERIOD) * 2 * PI;
        float brightness = (1.0 + cos(phase)) * 127.5;
        
        if(strip) {
            strip->fill(strip->Color(0, (uint8_t)brightness, 0));
            strip->setBrightness(Config::led.brightness);
            strip->show();
        }
    } else {
        breatheActive = false;
        if(strip) {
            strip->clear();
            strip->show();
        }
    }
}

void LEDManager::turnOff() {
    if(strip) {
        strip->clear();
        strip->show();
    }
}
