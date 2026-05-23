#include "WiFiManager.h"
#include "Config.h"

WebServer server(80);
DNSServer dnsServer;

const byte DNS_PORT = 53;
const char* AP_SSID = "TomatoLight";
const char* AP_PASSWORD = "12345678";

namespace WiFiManager {
    bool apMode = false;

    void handleRoot() {
        String html = "<html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Tomato Light</title><style>body{font-family:sans-serif;margin:20px;background:#f0f0f0;}.box{max-width:320px;margin:0 auto;background:white;padding:20px;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,0.1);}h1{text-align:center;color:#e94560;margin-bottom:20px;}.nav{display:flex;margin-bottom:20px;}.nav a{flex:1;text-align:center;padding:10px;background:#eee;text-decoration:none;color:#333;border-radius:4px;margin:0 5px;}.nav a.active{background:#e94560;color:white;}.card{margin-bottom:15px;padding:15px;background:#f8f8f8;border-radius:4px;}.btn{width:100%;padding:12px;border:none;border-radius:4px;font-size:16px;cursor:pointer;margin-top:10px;}.btn-primary{background:#e94560;color:white;}.btn-secondary{background:#eee;color:#333;}</style></head><body><div class='box'><h1>🍅 Tomato Light</h1><div class='nav'><a href='/' class='active'>Status</a><a href='/config'>Config</a></div><div class='card'><p>IP: " + WiFi.localIP().toString() + "</p><p>Temp: " + String(SensorManager::getTemperature()) + "C</p><p>Humid: " + String(SensorManager::getHumidity()) + "%</p><p>Motion: " + String(SensorManager::hasMotion() ? "Yes" : "No") + "</p></div></div></body></html>";
        server.send(200, "text/html", html);
    }

    void handleConfig() {
        String html = "<html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Config</title><style>body{font-family:sans-serif;margin:20px;background:#f0f0f0;}.box{max-width:320px;margin:0 auto;background:white;padding:20px;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,0.1);}h1{text-align:center;color:#e94560;margin-bottom:20px;}.nav{display:flex;margin-bottom:20px;}.nav a{flex:1;text-align:center;padding:10px;background:#eee;text-decoration:none;color:#333;border-radius:4px;margin:0 5px;}.nav a.active{background:#e94560;color:white;}.card{margin-bottom:15px;padding:15px;background:#f8f8f8;border-radius:4px;}.btn{width:100%;padding:12px;border:none;border-radius:4px;font-size:16px;cursor:pointer;margin-top:10px;}.btn-primary{background:#e94560;color:white;}.btn-secondary{background:#eee;color:#333;}label{display:block;margin:10px 0 5px;}select,input{width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;}</style></head><body><div class='box'><h1>⚙️ Config</h1><div class='nav'><a href='/'>Status</a><a href='/config' class='active'>Config</a></div><form method='POST' action='/save'><div class='card'><label>Sensor:</label><select name='sensor_enabled'><option value='true'" + String(Config::sensor.enabled ? " selected" : "") + ">On</option><option value='false'" + String(!Config::sensor.enabled ? " selected" : "") + ">Off</option></select><label>LED:</label><select name='led_enabled'><option value='true'" + String(Config::led.enabled ? " selected" : "") + ">On</option><option value='false'" + String(!Config::led.enabled ? " selected" : "") + ">Off</option></select><label>Buzzer:</label><select name='buzzer_enabled'><option value='true'" + String(Config::buzzer.enabled ? " selected" : "") + ">On</option><option value='false'" + String(!Config::buzzer.enabled ? " selected" : "") + ">Off</option></select><label>Brightness: " + String(Config::led.brightness) + "</label><input type='range' name='led_brightness' min='0' max='255' value='" + String(Config::led.brightness) + "'></div><button type='submit' class='btn btn-primary'>Save</button></form><form method='POST' action='/reset'><button type='submit' class='btn btn-secondary'>Reset All</button></form></div></body></html>";
        server.send(200, "text/html", html);
    }

    void handleSave() {
        Config::sensor.enabled = server.arg("sensor_enabled") == "true";
        Config::led.enabled = server.arg("led_enabled") == "true";
        Config::buzzer.enabled = server.arg("buzzer_enabled") == "true";
        Config::led.brightness = server.arg("led_brightness").toInt();
        Config::save();
        server.sendHeader("Location", "/config");
        server.send(302, "text/plain", "");
    }

    void handleReset() {
        Config::reset();
        server.sendHeader("Location", "/config");
        server.send(302, "text/plain", "");
    }

