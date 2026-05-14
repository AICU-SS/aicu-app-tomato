#include <Preferences.h>
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>

Preferences preferences;
WebServer server(80);
DNSServer dnsServer;

const byte DNS_PORT = 53;
const char* AP_SSID = "PomodoroLight";
const char* AP_PASSWORD = "12345678";

namespace Config {
    struct LEDConfig {
        int pin = 18;
        int count = 4;
        int breathSpeed = 20;
        int breathMin = 50;
    };

    struct BuzzerConfig {
        int pin = 19;
        int volume = 128;
        int melodyType = 0;
    };

    struct DisplayConfig {
        int type = 0;
        int sck = 4;
        int mosi = 5;
        int dc = 7;
        int rst = 6;
        int cs = 15;
    };

    struct SystemConfig {
        int focusDuration = 25;
        int breakDuration = 5;
        bool screenAlwaysOn = false;
    };

    LEDConfig led;
    BuzzerConfig buzzer;
    DisplayConfig display;
    SystemConfig system;

    const char* melodyNames[] = {
        "Mario Coin",
        "Mario Victory",
        "Mario Pipe",
        "Beep Simple"
    };

    const char* displayNames[] = {
        "SSD1306 128x64",
        "SH1106 128x64",
        "None (LED Only)"
    };

    void load() {
        preferences.begin("pomodoro", true);
        led.count = preferences.getInt("led_count", 4);
        led.breathSpeed = preferences.getInt("led_speed", 20);
        led.breathMin = preferences.getInt("led_min", 50);
        buzzer.pin = preferences.getInt("bz_pin", 19);
        buzzer.volume = preferences.getInt("bz_vol", 128);
        buzzer.melodyType = preferences.getInt("bz_melody", 0);
        display.type = preferences.getInt("disp_type", 0);
        display.sck = preferences.getInt("disp_sck", 4);
        display.mosi = preferences.getInt("disp_mosi", 5);
        display.dc = preferences.getInt("disp_dc", 7);
        display.rst = preferences.getInt("disp_rst", 6);
        display.cs = preferences.getInt("disp_cs", 15);
        system.focusDuration = preferences.getInt("sys_focus", 25);
        system.breakDuration = preferences.getInt("sys_break", 5);
        system.screenAlwaysOn = preferences.getBool("sys_screen", false);
        preferences.end();
    }

    void save() {
        preferences.begin("pomodoro", false);
        preferences.putInt("led_count", led.count);
        preferences.putInt("led_speed", led.breathSpeed);
        preferences.putInt("led_min", led.breathMin);
        preferences.putInt("bz_pin", buzzer.pin);
        preferences.putInt("bz_vol", buzzer.volume);
        preferences.putInt("bz_melody", buzzer.melodyType);
        preferences.putInt("disp_type", display.type);
        preferences.putInt("disp_sck", display.sck);
        preferences.putInt("disp_mosi", display.mosi);
        preferences.putInt("disp_dc", display.dc);
        preferences.putInt("disp_rst", display.rst);
        preferences.putInt("disp_cs", display.cs);
        preferences.putInt("sys_focus", system.focusDuration);
        preferences.putInt("sys_break", system.breakDuration);
        preferences.putBool("sys_screen", system.screenAlwaysOn);
        preferences.end();
    }

    void reset() {
        preferences.begin("pomodoro", false);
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

        Serial.println("Config portal started");
        Serial.print("AP SSID: ");
        Serial.println(AP_SSID);
        Serial.print("AP Password: ");
        Serial.println(AP_PASSWORD);
        Serial.print("AP IP: ");
        Serial.println(apIP);
    }

