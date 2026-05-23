#include "WiFiManager.h"
#include "LEDManager.h"
#include "BuzzerManager.h"
#include "config.h"
#include <Preferences.h>

Preferences preferences;

bool WiFiManager::wifiConnected = false;
bool WiFiManager::apMode = false;

void loadSystemConfig() {
    Preferences sysPref;
    sysPref.begin("system", true);

    // LED config
    LEDManager::numLeds = sysPref.getInt("ledCount", NUM_LEDS);
    LEDManager::setFocusColor(
        sysPref.getInt("focusR", DEFAULT_FOCUS_COLOR_R),
        sysPref.getInt("focusG", DEFAULT_FOCUS_COLOR_G),
        sysPref.getInt("focusB", DEFAULT_FOCUS_COLOR_B)
    );
    LEDManager::setBreakColor(
        sysPref.getInt("breakR", DEFAULT_BREAK_COLOR_R),
        sysPref.getInt("breakG", DEFAULT_BREAK_COLOR_G),
        sysPref.getInt("breakB", DEFAULT_BREAK_COLOR_B)
    );

    // Buzzer config
    BuzzerManager::enabled = sysPref.getBool("buzzerEnabled", true);

    sysPref.end();
}

void WiFiManager::init() {
    // 加载系统配置
    loadSystemConfig();

    preferences.begin("wifi", true);
    String savedSSID = preferences.getString("ssid", "");
    String savedPassword = preferences.getString("password", "");
    preferences.end();

    const char* useSSID = savedSSID.length() > 0 ? savedSSID.c_str() : DEFAULT_SSID;
    const char* usePassword = savedPassword.length() > 0 ? savedPassword.c_str() : DEFAULT_PASSWORD;

    WiFi.begin(useSSID, usePassword);

    unsigned long startTime = millis();
    Serial.print("Connecting to WiFi...");

    while (WiFi.status() != WL_CONNECTED && millis() - startTime < WIFI_CONNECT_TIMEOUT) {
        delay(500);
        Serial.print(".");
    }

    if (WiFi.status() == WL_CONNECTED) {
        wifiConnected = true;
        apMode = false;
        Serial.println("\nWiFi connected! IP: " + WiFi.localIP().toString());
    } else {
        Serial.println("\nWiFi timeout, starting AP...");
        WiFi.mode(WIFI_AP);
        WiFi.softAP(AP_SSID, AP_PASSWORD);
        apMode = true;
        Serial.println("AP started: " + WiFi.softAPIP().toString());
    }
}

void WiFiManager::handleClient() {
    // Handled by WebManager in the main loop
}

void WiFiManager::resetWiFi() {
    preferences.begin("wifi", false);
    preferences.clear();
    preferences.end();

    Preferences sysPref;
    sysPref.begin("system", false);
    sysPref.clear();
    sysPref.end();

    WiFi.disconnect(true);
    delay(500);
    ESP.restart();
}
