#include "DisplayManager.h"
#include "Sensor.h"

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define SCREEN_TIMEOUT 60000

Adafruit_SSD1306 DisplayManager::display(SCREEN_WIDTH, SCREEN_HEIGHT);
bool DisplayManager::enabled = true;

bool displayOn = false;
unsigned long lastScreenOnTime = 0;

bool DisplayManager::init() {
    if(!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
        return false;
    }
    display.clearDisplay();
    display.display();
    return true;
}

void DisplayManager::update() {
    if(!enabled) return;
    
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);

    if(Sensor::hasMotion()) {
        display.setCursor(45, 5);
        display.print("Hello!");
        
        display.setCursor(10, 20);
        display.print("^^");
        
        display.setCursor(20, 35);
        display.print("Temp: ");
        display.print(Sensor::getTemperature());
        display.print("C");
        
        display.setCursor(20, 50);
        display.print("Humid: ");
        display.print(Sensor::getHumidity());
        display.print("%");
        
        displayOn = true;
        lastScreenOnTime = millis();
    } else {
        if(displayOn && millis() - lastScreenOnTime < SCREEN_TIMEOUT) {
            display.setCursor(35, 25);
            display.print("Standby...");
        } else {
            displayOn = false;
            display.clearDisplay();
        }
    }
    
    display.display();
}

void DisplayManager::showMessage(const char* message) {
    display.clearDisplay();
    display.setTextSize(1);
    display.setCursor(20, 25);
    display.print(message);
    display.display();
}
