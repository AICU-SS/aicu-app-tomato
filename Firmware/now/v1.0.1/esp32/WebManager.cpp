#include "WebManager.h"
#include "StateManager.h"
#include "LEDManager.h"
#include "WiFiManager.h"
#include "DemoManager.h"
#include "SensorManager.h"
#include "BuzzerManager.h"
#include "html.h"
#include <ArduinoJson.h>
#include <Preferences.h>

WebServer WebManager::server(80);

Preferences systemPrefs;

void handleRoot() {
    if (WiFiManager::apMode) {
        WebManager::server.send(200, "text/html; charset=utf-8", WebContent::configPage);
        return;
    }

    String html = WebContent::htmlHeader;
    html += WebContent::initContainer;
    html += WebContent::focusContainer;
    html += WebContent::breakContainer;
    html += WebContent::htmlFooter;

    WebManager::server.send(200, "text/html; charset=utf-8", html);
}

void handleWiFiConfig() {
    WebManager::server.send(200, "text/html; charset=utf-8", WebContent::configPage);
}

void handleApiStatus() {
    DynamicJsonDocument doc(512);

    unsigned long remaining = StateManager::calculateRemainingTime();

    doc["state"] = (int)StateManager::currentState;
    doc["stateText"] = StateManager::getStateText(StateManager::currentState);
    doc["remaining"] = remaining;
    doc["remainingMinutes"] = remaining / 60000;
    doc["remainingSeconds"] = (remaining % 60000) / 1000;
    doc["running"] = StateManager::isTimerRunning;
    doc["isFocusPhase"] = (StateManager::currentState == STATE_GREEN_FOCUS || StateManager::currentState == STATE_GREEN_WARNING);
    doc["isBreakPhase"] = (StateManager::currentState == STATE_YELLOW_BREAK || StateManager::currentState == STATE_YELLOW_WARNING || StateManager::currentState == STATE_YELLOW_FLASHING);
    doc["version"] = "v1.0.1";
    doc["focusCount"] = StateManager::focusCount;

    doc["wifiConnected"] = WiFiManager::wifiConnected;
    doc["apMode"] = WiFiManager::apMode;
    if (WiFiManager::wifiConnected) {
        doc["wifiSSID"] = WiFi.SSID();
        doc["wifiIP"] = WiFi.localIP().toString();
        doc["wifiRSSI"] = WiFi.RSSI();
    } else if (WiFiManager::apMode) {
        doc["apIP"] = WiFi.softAPIP().toString();
    }

    // Sensor data
    doc["temperature"] = SensorManager::getTemperature();
    doc["humidity"] = SensorManager::getHumidity();
    doc["motion"] = SensorManager::hasMotion();
    doc["dht11Available"] = SensorManager::isDHT11Available();

    String res;
    serializeJson(doc, res);
    WebManager::server.send(200, "application/json", res);
}

void handleApiSet() {
    if (!WebManager::server.hasArg("state")) {
        WebManager::server.send(400, "text/plain", "缺少参数");
        return;
    }

    if (StateManager::isTimerRunning) {
        WebManager::server.send(403, "text/plain", "已在运行");
        return;
    }

    String state = WebManager::server.arg("state");

    if (state == "FOCUS") {
        StateManager::setState(STATE_GREEN_FOCUS);
        WebManager::server.send(200, "text/plain", "OK");
    } else if (state == "ALERT") {
        BuzzerManager::playBeep();
        WebManager::server.send(200, "text/plain", "OK");
    } else {
        WebManager::server.send(400, "text/plain", "无效状态");
    }
}

