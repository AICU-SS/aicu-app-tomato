#pragma once
#include <WiFi.h>

namespace WiFiManager {
    extern bool wifiConnected;

    void init();
    bool isConnected();
    void resetWiFi();
}