    void handleRoot() {
        String html = R"rawliteral(
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Pomodoro Light Setup</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, sans-serif; background: #1a1a2e; color: #fff; padding: 20px; }
        .container { max-width: 600px; margin: 0 auto; }
        h1 { text-align: center; margin-bottom: 30px; color: #e94560; }
        .card { background: #16213e; border-radius: 15px; padding: 20px; margin-bottom: 20px; }
        .card h2 { color: #0f3460; margin-bottom: 15px; font-size: 1.2em; }
        label { display: block; margin-bottom: 8px; color: #ccc; }
        input, select { width: 100%; padding: 10px; border-radius: 8px; border: none; background: #0f3460; color: #fff; margin-bottom: 15px; }
        input[type="range"] { background: transparent; }
        .btn { width: 100%; padding: 15px; border: none; border-radius: 10px; font-size: 1.1em; cursor: pointer; margin-top: 10px; }
        .btn-primary { background: #e94560; color: #fff; }
        .btn-secondary { background: #0f3460; color: #fff; }
        .btn:hover { opacity: 0.9; }
        .value-display { display: inline-block; min-width: 30px; text-align: center; }
        .status { text-align: center; padding: 15px; border-radius: 10px; margin-bottom: 20px; }
        .status.success { background: #00b894; }
        .status.error { background: #e94560; }
        .section { border-left: 4px solid #e94560; padding-left: 15px; margin: 20px 0; }
        .nav { display: flex; gap: 10px; margin-bottom: 20px; }
        .nav a { flex: 1; text-align: center; padding: 10px; background: #0f3460; color: #fff; text-decoration: none; border-radius: 8px; }
        .nav a.active { background: #e94560; }
    </style>
</head>
<body>
    <div class="container">
        <h1>🍅 Pomodoro Light</h1>
        <div class="status success" id="statusMsg">Setup Mode</div>

        <div class="nav">
            <a href="/" class="active">WiFi</a>
            <a href="/led">LED</a>
            <a href="/buzzer">Buzzer</a>
            <a href="/display">Display</a>
            <a href="/system">System</a>
        </div>
)rawliteral";

        html += R"rawliteral(
        <form method="POST" action="/save">
            <div class="card">
                <h2>📶 WiFi Configuration</h2>
                <label>SSID</label>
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
        .container { max-width: 600px; margin: 0 auto; }
        h1 { text-align: center; margin-bottom: 30px; color: #e94560; }
        .card { background: #16213e; border-radius: 15px; padding: 20px; margin-bottom: 20px; }
        label { display: block; margin-bottom: 8px; color: #ccc; }
        input, select { width: 100%; padding: 10px; border-radius: 8px; border: none; background: #0f3460; color: #fff; margin-bottom: 15px; }
        input[type="range"] { background: transparent; }
        .btn { width: 100%; padding: 15px; border: none; border-radius: 10px; font-size: 1.1em; cursor: pointer; margin-top: 10px; }
        .btn-primary { background: #e94560; color: #fff; }
        .btn-secondary { background: #0f3460; color: #fff; }
        .nav { display: flex; gap: 10px; margin-bottom: 20px; }
        .nav a { flex: 1; text-align: center; padding: 10px; background: #0f3460; color: #fff; text-decoration: none; border-radius: 8px; }
        .nav a.active { background: #e94560; }
        .value-display { display: inline-block; min-width: 30px; text-align: center; color: #e94560; }
    </style>
    <script>
        function updateValue(id, val) { document.getElementById(id).innerText = val; }
    </script>
</head>
<body>
    <div class="container">
        <h1>💡 LED Settings</h1>
        <div class="nav">
            <a href="/">WiFi</a>
            <a href="/led" class="active">LED</a>
            <a href="/buzzer">Buzzer</a>
            <a href="/display">Display</a>
            <a href="/system">System</a>
        </div>
        <form method="POST" action="/save">
            <input type="hidden" name="page" value="led">
            <div class="card">
                <h2>LED Configuration</h2>
                <label>LED Count: <span class="value-display" id="ledCountVal">)rawliteral";
        html += String(Config::led.count);
        html += R"rawliteral(</span></label>
                <input type="range" name="led_count" min="1" max="12" value=")rawliteral";
        html += String(Config::led.count);
        html += R"rawliteral(" oninput="updateValue('ledCountVal', this.value)">
                
                <label>Breath Speed: <span class="value-display" id="speedVal">)rawliteral";
        html += String(Config::led.breathSpeed);
        html += R"rawliteral(</span></label>
                <input type="range" name="led_speed" min="5" max="100" value=")rawliteral";
        html += String(Config::led.breathSpeed);
        html += R"rawliteral(" oninput="updateValue('speedVal', this.value)">
                
                <label>Min Brightness: <span class="value-display" id="minVal">)rawliteral";
        html += String(Config::led.breathMin);
        html += R"rawliteral(</span></label>
                <input type="range" name="led_min" min="10" max="100" value=")rawliteral";
        html += String(Config::led.breathMin);
        html += R"rawliteral(" oninput="updateValue('minVal', this.value)">
                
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
    <title>Buzzer Settings</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, sans-serif; background: #1a1a2e; color: #fff; padding: 20px; }
        .container { max-width: 600px; margin: 0 auto; }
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
        <h1>🔊 Buzzer Settings</h1>
        <div class="nav">
            <a href="/">WiFi</a>
            <a href="/led">LED</a>
            <a href="/buzzer" class="active">Buzzer</a>
            <a href="/display">Display</a>
            <a href="/system">System</a>
        </div>
        <form method="POST" action="/save">
            <input type="hidden" name="page" value="buzzer">
            <div class="card">
                <h2>Melody Selection</h2>
                <label>Success Melody</label>
                <select name="bz_melody">
                    <option value="0">Mario Coin</option>
                    <option value="1">Mario Victory</option>
                    <option value="2">Mario Pipe</option>
                    <option value="3">Simple Beep</option>
                </select>
                <label>Volume: )rawliteral";
        html += String(Config::buzzer.volume);
        html += R"rawliteral(</label>
                <input type="range" name="bz_vol" min="0" max="255" value=")rawliteral";
        html += String(Config::buzzer.volume);
        html += R"rawliteral(">
                <button type="submit" class="btn btn-primary">Save</button>
            </div>
            <div class="card">
                <h2>Melody Editor</h2>
                <label>Note Format: freq,duration;freq,duration;...</label>
                <input type="text" name="melody_data" placeholder="523,150;659,150;784,150" value="523,150;659,150;784,150">
                <button type="button" class="btn btn-secondary" onclick="playMelody()">Test</button>
            </div>
        </form>
    </div>
    <script>
        function playMelody() {
            fetch('/test?melody=' + document.querySelector('[name="melody_data"]').value);
        }
    </script>
</body>
</html>
)rawliteral";
        server.send(200, "text/html", html);
    }

    void handleDisplay() {
        String html = R"rawliteral(
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Display Settings</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, sans-serif; background: #1a1a2e; color: #fff; padding: 20px; }
        .container { max-width: 600px; margin: 0 auto; }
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
        <h1>🖥️ Display Settings</h1>
        <div class="nav">
            <a href="/">WiFi</a>
            <a href="/led">LED</a>
            <a href="/buzzer">Buzzer</a>
            <a href="/display" class="active">Display</a>
            <a href="/system">System</a>
        </div>
        <form method="POST" action="/save">
            <input type="hidden" name="page" value="display">
            <div class="card">
                <h2>Display Type</h2>
                <label>Display Module</label>
                <select name="disp_type">
                    <option value="0">SSD1306 128x64 SPI</option>
                    <option value="1">SH1106 128x64 SPI</option>
                    <option value="2">None (LED Only)</option>
                </select>
                
                <h2 style="margin-top:20px;">GPIO Pins</h2>
                <label>SCK Pin</label>
                <input type="number" name="disp_sck" value=")rawliteral";
        html += String(Config::display.sck);
        html += R"rawliteral(" min="0" max="48">
                <label>MOSI Pin</label>
                <input type="number" name="disp_mosi" value=")rawliteral";
        html += String(Config::display.mosi);
        html += R"rawliteral(" min="0" max="48">
                <label>DC Pin</label>
                <input type="number" name="disp_dc" value=")rawliteral";
        html += String(Config::display.dc);
        html += R"rawliteral(" min="0" max="48">
                <label>RST Pin</label>
                <input type="number" name="disp_rst" value=")rawliteral";
        html += String(Config::display.rst);
        html += R"rawliteral(" min="0" max="48">
                <label>CS Pin</label>
                <input type="number" name="disp_cs" value=")rawliteral";
        html += String(Config::display.cs);
        html += R"rawliteral(" min="0" max="48">
                
                <button type="submit" class="btn btn-primary">Save</button>
            </div>
        </form>
    </div>
</body>
</html>
)rawliteral";
        server.send(200, "text/html", html);
    }

    void handleSystem() {
        String html = R"rawliteral(
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>System Settings</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, sans-serif; background: #1a1a2e; color: #fff; padding: 20px; }
        .container { max-width: 600px; margin: 0 auto; }
        h1 { text-align: center; margin-bottom: 30px; color: #e94560; }
        .card { background: #16213e; border-radius: 15px; padding: 20px; margin-bottom: 20px; }
        label { display: block; margin-bottom: 8px; color: #ccc; }
        input, select { width: 100%; padding: 10px; border-radius: 8px; border: none; background: #0f3460; color: #fff; margin-bottom: 15px; }
        .btn { width: 100%; padding: 15px; border: none; border-radius: 10px; font-size: 1.1em; cursor: pointer; margin-top: 10px; }
        .btn-primary { background: #e94560; color: #fff; }
        .btn-danger { background: #e74c3c; color: #fff; }
        .nav { display: flex; gap: 10px; margin-bottom: 20px; }
        .nav a { flex: 1; text-align: center; padding: 10px; background: #0f3460; color: #fff; text-decoration: none; border-radius: 8px; }
        .nav a.active { background: #e94560; }
    </style>
</head>
<body>
    <div class="container">
        <h1>⚙️ System Settings</h1>
        <div class="nav">
            <a href="/">WiFi</a>
            <a href="/led">LED</a>
            <a href="/buzzer">Buzzer</a>
            <a href="/display">Display</a>
            <a href="/system" class="active">System</a>
        </div>
        <form method="POST" action="/save">
            <input type="hidden" name="page" value="system">
            <div class="card">
                <h2>Timer Settings</h2>
                <label>Focus Duration (minutes)</label>
                <input type="number" name="sys_focus" value=")rawliteral";
        html += String(Config::system.focusDuration);
        html += R"rawliteral(" min="1" max="60">
                <label>Break Duration (minutes)</label>
                <input type="number" name="sys_break" value=")rawliteral";
        html += String(Config::system.breakDuration);
        html += R"rawliteral(" min="1" max="30">
            </div>
            <div class="card">
                <h2>Display Options</h2>
                <label>
                    <input type="checkbox" name="sys_screen" )rawliteral";
        html += Config::system.screenAlwaysOn ? "checked" : "";
        html += R"rawliteral(> Screen Always On
                </label>
            </div>
            <button type="submit" class="btn btn-primary">Save</button>
        </form>
        <form method="POST" action="/reset">
            <button type="submit" class="btn btn-danger" onclick="return confirm('Reset all settings?')">Reset All</button>
        </form>
        <div class="card" style="margin-top:20px;">
            <h2>Device Info</h2>
            <p>Chip: ESP32-C6</p>
            <p>Flash: )rawliteral";
        html += String(ESP.getFlashChipSize() / 1024 / 1024) + "MB";
        html += R"rawliteral(</p>
            <p>Free RAM: )rawliteral";
        html += String(ESP.getFreeHeap() / 1024) + "KB";
        html += R"rawliteral(</p>
        </div>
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
            Config::led.breathSpeed = server.arg("led_speed").toInt();
            Config::led.breathMin = server.arg("led_min").toInt();
        } else if (page == "buzzer") {
            Config::buzzer.melodyType = server.arg("bz_melody").toInt();
            Config::buzzer.volume = server.arg("bz_vol").toInt();
        } else if (page == "display") {
            Config::display.type = server.arg("disp_type").toInt();
            Config::display.sck = server.arg("disp_sck").toInt();
            Config::display.mosi = server.arg("disp_mosi").toInt();
            Config::display.dc = server.arg("disp_dc").toInt();
            Config::display.rst = server.arg("disp_rst").toInt();
            Config::display.cs = server.arg("disp_cs").toInt();
        } else if (page == "system") {
            Config::system.focusDuration = server.arg("sys_focus").toInt();
            Config::system.breakDuration = server.arg("sys_break").toInt();
            Config::system.screenAlwaysOn = server.arg("sys_screen") == "on";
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

    void handleReset() {
        Config::reset();
        server.sendHeader("Location", "/");
        server.send(302, "text/plain", "");
    }

    void handleTest() {
        String melody = server.arg("melody");
        server.send(200, "text/plain", "Playing: " + melody);
    }

    void init() {
        preferences.begin("wifi", true);
        String savedSSID = preferences.getString("ssid", "");
        String savedPass = preferences.getString("password", "");
        preferences.end();

        if (savedSSID.length() > 0) {
            Serial.print("Connecting to saved WiFi: ");
            Serial.println(savedSSID);
            WiFi.begin(savedSSID.c_str(), savedPass.c_str());

            for (int i = 0; i < 30; i++) {
                if (WiFi.status() == WL_CONNECTED) {
                    Serial.println("\nWiFi Connected!");
                    Serial.print("IP: ");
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
        server.on("/display", HTTP_GET, handleDisplay);
        server.on("/system", HTTP_GET, handleSystem);
        server.on("/save", HTTP_POST, handleSave);
        server.on("/reset", HTTP_POST, handleReset);
        server.on("/test", handleTest);
        server.begin();
    }

    void handleClient() {
        dnsServer.processNextRequest();
        server.handleClient();
    }

    bool isConnected() {
        return WiFi.status() == WL_CONNECTED;
    }

    const char* getSSID() {
        return WiFi.SSID().c_str();
    }

    IPAddress getIP() {
        return WiFi.localIP();
    }
}