    void handleAPIStatus() {
        unsigned long uptimeSec = millis() / 1000;
        int hours = uptimeSec / 3600;
        int minutes = (uptimeSec % 3600) / 60;
        int seconds = uptimeSec % 60;
        char uptimeStr[32];
        snprintf(uptimeStr, sizeof(uptimeStr), "%02d:%02d:%02d", hours, minutes, seconds);
        String json = "{\"ip\":\"" + WiFi.localIP().toString() + "\",";
        json += "\"rssi\":" + String(WiFi.RSSI()) + ",";
        json += "\"uptime\":\"" + String(uptimeStr) + "\",";
        json += "\"temperature\":" + String(SensorManager::getTemperature()) + ",";
        json += "\"humidity\":" + String(SensorManager::getHumidity()) + ",";
        json += "\"motion\":" + String(SensorManager::hasMotion() ? "true" : "false") + ",";
        json += "\"sensor\":" + String(Config::sensor.enabled ? "true" : "false") + ",";
        json += "\"led\":" + String(Config::led.enabled ? "true" : "false") + ",";
        json += "\"buzzer\":" + String(Config::buzzer.enabled ? "true" : "false") + "}";
        server.send(200, "application/json", json);
    }

    bool autoConnect() {
        WiFi.mode(WIFI_STA);
        preferences.begin("wifi", true);
        String savedSSID = preferences.getString("ssid", "");
        String savedPassword = preferences.getString("password", "");
        preferences.end();

        if (savedSSID.length() > 0) {
            WiFi.begin(savedSSID.c_str(), savedPassword.c_str());
            for (int i = 0; i < 30; i++) {
                if (WiFi.status() == WL_CONNECTED) return true;
                delay(500);
            }
        }
        return false;
    }

    void startConfigPortal() {
        apMode = true;
        WiFi.mode(WIFI_AP);
        WiFi.softAP(AP_SSID, AP_PASSWORD);
        delay(500);
        IPAddress apIP(192, 168, 4, 1);
        IPAddress subnet(255, 255, 255, 0);
        WiFi.softAPConfig(apIP, apIP, subnet);
        dnsServer.start(DNS_PORT, "*", apIP);
    }

    void handleWiFiConfig() {
        String html = "<html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>WiFi Setup</title><style>body{font-family:sans-serif;margin:20px;background:#f0f0f0;}.box{max-width:320px;margin:0 auto;background:white;padding:20px;border-radius:8px;}h1{text-align:center;color:#e94560;margin-bottom:20px;}.card{margin-bottom:15px;padding:15px;background:#f8f8f8;border-radius:4px;}.btn{width:100%;padding:12px;border:none;border-radius:4px;font-size:16px;background:#e94560;color:white;cursor:pointer;margin-top:10px;}label{display:block;margin:10px 0 5px;}input{width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;}</style></head><body><div class='box'><h1>🍅 Tomato Light</h1><form method='POST' action='/wifisave'><div class='card'><label>WiFi SSID:</label><input type='text' name='ssid' required><label>Password:</label><input type='password' name='password'></div><button type='submit' class='btn'>Save & Connect</button></form></div></body></html>";
        server.send(200, "text/html", html);
    }

    void handleWiFiSave() {
        String ssid = server.arg("ssid");
        String password = server.arg("password");
        preferences.begin("wifi", false);
        preferences.putString("ssid", ssid);
        preferences.putString("password", password);
        preferences.end();
        server.send(200, "text/html", "<html><body style='text-align:center;padding:50px;font-family:sans-serif;'><h1>Connecting...</h1><p>Please wait...</p></body></html>");
        delay(1000);
        ESP.restart();
    }

    void handleWiFiReset() {
        preferences.begin("wifi", false);
        preferences.clear();
        preferences.end();
        server.send(200, "text/html", "<html><body style='text-align:center;padding:50px;font-family:sans-serif;'><h1>Reset...</h1></body></html>");
        delay(500);
        ESP.restart();
    }

    bool init() {
        if (autoConnect()) {
            apMode = false;
            server.on("/", HTTP_GET, handleRoot);
            server.on("/config", HTTP_GET, handleConfig);
            server.on("/save", HTTP_POST, handleSave);
            server.on("/reset", HTTP_POST, handleReset);
            server.on("/api/status", HTTP_GET, handleAPIStatus);
            server.on("/wifi/config", HTTP_GET, handleWiFiConfig);
            server.on("/wifi/save", HTTP_POST, handleWiFiSave);
            server.on("/wifi/reset", HTTP_POST, handleWiFiReset);
            server.begin();
            return true;
        } else {
            startConfigPortal();
            server.on("/", HTTP_GET, handleWiFiConfig);
            server.on("/wifisave", HTTP_POST, handleWiFiSave);
            server.begin();
            return false;
        }
    }

    void handleClient() {
        if (apMode) dnsServer.processNextRequest();
        server.handleClient();
    }

    bool isConnected() {
        return WiFi.status() == WL_CONNECTED;
    }

    void resetWiFi() {
        preferences.begin("wifi", false);
        preferences.clear();
        preferences.end();
        ESP.restart();
    }
}