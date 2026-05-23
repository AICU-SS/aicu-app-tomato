#include "WebManager.h"
#include "Sensor.h"

WebServer WebManager::server(80);

void handleRoot() {
    String html = "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Tomato Light</title></head><body>";
    html += "<h1>🍅 Tomato Light v0.1.1</h1>";
    html += "<p>IP: " + WiFi.localIP().toString() + "</p>";
    html += "<p>Temperature: " + String(Sensor::getTemperature()) + "C</p>";
    html += "<p>Humidity: " + String(Sensor::getHumidity()) + "%</p>";
    html += "<p>Motion: " + String(Sensor::hasMotion() ? "Detected" : "None") + "</p>";
    html += "</body></html>";
    WebManager::server.send(200, "text/html", html);
}

void WebManager::init() {
    server.on("/", HTTP_GET, handleRoot);
    server.begin();
}

void WebManager::handleClient() {
    server.handleClient();
}
