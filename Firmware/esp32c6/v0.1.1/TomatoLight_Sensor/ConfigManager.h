#include <Preferences.h>
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>

Preferences preferences;
WebServer server(80);
DNSServer dnsServer;

const byte DNS_PORT = 53;
const char* AP_SSID = "TomatoLight";
const char* AP_PASSWORD = "12345678";

namespace Config {
    struct LEDConfig {
        int pin = 18;
        int count = 4;
        int brightness = 128;
    };

    struct BuzzerConfig {
        int pin = 19;
        int volume = 128;
        int melodyType = 0;
    };

    struct SystemConfig {
        bool screenAlwaysOn = false;
    };

    LEDConfig led;
    BuzzerConfig buzzer;
    SystemConfig system;

    void load() {
        preferences.begin("tomato", true);
        led.count = preferences.getInt("led_count", 4);
        led.brightness = preferences.getInt("led_bright", 128);
        buzzer.pin = preferences.getInt("bz_pin", 19);
        buzzer.volume = preferences.getInt("bz_vol", 128);
        buzzer.melodyType = preferences.getInt("bz_melody", 0);
        system.screenAlwaysOn = preferences.getBool("sys_screen", false);
        preferences.end();
    }

    void save() {
        preferences.begin("tomato", false);
        preferences.putInt("led_count", led.count);
        preferences.putInt("led_bright", led.brightness);
        preferences.putInt("bz_pin", buzzer.pin);
        preferences.putInt("bz_vol", buzzer.volume);
        preferences.putInt("bz_melody", buzzer.melodyType);
        preferences.putBool("sys_screen", system.screenAlwaysOn);
        preferences.end();
    }

    void reset() {
        preferences.begin("tomato", false);
        preferences.clear();
        preferences.end();
        load();
    }
}

namespace WiFiManager {
    bool autoConnect() {
        WiFi.mode(WIFI_STA);
        WiFi.begin();
        for (int i = 0; i < 20; i++) {
            if (WiFi.status() == WL_CONNECTED) {
                return true;
            }
            delay(500);
        }
        return false;
    }

    void startConfigPortal() {
        WiFi.mode(WIFI_AP);
        WiFi.softAP(AP_SSID, AP_PASSWORD);
        delay(500);

        IPAddress apIP(192, 168, 4, 1);
        IPAddress subnet(255, 255, 255, 0);
        WiFi.softAPConfig(apIP, apIP, subnet);
        dnsServer.start(DNS_PORT, "*", apIP);
    }

