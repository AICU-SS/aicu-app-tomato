#pragma once
#include <WiFi.h>
#include <WebServer.h>

namespace WiFiManager {
    bool init();
    void handleClient();
    bool isConnected();
    void resetWiFi();
}