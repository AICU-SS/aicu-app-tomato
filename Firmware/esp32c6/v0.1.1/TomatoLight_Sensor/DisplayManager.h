#pragma once
#include <Adafruit_SSD1306.h>

namespace DisplayManager {
    extern Adafruit_SSD1306 display;
    extern bool enabled;

    bool init();
    void update();
    void showMessage(const char* message);
}
