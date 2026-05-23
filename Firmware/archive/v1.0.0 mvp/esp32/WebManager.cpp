#include "WebManager.h"
#include "StateManager.h"
#include "LEDManager.h"
#include "WiFiManager.h"
#include "DemoManager.h"
#include "html.h"
#include <ArduinoJson.h>
#include <Preferences.h>

WebServer WebManager::server(80);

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
    doc["version"] = "v1.0.0";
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
    } else if (cmd == "status") {
        DynamicJsonDocument doc(256);
        doc["ledState"] = true;
        doc["systemState"] = (int)StateManager::currentState;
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

    server.begin();
    Serial.println("Web Server started");
}

void WebManager::handleClient() {
    server.handleClient();
}
