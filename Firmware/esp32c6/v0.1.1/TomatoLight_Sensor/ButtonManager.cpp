#include "ButtonManager.h"
#include "WiFiManager.h"
#include "BuzzerManager.h"
#include "DisplayManager.h"

#define RESET_WIFI_HOLD_TIME 5000
#define SOFT_RESET_TIME 7000

int buttonPin = 9;
int currentButtonState = HIGH;
int lastButtonState = HIGH;
unsigned long lastDebounceTime = 0;

bool ButtonManager::buttonPressed = false;
unsigned long ButtonManager::buttonPressStartTime = 0;

void ButtonManager::init(int pin) {
    buttonPin = pin;
    pinMode(buttonPin, INPUT_PULLUP);
}

void ButtonManager::update() {
    currentButtonState = digitalRead(buttonPin);
    unsigned long currentTime = millis();
    static bool isLongPressHandled = false;

    if(currentButtonState != lastButtonState) {
        lastDebounceTime = currentTime;
    }

    if((currentTime - lastDebounceTime) > 50) {
        if(currentButtonState == LOW) {
            if(!buttonPressed) {
                buttonPressed = true;
                buttonPressStartTime = currentTime;
                isLongPressHandled = false;
            } else if(!isLongPressHandled) {
                unsigned long pressDuration = currentTime - buttonPressStartTime;
                
                if(pressDuration >= RESET_WIFI_HOLD_TIME && pressDuration < SOFT_RESET_TIME) {
                    isLongPressHandled = true;
                    Serial.println("\n!!! WiFi Reset !!!");
                    BuzzerManager::tone(1000, 200);
                    delay(250);
                    BuzzerManager::tone(1500, 200);
                    delay(250);
                    BuzzerManager::tone(2000, 300);
                    
                    DisplayManager::showMessage("WiFi Reset!");
                    delay(1000);
                    WiFiManager::resetWiFi();
                } else if(pressDuration >= SOFT_RESET_TIME) {
                    isLongPressHandled = true;
                    Serial.println("\n!!! Soft Reset !!!");
                    BuzzerManager::tone(800, 100);
                    delay(100);
                    BuzzerManager::tone(800, 100);
                    delay(100);
                    BuzzerManager::tone(800, 100);
                    ESP.restart();
                }
            }
        } else if(buttonPressed) {
            buttonPressed = false;
            if(currentTime - buttonPressStartTime < RESET_WIFI_HOLD_TIME) {
                DisplayManager::enabled = !DisplayManager::enabled;
                if(!DisplayManager::enabled) {
                    DisplayManager::display.clearDisplay();
                    DisplayManager::display.display();
                }
            }
        }
    }

    lastButtonState = currentButtonState;
}
