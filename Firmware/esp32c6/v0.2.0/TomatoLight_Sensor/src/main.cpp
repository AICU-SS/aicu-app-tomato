#include <WiFi.h>
#include <WebServer.h>
#include "Config.h"
#include "SensorManager.h"
#include "WiFiManager.h"
#include "DisplayManager.h"
#include "LEDManager.h"
#include "BuzzerManager.h"

#define BUTTON_PIN 9
#define RESET_WIFI_HOLD_TIME 5000

extern WebServer server;

bool screenEnabled = true;
bool buttonPressed = false;
unsigned long lastButtonTime = 0;

void handleRoot() {
    String html = "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Tomato Light</title></head><body>";
    html += "<h1>🍅 Tomato Light v0.2.0</h1>";
    html += "<p>IP: " + WiFi.localIP().toString() + "</p>";
    html += "<p>Temperature: " + String(SensorManager::getTemperature()) + "C</p>";
    html += "<p>Humidity: " + String(SensorManager::getHumidity()) + "%</p>";
    html += "<p>Motion: " + String(SensorManager::hasMotion() ? "Detected" : "None") + "</p>";
    html += "</body></html>";
    server.send(200, "text/html", html);
}

void setup() {
    Serial.begin(115200);
    Serial.println("\n=== Tomato Light v0.2.0 ===");

    Config::load();
    SensorManager::init();
    BuzzerManager::init();
    LEDManager::init();
    DisplayManager::init();

    pinMode(BUTTON_PIN, INPUT_PULLUP);

    BuzzerManager::playHelloSound();
    delay(500);
    DisplayManager::showWelcome();
    
    WiFiManager::init();
    if(WiFiManager::isConnected()) {
        server.on("/", handleRoot);
        server.begin();
        Serial.println("Web Server Started");
        Serial.println(WiFi.localIP());
    }
    
    Serial.println("=== Setup Complete ===");
}

void loop() {
    WiFiManager::handleClient();

    SensorManager::update();
    DisplayManager::update();
    LEDManager::update();

    int btn = digitalRead(BUTTON_PIN);
    if(btn == LOW) {
        if(!buttonPressed) {
            buttonPressed = true;
            lastButtonTime = millis();
        } else if(millis() - lastButtonTime >= RESET_WIFI_HOLD_TIME) {
            Serial.println("\n!!! WiFi Reset !!!");
            BuzzerManager::playTone(1000, 200);
            delay(250);
            BuzzerManager::playTone(1500, 200);
            delay(250);
            BuzzerManager::playTone(2000, 300);
            
            DisplayManager::showMessage("WiFi Reset!");
            
            delay(1000);
            Config::reset();
            WiFi.disconnect(true);
            ESP.restart();
        }
    } else if(buttonPressed) {
        buttonPressed = false;
        if(millis() - lastButtonTime < RESET_WIFI_HOLD_TIME) {
            screenEnabled = !screenEnabled;
            if(screenEnabled) {
                DisplayManager::turnOn();
            } else {
                DisplayManager::turnOff();
            }
        }
    }

    static unsigned long lastSensorRead = 0;
    if(millis() - lastSensorRead >= 5000) {
        lastSensorRead = millis();
        BuzzerManager::playBeep();
        DisplayManager::showStatus(
            SensorManager::getTemperature(),
            SensorManager::getHumidity(),
            SensorManager::hasMotion()
        );
    }

    if(SensorManager::hasMotion()) {
        LEDManager::setColor(0, 255, 0);
    } else {
        LEDManager::turnOff();
    }
}
