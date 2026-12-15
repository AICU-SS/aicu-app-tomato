#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#include "ConfigManager.h"
#include "Sensor.h"
#include "StateManager.h"
#include "LEDManager.h"
#include "WiFiManager.h"
#include "WebManager.h"
#include "ButtonManager.h"
#include "DisplayManager.h"
#include "BuzzerManager.h"

#define FIRMWARE_VERSION "v0.1.1"
#define HARDWARE_VERSION "ESP32-C6"

#define BUTTON_PIN 9
#define BUZZER_PIN 19

void setup() {
    Serial.begin(115200);
    Serial.println("\n=== Tomato Light " + String(FIRMWARE_VERSION) + " ===");
    Serial.println("Hardware: " + String(HARDWARE_VERSION));

    Config::load();
    Sensor::init();

    ButtonManager::init(BUTTON_PIN);
    BuzzerManager::init(BUZZER_PIN);

    if(Config::led.count > 0) {
        LEDManager::init(Config::led.pin, Config::led.count);
    }

    if(!DisplayManager::init()) {
        Serial.println("OLED init failed");
    } else {
        Serial.println("OLED init OK");
    }

    BuzzerManager::playHelloSound();
    delay(500);
    Sensor::dht11Read();
    DisplayManager::update();

    WiFiManager::init();
    if(WiFiManager::isConnected()) {
        WebManager::init();
        Serial.println("Web Server Started");
        Serial.println(WiFi.localIP());
    }

    Serial.println("=== Setup Complete ===");
}

void loop() {
    WiFiManager::handleClient();
    if(WiFiManager::isConnected()) {
        WebManager::handleClient();
    }

    Sensor::update();
    ButtonManager::update();
    LEDManager::update();

    static unsigned long lastSensorRead = 0;
    if(millis() - lastSensorRead >= 5000) {
        lastSensorRead = millis();
        BuzzerManager::playBeep();
        Sensor::dht11Read();
        DisplayManager::update();
    }
}
