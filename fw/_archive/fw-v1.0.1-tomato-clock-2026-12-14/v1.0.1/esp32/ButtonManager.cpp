#include "ButtonManager.h"
#include "WiFiManager.h"
#include "LEDManager.h"
#include "StateManager.h"
#include "DemoManager.h"
#include "BuzzerManager.h"
#include "SensorManager.h"
#include "config.h"

#ifdef SSD1306_ENABLE
#include "DisplayManager.h"
#endif

#define DEBOUNCE_DELAY 50

bool ButtonManager::buttonPressed = false;
unsigned long ButtonManager::buttonPressStartTime = 0;
int ButtonManager::buttonPin = 9;
int ButtonManager::currentButtonState = HIGH;
int ButtonManager::lastButtonState = HIGH;
unsigned long ButtonManager::lastDebounceTime = 0;

void ButtonManager::init(int pin) {
    buttonPin = pin;
    pinMode(buttonPin, INPUT_PULLUP);
}

void ButtonManager::update() {
    currentButtonState = digitalRead(buttonPin);
    unsigned long currentTime = millis();

    if (currentButtonState != lastButtonState) {
        lastDebounceTime = currentTime;
    }

    if ((currentTime - lastDebounceTime) > DEBOUNCE_DELAY) {
        if (currentButtonState == LOW) {
            if (!buttonPressed) {
                buttonPressed = true;
                buttonPressStartTime = currentTime;
            }

            unsigned long pressDuration = currentTime - buttonPressStartTime;

            // 长按3秒：重置WiFi（不清除系统配置）
            if (pressDuration >= RESET_WIFI_HOLD_TIME && pressDuration < SOFT_RESET_TIME) {
                // 只在第一次触发时执行
                static bool wifiResetTriggered = false;
                if (!wifiResetTriggered) {
                    wifiResetTriggered = true;
                    Serial.println("WiFi Reset triggered");

                    BuzzerManager::playMarioPipeSound();

                    for (int i = 0; i < 3; i++) {
                        LEDManager::setColor(255, 0, 0);
                        delay(200);
                        LEDManager::turnOff();
                        delay(200);
                    }

                    WiFiManager::resetWiFi();
                }
            }
            // 长按7秒：软复位（重启设备，不清除任何配置）
            else if (pressDuration >= SOFT_RESET_TIME) {
                static bool softResetTriggered = false;
                if (!softResetTriggered) {
                    softResetTriggered = true;
                    Serial.println("Soft Reset triggered");

                    // 快速蜂鸣3声
                    BuzzerManager::playBeep();
                    delay(100);
                    BuzzerManager::playBeep();
                    delay(100);
                    BuzzerManager::playBeep();

                    delay(500);
                    ESP.restart();
                }
            }
        }
        else if (buttonPressed) {
            buttonPressed = false;
            unsigned long pressDuration = currentTime - buttonPressStartTime;

            if (pressDuration < RESET_WIFI_HOLD_TIME) {
                // 短按处理
                if (StateManager::currentState == STATE_IDLE_OFF) {
                    // 待机状态：开始专注模式，播放金币灯光和投币声音
                    Serial.println("Start Focus Mode");
                    BuzzerManager::playCoinSound();
                    LEDManager::coinLightEffect();
                    StateManager::setState(STATE_GREEN_FOCUS);
#ifdef SSD1306_ENABLE
                    DisplayManager::resetActivity();
                    DisplayManager::setMode(DisplayManager::MODE_NORMAL);
#endif
                } else if (StateManager::currentState == STATE_GREEN_FOCUS || 
                           StateManager::currentState == STATE_YELLOW_BREAK ||
                           StateManager::currentState == STATE_GREEN_WARNING ||
                           StateManager::currentState == STATE_YELLOW_WARNING) {
                    // 专注/休息中：切换显示模式（正常->温度->关闭->正常）
                    Serial.println("Button pressed during focus/break");
                    BuzzerManager::playBeep();
                    
#ifdef SSD1306_ENABLE
                    DisplayManager::toggleMode();
#endif
                    
                    // 触发立即读取传感器
                    SensorManager::triggerDHT11Read();
                }
            }

            // 重置触发标志
            static_cast<void>(0); // no-op to reset static variables on next press
        }
    }

    lastButtonState = currentButtonState;
}
