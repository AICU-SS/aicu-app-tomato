#pragma once
#include <WiFi.h>

namespace WiFiManager {
    extern bool wifiConnected;
    extern bool apMode;

    void init();
    void handleClient();
    void resetWiFi();
}
