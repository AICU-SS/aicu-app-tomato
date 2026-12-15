#include "DisplayManager.h"
#include "SensorManager.h"
#include "mySSD1306.h"
#include "config.h"
#include "ScreenSaver.h"

namespace DisplayManager {
    DisplayMode currentMode = MODE_NORMAL;
    unsigned long lastActivityTime = 0;
    bool displayEnabled = true;
}

void DisplayManager::init() {
    currentMode = MODE_NORMAL;
    lastActivityTime = millis();
    displayEnabled = true;
}

void DisplayManager::resetActivity() {
    lastActivityTime = millis();
    // 同时重置屏保的活动计时器
    if (screenSaver) {
        screenSaver->resetActivity();
        if (screenSaver->isScreenSaverActive()) {
            screenSaver->deactivate();
        }
    }
}

void DisplayManager::toggleMode() {
    switch (currentMode) {
        case MODE_NORMAL:
            currentMode = MODE_TEMPERATURE;
            break;
        case MODE_TEMPERATURE:
            currentMode = MODE_OFF;
            display.clearDisplay();
            display.display();
            break;
        case MODE_OFF:
            currentMode = MODE_NORMAL;
            break;
    }
}

void DisplayManager::setMode(DisplayMode mode) {
    currentMode = mode;
    if (currentMode == MODE_OFF) {
        display.clearDisplay();
        display.display();
    }
}

void DisplayManager::setEnabled(bool enabled) {
    displayEnabled = enabled;
    if (!enabled) {
        display.clearDisplay();
        display.display();
    }
}

void DisplayManager::update() {
    if (currentMode == MODE_OFF) return;
    
    unsigned long currentTime = millis();
    
    // 检查屏保超时
    if (currentTime - lastActivityTime >= SCREENSAVER_TIMEOUT) {
        // 调用屏保动画更新
        if (screenSaver) {
            screenSaver->update();
        }
    }
}

void DisplayManager::drawFocusScreen(unsigned long remainingTime) {
    if (!displayEnabled) return;
    
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(2, 0);
    display.print("Focus");
    
    // 显示倒计时
    unsigned long minutes = remainingTime / 60000;
    unsigned long seconds = (remainingTime % 60000) / 1000;
    
    display.setTextSize(2);
    display.setCursor(2, 20);
    display.printf("%02lu:%02lu", minutes, seconds);
    
    // 显示温度湿度
    display.setTextSize(1);
    display.setCursor(2, 45);
    display.printf("T:%.1fC H:%.1f%%", 
        SensorManager::getTemperature(), 
        SensorManager::getHumidity());
    
    // 进度条
    int progressWidth = 100;
    int progressHeight = 4;
    int progressX = (128 - progressWidth) / 2;
    int progressY = 56;
    int fillW = (remainingTime * progressWidth) / FOCUS_DURATION;
    display.drawRect(progressX, progressY, progressWidth, progressHeight, SSD1306_WHITE);
    display.fillRect(progressX + fillW, progressY, progressWidth - fillW, progressHeight, SSD1306_WHITE);
    
    display.display();
}

void DisplayManager::drawBreakScreen(unsigned long remainingTime) {
    if (!displayEnabled) return;
    
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(2, 0);
    display.print("Break");
    
    // 显示倒计时
    unsigned long minutes = remainingTime / 60000;
    unsigned long seconds = (remainingTime % 60000) / 1000;
    
    display.setTextSize(2);
    display.setCursor(2, 20);
    display.printf("%02lu:%02lu", minutes, seconds);
    
    // 进度条
    int progressWidth = 100;
    int progressHeight = 4;
    int progressX = (128 - progressWidth) / 2;
    int progressY = 56;
    int fillW = (remainingTime * progressWidth) / BREAK_DURATION;
    display.drawRect(progressX, progressY, progressWidth, progressHeight, SSD1306_WHITE);
    display.fillRect(progressX + fillW, progressY, progressWidth - fillW, progressHeight, SSD1306_WHITE);
    
    display.display();
}

void DisplayManager::drawIdleScreen() {
    if (!displayEnabled) return;
    
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(20, 5);
    display.print("TomatoLight");
    
    display.setCursor(30, 25);
    display.print("Press btn");
    
    // 显示温度湿度
    display.setCursor(10, 45);
    display.printf("T:%.1fC H:%.1f%%", 
        SensorManager::getTemperature(), 
        SensorManager::getHumidity());
    
    display.display();
}

void DisplayManager::drawTemperature(float temp, float hum) {
    if (!displayEnabled) return;
    
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(30, 5);
    display.print("SENSOR DATA");
    
    display.setTextSize(2);
    display.setCursor(10, 25);
    display.printf("%.1f C", temp);
    
    display.setTextSize(2);
    display.setCursor(10, 45);
    display.printf("%.1f %%", hum);
    
    display.display();
}
