#include "LEDManager.h"
#include "StateManager.h"
#include "DemoManager.h"
#include "config.h"

Adafruit_NeoPixel* LEDManager::strip = nullptr;
bool LEDManager::initialized = false;
unsigned long LEDManager::breathStartTime = 0;
bool LEDManager::breathActive = false;
int LEDManager::numLeds = NUM_LEDS;
uint8_t LEDManager::focusR = DEFAULT_FOCUS_COLOR_R;
uint8_t LEDManager::focusG = DEFAULT_FOCUS_COLOR_G;
uint8_t LEDManager::focusB = DEFAULT_FOCUS_COLOR_B;
uint8_t LEDManager::breakR = DEFAULT_BREAK_COLOR_R;
uint8_t LEDManager::breakG = DEFAULT_BREAK_COLOR_G;
uint8_t LEDManager::breakB = DEFAULT_BREAK_COLOR_B;
uint8_t LEDManager::brightness = MAX_BRIGHTNESS;
bool LEDManager::alarmActive = false;
unsigned long LEDManager::alarmStartTime = 0;

void LEDManager::init(int pin, int leds) {
    if (strip) {
        delete strip;
    }
    numLeds = leds;
    strip = new Adafruit_NeoPixel(leds, pin, NEO_GRB + NEO_KHZ800);
    strip->begin();
    strip->clear();
    strip->show();
    breathActive = false;
    alarmActive = false;
    initialized = true;
}

void LEDManager::update() {
    if (alarmActive) {
        updateAlarm();
        return;
    }

    if (StateManager::currentState == STATE_DEMO_MODE) {
        runDemo();
        return;
    }

    if (!strip) return;

    strip->clear();
    uint32_t color = 0;
    unsigned long currentTime = millis();

    switch (StateManager::currentState) {
        case STATE_IDLE_OFF:
            strip->show();
            return;

        case STATE_GREEN_FOCUS: {
            color = getFocusColor();

            if (!breathActive) {
                breathStartTime = currentTime;
                breathActive = true;
            }

            unsigned long breathElapsed = currentTime - breathStartTime;
            float phase = (breathElapsed / BREATHE_PERIOD) * 2 * PI;
            uint8_t breathBrightness = (uint8_t)((1.0f + cos(phase)) * 127.5f);

            unsigned long elapsed = currentTime - StateManager::stateStartTime;
            int fiveMinuteIntervals = elapsed / (5 * 60 * 1000);
            int ledsToLight = numLeds - (fiveMinuteIntervals * 5);
            if (ledsToLight < 0) ledsToLight = 0;
            if (ledsToLight > numLeds) ledsToLight = numLeds;

            for (int i = 0; i < ledsToLight; i++) {
                strip->setPixelColor(i, color);
            }
            strip->setBrightness(breathBrightness);
            break;
        }

        case STATE_GREEN_WARNING:
        case STATE_YELLOW_WARNING:
            runMarquee(StateManager::currentState == STATE_GREEN_WARNING ?
                       getFocusColor() : getBreakColor());
            return;

        case STATE_YELLOW_BREAK:
            color = getBreakColor();
            brightness = MAX_BRIGHTNESS * 0.78;
            strip->fill(color);
            strip->setBrightness(brightness);
            break;

        case STATE_YELLOW_FLASHING:
            color = getBreakColor();
            brightness = ((currentTime / 500) % 2) ? MAX_BRIGHTNESS : 0;
            strip->fill(color);
            strip->setBrightness(brightness);
            break;

        default:
            break;
    }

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

void LEDManager::coinLightEffect() {
    if (!strip) return;

    strip->clear();
    for (int i = 0; i < numLeds; i++) {
        strip->setPixelColor(i, strip->Color(255, 215, 0));
        strip->setBrightness(200);
        strip->show();
        delay(80);
    }
    for (int i = numLeds - 1; i >= 0; i--) {
        strip->setPixelColor(i, 0);
        strip->show();
        delay(60);
    }
}

void LEDManager::setFocusColor(uint8_t r, uint8_t g, uint8_t b) {
    focusR = r;
    focusG = g;
    focusB = b;
}

void LEDManager::setBreakColor(uint8_t r, uint8_t g, uint8_t b) {
    breakR = r;
    breakG = g;
    breakB = b;
}

uint32_t LEDManager::getFocusColor() {
    return strip ? strip->Color(focusR, focusG, focusB) : 0;
}

uint32_t LEDManager::getBreakColor() {
    return strip ? strip->Color(breakR, breakG, breakB) : 0;
}

void LEDManager::startAlarm() {
    alarmActive = true;
    alarmStartTime = millis();
}

void LEDManager::stopAlarm() {
    alarmActive = false;
}

void LEDManager::updateAlarm() {
    if (!strip) return;

    unsigned long currentTime = millis();
    unsigned long elapsed = currentTime - alarmStartTime;
    
    // 红蓝交替闪烁
    bool isRed = ((elapsed / 300) % 2) == 0;
    strip->clear();
    
    if (isRed) {
        strip->fill(strip->Color(255, 0, 0));
    } else {
        strip->fill(strip->Color(0, 0, 255));
    }
    
    strip->setBrightness(MAX_BRIGHTNESS);
    strip->show();
}

void LEDManager::runDemo() {
    if (!strip) return;

    unsigned long currentTime = millis();
    unsigned long elapsed = currentTime - DemoManager::demoStartTime;
    int extinguished = 0;

    switch (DemoManager::demoStep) {
        case 0:
            strip->fill(getFocusColor());
            strip->setBrightness(MAX_BRIGHTNESS);
            strip->show();
            if (elapsed > 1000) {
                DemoManager::demoStep = 1;
                DemoManager::demoStartTime = currentTime;
            }
            break;
        case 1:
            strip->fill(getFocusColor());
            strip->setBrightness(MAX_BRIGHTNESS);
            extinguished = (elapsed / 500) * 5;
            if (extinguished > numLeds) extinguished = numLeds;
            for (int i = numLeds - extinguished; i < numLeds; i++) {
                strip->setPixelColor(i, 0);
            }
            strip->show();
            if (elapsed > 3000) {
                DemoManager::demoStep = 2;
                DemoManager::demoStartTime = currentTime;
            }
            break;
        case 2:
            runMarquee(getFocusColor());
            strip->setBrightness(MAX_BRIGHTNESS);
            strip->show();
            if (elapsed > 3000) {
                DemoManager::demoStep = 3;
                DemoManager::demoStartTime = currentTime;
            }
            break;
        case 3:
            strip->fill(getBreakColor());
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
    if (!strip) return;

    static int pos = 0;
    strip->clear();

    for (int i = 0; i < 3; i++) {
        int idx = (pos + i) % numLeds;
        strip->setPixelColor(idx, color);
        strip->setBrightness(MAX_BRIGHTNESS);
    }

    strip->show();
    pos++;
    if (pos >= numLeds) pos = 0;
}

void LEDManager::setWarningColor(uint32_t color) {
    if (strip) {
        strip->fill(color);
        strip->setBrightness(MAX_BRIGHTNESS);
        strip->show();
    }
}

void LEDManager::setBreathingColor(uint32_t color) {
    if (strip) {
        unsigned long currentTime = millis();
        float phase = (currentTime / BREATHE_PERIOD) * 2 * PI;
        uint8_t breathBrightness = (uint8_t)((1.0f + cos(phase)) * 127.5f);
        
        strip->fill(color);
        strip->setBrightness(breathBrightness);
        strip->show();
    }
}
