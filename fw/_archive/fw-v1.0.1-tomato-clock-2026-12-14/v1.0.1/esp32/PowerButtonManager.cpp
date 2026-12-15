#include "PowerButtonManager.h"
#include "config.h"

bool PowerButtonManager::initialized = false;
int PowerButtonManager::powerButtonPin = -1;
unsigned long PowerButtonManager::shutdownRequestTime = 0;
bool PowerButtonManager::shutdownRequested = false;

#define SHUTDOWN_HOLD_TIME 3000  // 长按3秒软关机

void PowerButtonManager::init(int pin) {
    powerButtonPin = pin;
    pinMode(powerButtonPin, INPUT_PULLUP);
    initialized = true;
    Serial.println("Power button initialized on pin " + String(pin));
}

void PowerButtonManager::update() {
    if (!initialized) return;

    int buttonState = digitalRead(powerButtonPin);
    unsigned long currentTime = millis();

    // 检测到按钮按下（低电平有效）
    if (buttonState == LOW) {
        if (shutdownRequestTime == 0) {
            shutdownRequestTime = currentTime;
            Serial.println("Power button pressed - hold 3s to shutdown");
        } else if (!shutdownRequested && 
                   (currentTime - shutdownRequestTime) >= SHUTDOWN_HOLD_TIME) {
            shutdownRequested = true;
            Serial.println("Shutdown request confirmed!");
            shutdown();
        }
    } else {
        // 按钮释放，重置计时
        shutdownRequestTime = 0;
        shutdownRequested = false;
    }
}

bool PowerButtonManager::checkShutdownRequest() {
    return shutdownRequested;
}

void PowerButtonManager::shutdown() {
    Serial.println("=== SOFT SHUTDOWN ===");
    Serial.println("Saving state...");

    // 这里可以添加保存状态的代码
    // Preferences.end();

    Serial.println("Entering deep sleep...");
    
    // 关闭所有外设
    // digitalWrite(LED_PIN, LOW);  // 关闭LED

    // 进入深度睡眠
    esp_deep_sleep_start();
}