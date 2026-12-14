#pragma once
#include <Arduino.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// 注意：这里不包含config.h！
// 因为display是全局对象，直接使用，不需要在类中引用

namespace DisplayManager {
    enum DisplayMode {
        MODE_NORMAL,
        MODE_TEMPERATURE,
        MODE_OFF
    };
    
    // 注意：不保存display指针！直接访问全局display对象
    extern DisplayMode currentMode;
    extern unsigned long lastActivityTime;
    extern bool displayEnabled;
    
    void init();
    void update();
    void drawFocusScreen(unsigned long remainingTime);
    void drawBreakScreen(unsigned long remainingTime);
    void drawIdleScreen();
    void drawTemperature(float temp, float hum);
    void resetActivity();
    void toggleMode();
    void setMode(DisplayMode mode);
    void setEnabled(bool enabled);
}
