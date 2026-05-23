#include "WiFiManager.h"
#include "ConfigManager.h"

bool WiFiManager::wifiConnected = false;

void WiFiManager::init() {
    WiFi.begin(Config::wifi.ssid, Config::wifi.password);
    
    unsigned long startTime = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - startTime < 10000) {
        delay(500);
    }
    
    wifiConnected = (WiFi.status() == WL_CONNECTED);
}

bool WiFiManager::isConnected() {
    return wifiConnected;
}

void WiFiManager::resetWiFi() {
    Config::reset();
    WiFi.disconnect(true);
    ESP.restart();
}
