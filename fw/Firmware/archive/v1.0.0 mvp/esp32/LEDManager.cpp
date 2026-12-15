#include "LEDManager.h"
#include "StateManager.h"
#include "DemoManager.h"
#include "config.h"

Adafruit_NeoPixel* LEDManager::strip = nullptr;
bool LEDManager::initialized = false;
unsigned long LEDManager::breathStartTime = 0;
bool LEDManager::breathActive = false;

void LEDManager::init(int pin, int numLeds) {
    strip = new Adafruit_NeoPixel(numLeds, pin, NEO_GRB + NEO_KHZ800);
    strip->begin();
    strip->clear();
    strip->show();
    breathActive = false;
    initialized = true;
}

void LEDManager::update() {
    if (StateManager::currentState == STATE_DEMO_MODE) {
        runDemo();
        return;
    }

    strip->clear();
    uint32_t color = 0;
    uint8_t brightness = 100;
    unsigned long currentTime = millis();

    switch (StateManager::currentState) {
        case STATE_IDLE_OFF:
            strip->show();
            return;

        case STATE_GREEN_FOCUS: {
            color = strip->Color(0, 255, 0);

            if (!breathActive) {
                breathStartTime = currentTime;
                breathActive = true;
            }

            unsigned long breathElapsed = currentTime - breathStartTime;
            float phase = (breathElapsed / BREATHE_PERIOD) * 2 * PI;
            int breathBrightness = (int)((1.0f + cos(phase)) * 127.5f);
            brightness = breathBrightness;

            unsigned long elapsed = currentTime - StateManager::stateStartTime;
            int fiveMinuteIntervals = elapsed / (5 * 60 * 1000);
            int ledsToLight = NUM_LEDS - (fiveMinuteIntervals * 5);
            if (ledsToLight < 0) ledsToLight = 0;
            if (ledsToLight > NUM_LEDS) ledsToLight = NUM_LEDS;

            for (int i = 0; i < ledsToLight; i++) {
                strip->setPixelColor(i, color);
            }
            break;
        }

        case STATE_GREEN_WARNING:
        case STATE_YELLOW_WARNING:
            runMarquee(StateManager::currentState == STATE_GREEN_WARNING ?
                       strip->Color(0, 255, 0) : strip->Color(255, 255, 0));
            strip->show();
            return;

        case STATE_YELLOW_BREAK:
            color = strip->Color(255, 255, 0);
            brightness = MAX_BRIGHTNESS * 0.78;
            strip->fill(color);
            break;

        case STATE_YELLOW_FLASHING:
            color = strip->Color(255, 255, 0);
            brightness = ((currentTime / 500) % 2) ? 255 : 0;
            strip->fill(color);
            break;
    }

    strip->setBrightness(brightness);
    strip->show();
}

void LEDManager::setColor(uint8_t r, uint8_t g, uint8_t b) {
    if (strip) {
        strip->fill(strip->Color(r, g, b));
        strip->show();
    }
}

void LEDManager::turnOff() {
    if (strip) {
        strip->clear();
        strip->show();
    }
}

void LEDManager::breatheStart() {
    breathActive = true;
    breathStartTime = millis();
}

void LEDManager::breatheStop() {
    breathActive = false;
}

void LEDManager::runDemo() {
    unsigned long currentTime = millis();
    unsigned long elapsed = currentTime - DemoManager::demoStartTime;
    int extinguished = 0;

    switch (DemoManager::demoStep) {
        case 0:
            strip->fill(strip->Color(0, 255, 0));
            strip->setBrightness(MAX_BRIGHTNESS);
            strip->show();
            if (elapsed > 1000) {
                DemoManager::demoStep = 1;
                DemoManager::demoStartTime = currentTime;
            }
            break;
        case 1:
            strip->fill(strip->Color(0, 255, 0));
            strip->setBrightness(MAX_BRIGHTNESS);
            extinguished = (elapsed / 500) * 5;
            if (extinguished > NUM_LEDS) extinguished = NUM_LEDS;
            for (int i = NUM_LEDS - extinguished; i < NUM_LEDS; i++) {
                strip->setPixelColor(i, 0);
            }
            strip->show();
            if (elapsed > 3000) {
                DemoManager::demoStep = 2;
                DemoManager::demoStartTime = currentTime;
            }
            break;
        case 2:
            runMarquee(strip->Color(0, 255, 0));
            strip->setBrightness(MAX_BRIGHTNESS);
            strip->show();
            if (elapsed > 3000) {
                DemoManager::demoStep = 3;
                DemoManager::demoStartTime = currentTime;
            }
            break;
        case 3:
            strip->fill(strip->Color(255, 255, 0));
            strip->setBrightness(MAX_BRIGHTNESS);
            strip->show();
            if (elapsed > 1000) {
                DemoManager::demoStep = 4;
                DemoManager::demoStartTime = currentTime;
            }
            break;
        case 4:
            strip->clear();
            strip->show();
            if (elapsed > 500) {
                DemoManager::demoStep = 5;
                DemoManager::demoStartTime = currentTime;
            }
            break;
        case 5:
            DemoManager::reset();
            StateManager::setState(STATE_GREEN_FOCUS);
            break;
    }
}

void LEDManager::runMarquee(uint32_t color) {
    static int pos = 0;
    strip->clear();

    for (int i = 0; i < 3; i++) {
        int idx = (pos + i) % NUM_LEDS;
        strip->setPixelColor(idx, color);
        strip->setBrightness(MAX_BRIGHTNESS);
    }

    strip->show();
    pos++;
    if (pos >= NUM_LEDS) pos = 0;
}
