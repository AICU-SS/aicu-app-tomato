#pragma once
#include <Adafruit_SSD1306.h>

namespace DisplayManager {
    extern Adafruit_SSD1306 display;
    extern bool initialized;
    extern bool screenOn;

    bool init();
    void update();
    void showWelcome();
    void showStatus(float temp, float humidity, bool motion);
    void showMessage(const String& message);
    void turnOn();
    void turnOff();
    void toggle();
    bool isOn();
}