void handleCommand() {
    if (!WebManager::server.hasArg("cmd")) {
        WebManager::server.send(400, "text/plain", "缺少参数");
        return;
    }

    String cmd = WebManager::server.arg("cmd");

    if (cmd == "start") {
        DemoManager::start();
        WebManager::server.send(200, "text/plain", "OK");
    } else if (cmd == "coin") {
        BuzzerManager::playCoinSound();
        LEDManager::coinLightEffect();
        WebManager::server.send(200, "text/plain", "OK");
    } else if (cmd == "mario") {
        BuzzerManager::playMarioVictory();
        WebManager::server.send(200, "text/plain", "OK");
    } else if (cmd == "status") {
        DynamicJsonDocument doc(256);
        doc["ledState"] = LEDManager::initialized;
        doc["systemState"] = (int)StateManager::currentState;
        doc["temperature"] = SensorManager::getTemperature();
        doc["humidity"] = SensorManager::getHumidity();
        doc["motion"] = SensorManager::hasMotion();
        if (WiFiManager::wifiConnected) {
            doc["wifiRssi"] = WiFi.RSSI();
        }
        String stateJson;
        serializeJson(doc, stateJson);
        WebManager::server.send(200, "application/json", "state:" + stateJson);
    } else {
        WebManager::server.send(400, "text/plain", "无效命令");
    }
}

void handleApiConfigGet() {
    Preferences pref;
    pref.begin("system", true);

    DynamicJsonDocument doc(512);
    doc["ssid"] = pref.getString("ssid", WiFi.SSID());
    doc["password"] = "";
    doc["ledEnabled"] = pref.getBool("ledEnabled", true);
    doc["ledCount"] = pref.getInt("ledCount", 30);
    doc["ledPin"] = pref.getInt("ledPin", 8);
    doc["buzzerEnabled"] = pref.getBool("buzzerEnabled", true);
    doc["buzzerPin"] = pref.getInt("buzzerPin", 19);
    doc["dht11Pin"] = pref.getInt("dht11Pin", 10);
    doc["pirPin"] = pref.getInt("pirPin", 11);
    doc["buttonPin"] = pref.getInt("buttonPin", 9);
    doc["focusR"] = pref.getInt("focusR", 0);
    doc["focusG"] = pref.getInt("focusG", 255);
    doc["focusB"] = pref.getInt("focusB", 0);
    doc["breakR"] = pref.getInt("breakR", 255);
    doc["breakG"] = pref.getInt("breakG", 255);
    doc["breakB"] = pref.getInt("breakB", 0);
    doc["pirDebounce"] = pref.getInt("pirDebounce", PIR_DEBOUNCE_MS);

    pref.end();

    String res;
    serializeJson(doc, res);
    WebManager::server.send(200, "application/json", res);
}

