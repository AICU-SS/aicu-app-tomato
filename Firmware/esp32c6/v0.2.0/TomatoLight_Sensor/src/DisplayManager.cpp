#include "DisplayManager.h"
#include "Config.h"

namespace DisplayManager {
    Adafruit_SSD1306 display(128, 64);
    bool initialized = false;
    bool screenOn = false;
    unsigned long lastScreenOnTime = 0;

    bool init() {
        if (!Config::display.enabled) {
            initialized = false;
            return false;
        }

        if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
            if (Config::system.debugMode) {
                Serial.println("OLED init failed");
            }
            initialized = false;
            return false;
        }

        display.clearDisplay();
        display.display();
        initialized = true;
        screenOn = true;

        if (Config::system.debugMode) {
            Serial.println("Display Manager initialized");
        }
        return true;
    }

    void update() {
        if (!initialized || !Config::display.enabled) return;

        if (screenOn && !Config::display.timeout) {
            return;
        }

        if (screenOn && millis() - lastScreenOnTime >= Config::display.timeout) {
            turnOff();
        }
    }

    void showWelcome() {
        if (!initialized || !Config::display.enabled) return;
        
        display.clearDisplay();
        display.setTextSize(1);
        display.setTextColor(SSD1306_WHITE);
        display.setCursor(30, 20);
        display.print("Tomato Light");
        display.setCursor(40, 40);
        display.print("v0.2.0");
        display.display();
        screenOn = true;
        lastScreenOnTime = millis();
    }

    void showStatus(float temp, float humidity, bool motion) {
        if (!initialized || !Config::display.enabled) return;
        
        display.clearDisplay();
        display.setTextSize(1);
        display.setTextColor(SSD1306_WHITE);

        if (motion) {
            display.setCursor(45, 5);
            display.print("Hello!");
            display.setCursor(10, 20);
            display.print("^^");
            display.setCursor(20, 35);
            display.print("Temp: ");
            display.print(temp);
            display.print("C");
            display.setCursor(20, 50);
            display.print("Humid: ");
            display.print(humidity);
            display.print("%");
        } else {
            display.setCursor(35, 25);
            display.print("Standby...");
        }

        display.display();
        screenOn = true;
        lastScreenOnTime = millis();
    }

    void showMessage(const String& message) {
        if (!initialized || !Config::display.enabled) return;
        
        display.clearDisplay();
        display.setTextSize(1);
        display.setTextColor(SSD1306_WHITE);
        display.setCursor(0, 30);
        display.print(message);
        display.display();
        screenOn = true;
        lastScreenOnTime = millis();
    }

    void turnOn() {
        if (!initialized) return;
        screenOn = true;
        lastScreenOnTime = millis();
    }

    void turnOff() {
        if (!initialized) return;
        display.clearDisplay();
        display.display();
        screenOn = false;
    }

    void toggle() {
        if (screenOn) {
            turnOff();
        } else {
            turnOn();
        }
    }

    bool isOn() {
        return screenOn;
    }
}