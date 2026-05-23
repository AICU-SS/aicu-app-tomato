#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <ArduinoJson.h>
#include <Preferences.h>

#include "config.h"
#include "StateManager.h"
#include "LEDManager.h"
#include "WiFiManager.h"
#include "WebManager.h"
#include "ButtonManager.h"
#include "DemoManager.h"
#include "html.h"

// ==================== 设置 ====================
void setup() {
    Serial.begin(115200);
    delay(100);

    Serial.println("\n=== TomatoLight " + String(FIRMWARE_VERSION) + " ===");
    Serial.println("Hardware: " + String(HARDWARE_VERSION));

    LEDManager::init(LED_PIN, NUM_LEDS);
    ButtonManager::init(BUTTON_PIN);
    WiFiManager::init();
    WebManager::init();

    Serial.println("=== Setup Complete ===");
}

// ==================== 主循环 ====================
void loop() {
    WebManager::handleClient();
    ButtonManager::update();
    StateManager::update();
    LEDManager::update();

    delay(10);
}