void handleApiConfigPost() {
    if (!WebManager::server.hasArg("plain")) {
        WebManager::server.send(400, "application/json", "{\"success\":false,\"error\":\"No data\"}");
        return;
    }

    String body = WebManager::server.arg("plain");
    DynamicJsonDocument doc(512);
    DeserializationError error = deserializeJson(doc, body);

    if (error) {
        WebManager::server.send(400, "application/json", "{\"success\":false,\"error\":\"Invalid JSON\"}");
        return;
    }

    Preferences pref;
    pref.begin("system", false);

    bool needsReboot = false;

    // WiFi config
    if (doc.containsKey("ssid")) {
        pref.putString("ssid", doc["ssid"].as<String>());
        needsReboot = true;
    }
    if (doc.containsKey("password")) {
        String pwd = doc["password"].as<String>();
        if (pwd.length() > 0) {
            pref.putString("password", pwd);
            needsReboot = true;
        }
    }

    // LED config
    if (doc.containsKey("ledEnabled")) {
        pref.putBool("ledEnabled", doc["ledEnabled"].as<bool>());
    }
    if (doc.containsKey("ledCount")) {
        pref.putInt("ledCount", doc["ledCount"].as<int>());
        LEDManager::numLeds = doc["ledCount"].as<int>();
    }
    if (doc.containsKey("ledPin")) {
        pref.putInt("ledPin", doc["ledPin"].as<int>());
    }

    // Buzzer config
    if (doc.containsKey("buzzerEnabled")) {
        BuzzerManager::enabled = doc["buzzerEnabled"].as<bool>();
        pref.putBool("buzzerEnabled", doc["buzzerEnabled"].as<bool>());
    }
    if (doc.containsKey("buzzerPin")) {
        pref.putInt("buzzerPin", doc["buzzerPin"].as<int>());
    }

    // Sensor pins
    if (doc.containsKey("dht11Pin")) {
        pref.putInt("dht11Pin", doc["dht11Pin"].as<int>());
    }
    if (doc.containsKey("pirPin")) {
        pref.putInt("pirPin", doc["pirPin"].as<int>());
    }

    // Button pin
    if (doc.containsKey("buttonPin")) {
        pref.putInt("buttonPin", doc["buttonPin"].as<int>());
    }

    // Colors
    if (doc.containsKey("focusR") && doc.containsKey("focusG") && doc.containsKey("focusB")) {
        LEDManager::setFocusColor(
            doc["focusR"].as<uint8_t>(),
            doc["focusG"].as<uint8_t>(),
            doc["focusB"].as<uint8_t>()
        );
        pref.putInt("focusR", doc["focusR"].as<int>());
        pref.putInt("focusG", doc["focusG"].as<int>());
        pref.putInt("focusB", doc["focusB"].as<int>());
    }
    if (doc.containsKey("breakR") && doc.containsKey("breakG") && doc.containsKey("breakB")) {
        LEDManager::setBreakColor(
            doc["breakR"].as<uint8_t>(),
            doc["breakG"].as<uint8_t>(),
            doc["breakB"].as<uint8_t>()
        );
        pref.putInt("breakR", doc["breakR"].as<int>());
        pref.putInt("breakG", doc["breakG"].as<int>());
        pref.putInt("breakB", doc["breakB"].as<int>());
    }

    // Sensitivity
    if (doc.containsKey("pirDebounce")) {
        SensorManager::setPirDebounce(doc["pirDebounce"].as<int>());
        pref.putInt("pirDebounce", doc["pirDebounce"].as<int>());
    }

    pref.end();

    DynamicJsonDocument resDoc(128);
    resDoc["success"] = true;
    resDoc["reboot"] = needsReboot;

    String res;
    serializeJson(resDoc, res);
    WebManager::server.send(200, "application/json", res);

    if (needsReboot) {
        delay(2000);
        ESP.restart();
    }
}

void handleApiConfigReset() {
    Preferences pref;
    pref.begin("system", false);
    pref.clear();
    pref.end();

    Preferences wifiPref;
    wifiPref.begin("wifi", false);
    wifiPref.clear();
    wifiPref.end();

    DynamicJsonDocument resDoc(64);
    resDoc["success"] = true;
    String res;
    serializeJson(resDoc, res);
    WebManager::server.send(200, "application/json", res);

    delay(1000);
    ESP.restart();
}

void handleConfigPost() {
    if (!WebManager::server.hasArg("ssid")) {
        WebManager::server.send(400, "text/plain", "缺少SSID");
        return;
    }

    String newSSID = WebManager::server.arg("ssid");
    String newPassword = WebManager::server.arg("password");

    Preferences pref;
    pref.begin("wifi", false);
    pref.putString("ssid", newSSID);
    pref.putString("password", newPassword);
    pref.end();

    WebManager::server.send(200, "text/plain", "配置已保存，设备将重启");

    delay(1000);
    ESP.restart();
}

void handleReset() {
    Preferences pref;
    pref.begin("wifi", false);
    pref.clear();
    pref.end();

    WebManager::server.send(200, "text/plain", "配置已重置");

    delay(1000);
    ESP.restart();
}

void WebManager::init() {
    server.on("/", HTTP_GET, handleRoot);
    server.on("/config", HTTP_GET, handleWiFiConfig);
    server.on("/config", HTTP_POST, handleConfigPost);
    server.on("/reset", HTTP_POST, handleReset);
    server.on("/api/status", HTTP_GET, handleApiStatus);
    server.on("/api/set", HTTP_GET, handleApiSet);
    server.on("/api/command", HTTP_GET, handleCommand);
    server.on("/api/config", HTTP_GET, handleApiConfigGet);
    server.on("/api/config", HTTP_POST, handleApiConfigPost);
    server.on("/api/config/reset", HTTP_POST, handleApiConfigReset);

    server.begin();
    Serial.println("Web Server started");
}

void WebManager::handleClient() {
    server.handleClient();
}
