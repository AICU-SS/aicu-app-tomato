#pragma once
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>

extern WebServer server;

namespace WiFiManager {
    bool init();
    void handleClient();
    bool isConnected();
    String getIPAddress();
    void resetWiFi();
}