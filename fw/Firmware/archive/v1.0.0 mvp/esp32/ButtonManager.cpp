#include "ButtonManager.h"
#include "WiFiManager.h"
#include "LEDManager.h"
#include "StateManager.h"
#include "DemoManager.h"
#include "config.h"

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

            if (currentTime - buttonPressStartTime >= RESET_WIFI_HOLD_TIME) {
                Serial.println("WiFi Reset");

                for (int i = 0; i < 3; i++) {
                    LEDManager::setColor(255, 0, 0);
                    delay(200);
                    LEDManager::turnOff();
                    delay(200);
                }

                WiFiManager::resetWiFi();
            }
        }
        else if (buttonPressed) {
            buttonPressed = false;
            unsigned long pressDuration = currentTime - buttonPressStartTime;

            if (pressDuration < RESET_WIFI_HOLD_TIME && StateManager::currentState == STATE_IDLE_OFF) {
                Serial.println("Start Demo Mode");
                DemoManager::start();
            }
        }
    }

    lastButtonState = currentButtonState;
}