    void handleRoot() {
        String html = R"rawliteral(
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Tomato Light Setup</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, sans-serif; background: #1a1a2e; color: #fff; padding: 20px; }
        .container { max-width: 400px; margin: 0 auto; }
        h1 { text-align: center; margin-bottom: 30px; color: #e94560; }
        .card { background: #16213e; border-radius: 15px; padding: 20px; margin-bottom: 20px; }
        label { display: block; margin-bottom: 8px; color: #ccc; }
        input, select { width: 100%; padding: 10px; border-radius: 8px; border: none; background: #0f3460; color: #fff; margin-bottom: 15px; }
        .btn { width: 100%; padding: 15px; border: none; border-radius: 10px; font-size: 1.1em; cursor: pointer; margin-top: 10px; }
        .btn-primary { background: #e94560; color: #fff; }
        .btn-secondary { background: #0f3460; color: #fff; }
        .nav { display: flex; gap: 10px; margin-bottom: 20px; }
        .nav a { flex: 1; text-align: center; padding: 10px; background: #0f3460; color: #fff; text-decoration: none; border-radius: 8px; }
        .nav a.active { background: #e94560; }
    </style>
</head>
<body>
    <div class="container">
        <h1>🍅 Tomato Light</h1>
        <div class="nav">
            <a href="/" class="active">WiFi</a>
            <a href="/led">LED</a>
            <a href="/buzzer">Sound</a>
        </div>
        <form method="POST" action="/save">
            <div class="card">
                <label>WiFi SSID</label>
                <input type="text" name="ssid" placeholder="WiFi Name" required>
                <label>Password</label>
                <input type="password" name="password" placeholder="WiFi Password">
                <button type="submit" class="btn btn-primary">Save & Connect</button>
            </div>
        </form>
    </div>
</body>
</html>
)rawliteral";
        server.send(200, "text/html", html);
    }

    void handleLED() {
        String html = R"rawliteral(
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>LED Settings</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, sans-serif; background: #1a1a2e; color: #fff; padding: 20px; }
        .container { max-width: 400px; margin: 0 auto; }
        h1 { text-align: center; margin-bottom: 30px; color: #e94560; }
        .card { background: #16213e; border-radius: 15px; padding: 20px; margin-bottom: 20px; }
        label { display: block; margin-bottom: 8px; color: #ccc; }
        input, select { width: 100%; padding: 10px; border-radius: 8px; border: none; background: #0f3460; color: #fff; margin-bottom: 15px; }
        .btn { width: 100%; padding: 15px; border: none; border-radius: 10px; font-size: 1.1em; cursor: pointer; margin-top: 10px; }
        .btn-primary { background: #e94560; color: #fff; }
        .nav { display: flex; gap: 10px; margin-bottom: 20px; }
        .nav a { flex: 1; text-align: center; padding: 10px; background: #0f3460; color: #fff; text-decoration: none; border-radius: 8px; }
        .nav a.active { background: #e94560; }
    </style>
</head>
<body>
    <div class="container">
        <h1>💡 LED Settings</h1>
        <div class="nav">
            <a href="/">WiFi</a>
            <a href="/led" class="active">LED</a>
            <a href="/buzzer">Sound</a>
        </div>
        <form method="POST" action="/save">
            <input type="hidden" name="page" value="led">
            <div class="card">
                <label>LED Count (1-12)</label>
                <input type="number" name="led_count" value=")rawliteral";
        html += String(Config::led.count);
        html += R"rawliteral(" min="1" max="12">
                <label>Brightness (0-255)</label>
                <input type="range" name="led_bright" min="0" max="255" value=")rawliteral";
        html += String(Config::led.brightness);
        html += R"rawliteral(">
                <button type="submit" class="btn btn-primary">Save</button>
            </div>
        </form>
    </div>
</body>
</html>
)rawliteral";
        server.send(200, "text/html", html);
    }

    void handleBuzzer() {
        String html = R"rawliteral(
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Sound Settings</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, sans-serif; background: #1a1a2e; color: #fff; padding: 20px; }
        .container { max-width: 400px; margin: 0 auto; }
        h1 { text-align: center; margin-bottom: 30px; color: #e94560; }
        .card { background: #16213e; border-radius: 15px; padding: 20px; margin-bottom: 20px; }
        label { display: block; margin-bottom: 8px; color: #ccc; }
        input, select { width: 100%; padding: 10px; border-radius: 8px; border: none; background: #0f3460; color: #fff; margin-bottom: 15px; }
        .btn { width: 100%; padding: 15px; border: none; border-radius: 10px; font-size: 1.1em; cursor: pointer; margin-top: 10px; }
        .btn-primary { background: #e94560; color: #fff; }
        .btn-secondary { background: #0f3460; color: #fff; }
        .nav { display: flex; gap: 10px; margin-bottom: 20px; }
        .nav a { flex: 1; text-align: center; padding: 10px; background: #0f3460; color: #fff; text-decoration: none; border-radius: 8px; }
        .nav a.active { background: #e94560; }
    </style>
</head>
<body>
    <div class="container">
        <h1>🔊 Sound Settings</h1>
        <div class="nav">
            <a href="/">WiFi</a>
            <a href="/led">LED</a>
            <a href="/buzzer" class="active">Sound</a>
        </div>
        <form method="POST" action="/save">
            <input type="hidden" name="page" value="buzzer">
            <div class="card">
                <label>Volume (0-255)</label>
                <input type="range" name="bz_vol" min="0" max="255" value=")rawliteral";
        html += String(Config::buzzer.volume);
        html += R"rawliteral(">
                <button type="submit" class="btn btn-primary">Save</button>
            </div>
        </form>
        <form method="POST" action="/test">
            <div class="card">
                <button type="submit" class="btn btn-secondary">Test Sound</button>
            </div>
        </form>
    </div>
</body>
</html>
)rawliteral";
        server.send(200, "text/html", html);
    }

    void handleSave() {
        String page = server.arg("page");

        if (page == "led") {
            Config::led.count = server.arg("led_count").toInt();
            Config::led.brightness = server.arg("led_bright").toInt();
        } else if (page == "buzzer") {
            Config::buzzer.volume = server.arg("bz_vol").toInt();
        } else {
            String ssid = server.arg("ssid");
            String password = server.arg("password");
            if (ssid.length() > 0) {
                preferences.begin("wifi", false);
                preferences.putString("ssid", ssid);
                preferences.putString("password", password);
                preferences.end();
                WiFi.begin(ssid.c_str(), password.c_str());
            }
        }

        Config::save();
        server.sendHeader("Location", "/" + page);
        server.send(302, "text/plain", "");
    }

    void handleTest() {
        server.send(200, "text/plain", "Testing buzzer...");
    }

    void init() {
        preferences.begin("wifi", true);
        String savedSSID = preferences.getString("ssid", "");
        String savedPassword = preferences.getString("password", "");
        preferences.end();

        if (savedSSID.length() > 0) {
            Serial.print("Connecting to WiFi: ");
            Serial.println(savedSSID);
            WiFi.begin(savedSSID.c_str(), savedPassword.c_str());
            for (int i = 0; i < 30; i++) {
                if (WiFi.status() == WL_CONNECTED) {
                    Serial.println("\nWiFi Connected!");
                    Serial.println(WiFi.localIP());
                    return;
                }
                delay(500);
            }
        }

        Serial.println("Starting Config Portal...");
        startConfigPortal();
        server.on("/", HTTP_GET, handleRoot);
        server.on("/led", HTTP_GET, handleLED);
        server.on("/buzzer", HTTP_GET, handleBuzzer);
        server.on("/save", HTTP_POST, handleSave);
        server.on("/test", HTTP_POST, handleTest);
        server.begin();
    }

    void handleClient() {
        dnsServer.processNextRequest();
        server.handleClient();
    }

    bool isConnected() {
        return WiFi.status() == WL_CONNECTED;
    }
}
