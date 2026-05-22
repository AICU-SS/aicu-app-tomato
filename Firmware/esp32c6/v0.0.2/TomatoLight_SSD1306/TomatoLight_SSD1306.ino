#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Preferences.h>
#include <SPI.h>

// 传感器模块
#include "DHT11.h"
#include "PIR.h"

#define FW_VERSION "V0.0.1"
#define HW_MODEL "TomatoLight-ESP32C6"
#define HW_SPEC "ESP32C6 | SSD1306 128x64 | 4xRGB | Buzzer"

#define AP_SSID "TomatoLight-AP"
#define AP_PASSWORD "12345678"
#define WIFI_CONNECT_TIMEOUT 15000
#define LONG_PRESS_TIME 3000
#define SOFT_RESET_TIME 5000

Preferences preferences;

#define BUTTON_PIN 9
#define LED_PIN 8
#define BUZZER_PIN 19
#define NUM_LEDS 4

#define BUZZER_RESOLUTION 8
#define BUZZER_FREQ 5000

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64

#define OLED_CLK  23
#define OLED_MOSI 22
#define OLED_DC   20
#define OLED_RST  21
#define OLED_CS   -1  // 不使用片选


Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, OLED_MOSI, OLED_CLK, OLED_DC, OLED_RST, OLED_CS);
char wifiSSID[64] = "";
char wifiPassword[64] = "";
bool isAPMode = false;
unsigned long buttonPressStart = 0;
bool isLongPressing = false;
uint8_t ledBrightness = 200;
uint8_t focusLedR = 0;
uint8_t focusLedG = 255;
uint8_t focusLedB = 0;
uint8_t breakLedR = 255;
uint8_t breakLedG = 255;
uint8_t breakLedB = 0;
bool ledEnabled = true;
bool buzzerEnabled = true;

Adafruit_NeoPixel pixels(NUM_LEDS, LED_PIN, NEO_GRB + NEO_KHZ800);
WebServer server(80);

// 传感器对象
DHT11 dht11(DHT11_DEFAULT_PIN);
PIR pir(PIR_DEFAULT_PIN);

enum TimerState {
    IDLE,
    FOCUS,
    BREAK,
    COMPLETED
};

TimerState currentState = IDLE;
unsigned long startTime = 0;
const unsigned long FOCUS_DURATION = 25 * 60 * 1000;
const unsigned long BREAK_DURATION = 5 * 60 * 1000;
bool timerLocked = false;

uint16_t breathPhase = 0;
uint8_t breathBrightness = 0;
bool breathDirection = true;
int breathStep = 5;
unsigned long lastBreathUpdate = 0;
bool buttonPressed = false;
unsigned long lastButtonTime = 0;
const unsigned long DEBOUNCE_DELAY = 200;

bool screenOn = false;
bool displayEnabled = true;
unsigned long lastScreenOnTime = 0;
const unsigned long SCREEN_INTERVAL = 10 * 60 * 1000;
const unsigned long SCREEN_DURATION = 30 * 1000;

#define MAX_STARS 8
#define MAX_RAINS 15
int starX[MAX_STARS];
int starY[MAX_STARS];
int starLen[MAX_STARS];
int rainX[MAX_RAINS];
int rainY[MAX_RAINS];
int rainLen[MAX_RAINS];
unsigned long lastAnimUpdate = 0;

void drawMeteorRain() {
    for (int i = 0; i < MAX_STARS; i++) {
        if (starY[i] < 16) {
            for (int j = 0; j < starLen[i]; j++) {
                int drawY = starY[i] + j;
                int drawX = starX[i] - j;
                if (drawX >= 0 && drawX < 128 && drawY >= 0 && drawY < 16) {
                    display.drawPixel(drawX, drawY, SSD1306_WHITE);
                }
            }
        }
    }
}

void updateMeteorRain() {
    for (int i = 0; i < MAX_STARS; i++) {
        starX[i] -= 2;
        starY[i] += 1;
        if (starX[i] < 0 || starY[i] >= 16) {
            starX[i] = random(20, 128);
            starY[i] = 0;
            starLen[i] = random(3, 8);
        }
    }
}

void drawRainDrop() {
    for (int i = 0; i < MAX_RAINS; i++) {
        if (rainY[i] >= 16 && rainY[i] < 64) {
            for (int j = 0; j < rainLen[i]; j++) {
                int drawY = rainY[i] + j;
                if (drawY >= 16 && drawY < 64) {
                    display.drawPixel(rainX[i], drawY, SSD1306_WHITE);
                }
            }
        }
    }
}

void updateRainDrop() {
    for (int i = 0; i < MAX_RAINS; i++) {
        rainY[i] += 2;
        if (rainY[i] >= 64 || rainX[i] < 0) {
            rainX[i] = random(0, 128);
            rainY[i] = random(16, 24);
            rainLen[i] = random(4, 10);
        }
    }
}

void drawScreenSaver() {
    display.clearDisplay();
    updateMeteorRain();
    drawMeteorRain();
    updateRainDrop();
    drawRainDrop();
    display.display();
}

void initScreenSaver() {
    for (int i = 0; i < MAX_STARS; i++) {
        starX[i] = random(20, 128);
        starY[i] = random(0, 16);
        starLen[i] = random(3, 8);
    }
    for (int i = 0; i < MAX_RAINS; i++) {
        rainX[i] = random(0, 128);
        rainY[i] = random(16, 64);
        rainLen[i] = random(4, 10);
    }
}

void loadConfig() {
    preferences.begin("tomato", true);
    
    String savedSSID = preferences.getString("ssid", "");
    savedSSID.toCharArray(wifiSSID, sizeof(wifiSSID));
    
    String savedPassword = preferences.getString("password", "");
    savedPassword.toCharArray(wifiPassword, sizeof(wifiPassword));
    
    ledBrightness = preferences.getUChar("ledBright", 200);
    focusLedR = preferences.getUChar("focusR", 0);
    focusLedG = preferences.getUChar("focusG", 255);
    focusLedB = preferences.getUChar("focusB", 0);
    breakLedR = preferences.getUChar("breakR", 255);
    breakLedG = preferences.getUChar("breakG", 255);
    breakLedB = preferences.getUChar("breakB", 0);
    ledEnabled = preferences.getBool("ledEn", true);
    buzzerEnabled = preferences.getBool("buzEn", true);
    
    preferences.end();
    
    Serial.println("Config loaded!");
    Serial.print("SSID: ");
    Serial.println(wifiSSID);
    Serial.print("Password length: ");
    Serial.println(strlen(wifiPassword));
}

void resetWifiConfig() {
    preferences.begin("tomato", false);
    preferences.remove("ssid");
    preferences.remove("password");
    preferences.end();
    
    strcpy(wifiSSID, "");
    strcpy(wifiPassword, "");
}

void startAPMode() {
    isAPMode = true;
    WiFi.mode(WIFI_AP);
    WiFi.softAP(AP_SSID, AP_PASSWORD);
    Serial.println("AP Mode Started");
    Serial.print("AP IP: ");
    Serial.println(WiFi.softAPIP());
}

void saveConfig() {
    preferences.begin("tomato", false);
    
    preferences.putString("ssid", wifiSSID);
    preferences.putString("password", wifiPassword);
    preferences.putUChar("ledBright", ledBrightness);
    preferences.putUChar("focusR", focusLedR);
    preferences.putUChar("focusG", focusLedG);
    preferences.putUChar("focusB", focusLedB);
    preferences.putUChar("breakR", breakLedR);
    preferences.putUChar("breakG", breakLedG);
    preferences.putUChar("breakB", breakLedB);
    preferences.putBool("ledEn", ledEnabled);
    preferences.putBool("buzEn", buzzerEnabled);
    
    preferences.end();
}

String getTimeString() {
    unsigned long elapsed = millis() - startTime;
    unsigned long remaining;

    if (currentState == FOCUS) {
        remaining = FOCUS_DURATION - elapsed;
    } else if (currentState == BREAK) {
        remaining = BREAK_DURATION - elapsed;
    } else {
        return "25:00";
    }

    if (remaining <= 0) remaining = 0;
    unsigned long minutes = remaining / 60000;
    unsigned long seconds = (remaining % 60000) / 1000;

    char buf[6];
    sprintf(buf, "%02lu:%02lu", minutes, seconds);
    return String(buf);
}

String getStateString() {
    switch(currentState) {
        case IDLE: return "idle";
        case FOCUS: return "focus";
        case BREAK: return "break";
        case COMPLETED: return "completed";
        default: return "idle";
    }
}

void startTimer() {
    currentState = FOCUS;
    startTime = millis();
    timerLocked = true;
    breathPhase = 0;
    if (buzzerEnabled) playCoinSound();
    coinLightEffect();
}

void resetTimer() {
    currentState = IDLE;
    timerLocked = false;
    breathBrightness = 0;
    pixels.clear();
    pixels.show();
    buzzerOff();
    display.clearDisplay();
    display.display();
}

void buzzerTone(uint16_t freq, uint16_t duration) {
    ledcWriteTone(BUZZER_PIN, freq);
    delay(duration);
    ledcWriteTone(BUZZER_PIN, 0);
}

void buzzerOff() {
    ledcWriteTone(BUZZER_PIN, 0);
}

void playMarioVictory() {
    const int mario_notes[] = {
        523, 659, 784, 1047, 1319, 1568, 1047, 784, 659, 523,
        659, 784, 1047, 1319, 1568, 1047, 784, 659, 784, 1047, 1319
    };
    const int mario_durations[] = {
        150, 150, 150, 150, 300, 300, 150, 150, 150, 150,
        150, 150, 150, 150, 300, 150, 150, 150, 150, 150, 300
    };

    for (int i = 0; i < sizeof(mario_notes) / sizeof(mario_notes[0]); i++) {
        buzzerTone(mario_notes[i], mario_durations[i]);
        delay(30);
    }
    buzzerOff();
}

void playMarioPipeSound() {
    for (int i = 0; i < 5; i++) {
        buzzerTone(800 - i * 100, 100);
        delay(50);
    }
    buzzerTone(1200, 50);
    buzzerTone(1000, 50);
    buzzerTone(800, 100);
    buzzerOff();
}

void playCoinSound() {
    buzzerTone(800, 100);
    delay(50);
    buzzerTone(1000, 150);
    buzzerOff();
}

void coinLightEffect() {
    pixels.clear();
    for (int i = 0; i < NUM_LEDS; i++) {
        pixels.setPixelColor(i, pixels.Color(255, 215, 0));
        pixels.setBrightness(200);
        pixels.show();
        delay(80);
    }
    for (int i = NUM_LEDS - 1; i >= 0; i--) {
        pixels.setPixelColor(i, pixels.Color(0, 0, 0));
        pixels.show();
        delay(60);
    }
}

void updateDisplay() {
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    String timeStr = getTimeString();

    if (currentState == IDLE) {
        if (!screenOn) {
            display.clearDisplay();
            display.display();
        }
    } else if (displayEnabled) {
        display.setTextSize(1);
        if (currentState == FOCUS) {
            display.setCursor(2, 0);
            display.print("Focus");
        } else if (currentState == BREAK) {
            display.setCursor(2, 0);
            display.print("Break");
        } else {
            display.setCursor(2, 0);
            display.print("Done!");
        }

        int total = (currentState == FOCUS) ? FOCUS_DURATION : BREAK_DURATION;
        unsigned long remain = getTimeRemaining();
        int percent = 100 - (remain * 100 / total);
        
        display.setCursor(2, 20);
        display.print(percent);
        display.print("%");

        display.setTextSize(2);
        display.setCursor(2, 34);
        display.print(timeStr);

        int progressWidth = 100;
        int progressHeight = 4;
        int progressX = (128 - progressWidth) / 2;
        int progressY = 56;

        display.drawRect(progressX, progressY, progressWidth, progressHeight, SSD1306_WHITE);
        int fillW = (remain * progressWidth) / total;
        display.fillRect(progressX + fillW, progressY, progressWidth - fillW, progressHeight, SSD1306_WHITE);
    }
    display.display();
}

unsigned long getTimeRemaining() {
    unsigned long elapsed = millis() - startTime;
    if (currentState == FOCUS) {
        return max(0UL, FOCUS_DURATION - elapsed);
    } else if (currentState == BREAK) {
        return max(0UL, BREAK_DURATION - elapsed);
    }
    return 0;
}

void updateBreathEffect() {
    if (currentState == IDLE || currentState == COMPLETED) {
        pixels.clear();
        pixels.show();
        return;
    }

    if (!ledEnabled) {
        pixels.clear();
        pixels.show();
        return;
    }

    unsigned long currentTime = millis();
    if (currentTime - lastBreathUpdate > 20) {
        lastBreathUpdate = currentTime;
        breathBrightness += breathDirection ? breathStep : -breathStep;
        if (breathBrightness >= 255) { breathDirection = false; }
        if (breathBrightness <= 50)  { breathDirection = true; }
    }

    uint32_t color = (currentState == FOCUS) ? 
        pixels.Color(focusLedR, focusLedG, focusLedB) : 
        pixels.Color(breakLedR, breakLedG, breakLedB);
    pixels.fill(color);
    pixels.setBrightness(breathBrightness);
    pixels.show();
}

void handleRoot() {
    String html = R"rawliteral(
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>🍅 番茄钟</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
        :root {
            --focus-bg: #00b894;
            --break-bg: #fdcb6e;
            --completed-bg: #e17055;
            --idle-bg: #2d3436;
            --text-color: #fff;
        }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            min-height: 100vh;
            background-color: var(--idle-bg);
            color: var(--text-color);
            transition: background-color 1s;
            text-align: center;
            padding: 30px 20px;
        }
        h1 { font-size: 4em; margin-bottom: 10px; }
        .status { font-size: 1.8em; margin-bottom: 20px; }
        .timer {
            font-size: 5em;
            font-weight: 900;
            font-family: 'Courier New', monospace;
            margin: 20px 0;
        }
        .progress {
            width: 80%;
            max-width: 400px;
            height: 12px;
            background: rgba(255,255,255,0.2);
            border-radius: 6px;
            margin: 20px auto;
            overflow: hidden;
        }
        .progress-bar {
            height: 100%;
            background: rgba(255,255,255,0.8);
            border-radius: 6px;
            transition: width 0.3s;
        }
        .btn-group { margin: 20px 0; }
        .btn {
            padding: 15px 40px;
            font-size: 1.2em;
            border: none;
            border-radius: 30px;
            margin: 10px;
            color: white;
            cursor: pointer;
        }
        .btn-start { background: #00b894; }
        .btn-reset { background: #636e72; }
        .btn-config { background: #0984e3; }
        .info-box {
            margin-top: 40px;
            padding: 20px;
            background: rgba(255,255,255,0.1);
            border-radius: 10px;
            font-size: 0.9em;
            line-height: 1.8;
        }
        .info-box h3 { margin-bottom: 10px; color: #74b9ff; }
    </style>
</head>
<body>
    <h1>🍅</h1>
    <p class="status" id="statusText">等待开始</p>
    <div class="timer" id="timerDisplay">25:00</div>
    <div class="progress"><div class="progress-bar" id="progressBar" style="width:0%"></div></div>
    <div class="btn-group">
        <button class="btn btn-start" id="startBtn">开始专注</button>
        <button class="btn btn-reset" id="resetBtn">重置</button>
    </div>
    <a href="/config"><button class="btn btn-config">⚙️ 系统设置</button></a>
    
    <div class="info-box">
        <h3>系统信息</h3>
        <div id="sysInfo">加载中...</div>
    </div>

    <script>
        function update() {
            fetch('/status')
            .then(r=>r.json())
            .then(d=>{
                document.getElementById('timerDisplay').innerText = d.time;
                let s = d.state;
                let p = 0;
                if(s=="focus"){
                    document.getElementById('statusText').innerText = "专注中...";
                    document.body.style.background="#00b894";
                    p = 100 - (d.brightness/255*100);
                }else if(s=="break"){
                    document.getElementById('statusText').innerText = "休息中";
                    document.body.style.background="#fdcb6e";
                }else if(s=="completed"){
                    document.getElementById('statusText').innerText = "完成！";
                    document.body.style.background="#e17055";
                    p=100;
                }else{
                    document.getElementById('statusText').innerText = "等待开始";
                    document.body.style.background="#2d3436";
                }
                document.getElementById('progressBar').style.width = p+"%";
            });
        }
        function loadSysInfo() {
            fetch('/api/info')
            .then(r=>r.json())
            .then(d=>{
                document.getElementById('sysInfo').innerHTML = 
                    '<strong>固件版本:</strong> ' + d.version + '<br>' +
                    '<strong>硬件型号:</strong> ' + d.model + '<br>' +
                    '<strong>硬件规格:</strong> ' + d.spec + '<br>' +
                    '<strong>IP地址:</strong> ' + d.ip;
            });
        }
        setInterval(update,500);
        loadSysInfo();
        document.getElementById('startBtn').onclick=()=>fetch('/start');
        document.getElementById('resetBtn').onclick=()=>fetch('/reset');
    </script>
</body>
</html>
)rawliteral";
    server.send(200, "text/html", html);
}

void handleStatus() {
    String json = "{";
    json += "\"time\":\"" + getTimeString() + "\",";
    json += "\"state\":\"" + getStateString() + "\",";
    json += "\"brightness\":" + String(breathBrightness);
    json += "}";
    server.send(200, "application/json", json);
}

void handleStart() {
    if (!timerLocked) startTimer();
    server.send(200, "text/plain", "OK");
}

void handleReset() {
    resetTimer();
    server.send(200, "text/plain", "OK");
}

void handleConfig() {
    String html = R"rawliteral(
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>⚙️ 系统设置</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            background: #1a1a2e;
            color: #eee;
            padding: 20px;
            max-width: 600px;
            margin: 0 auto;
        }
        h1 { text-align: center; margin-bottom: 20px; color: #74b9ff; }
        h2 { margin: 20px 0 10px; color: #00b894; border-bottom: 1px solid #333; padding-bottom: 5px; }
        .card {
            background: #16213e;
            border-radius: 10px;
            padding: 20px;
            margin-bottom: 20px;
        }
        .ap-banner {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 15px;
            border-radius: 10px;
            margin-bottom: 20px;
            text-align: center;
            animation: pulse 2s ease-in-out infinite;
        }
        @keyframes pulse {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.9; }
        }
        .form-group { margin-bottom: 15px; }
        label { display: block; margin-bottom: 5px; color: #aaa; }
        input[type="text"], input[type="password"], input[type="number"] {
            width: 100%;
            padding: 10px;
            border: none;
            border-radius: 5px;
            background: #0f3460;
            color: #fff;
            font-size: 16px;
        }
        input[type="color"] {
            width: 60px;
            height: 40px;
            border: none;
            border-radius: 5px;
            cursor: pointer;
        }
        .color-row { display: flex; gap: 15px; align-items: center; }
        .color-item { text-align: center; }
        .color-item label { font-size: 12px; }
        .checkbox-group { display: flex; align-items: center; gap: 10px; }
        .checkbox-group input { width: 20px; height: 20px; }
        .btn {
            padding: 12px 30px;
            border: none;
            border-radius: 25px;
            font-size: 16px;
            cursor: pointer;
            margin: 5px;
        }
        .btn-save { background: #00b894; color: white; }
        .btn-back { background: #636e72; color: white; }
        .btn-group { text-align: center; margin-top: 20px; }
        .toast {
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            background: #00b894;
            color: white;
            padding: 15px 30px;
            border-radius: 10px;
            display: none;
            z-index: 1000;
        }
        .info { font-size: 12px; color: #888; margin-top: 5px; }
    </style>
</head>
<body>
    <h1>⚙️ 系统设置</h1>
    
    <div class="ap-banner" id="apBanner" style="display: none;">
        <h3>🔌 AP 配置模式</h3>
        <p>请在此设置您的WiFi信息，保存后设备将自动重启连接</p>
    </div>
    
    <div class="card">
        <h2>📶 WiFi 设置</h2>
        <div class="form-group">
            <label>WiFi 名称 (SSID)</label>
            <input type="text" id="ssid" placeholder="输入WiFi名称">
        </div>
        <div class="form-group">
            <label>WiFi 密码</label>
            <input type="password" id="password" placeholder="输入WiFi密码">
            <div class="info">修改WiFi后需要重启设备才能生效</div>
        </div>
    </div>
    
    <div class="card">
        <h2>💡 LED 设置</h2>
        <div class="form-group checkbox-group">
            <input type="checkbox" id="ledEnabled" checked>
            <label>启用 LED 灯效</label>
        </div>
        <div class="form-group">
            <label>LED 亮度 (0-255)</label>
            <input type="number" id="ledBrightness" min="0" max="255" value="200">
        </div>
        <div class="form-group">
            <label>专注模式颜色</label>
            <div class="color-row">
                <div class="color-item">
                    <input type="color" id="focusColor" value="#00ff00">
                    <label>选择颜色</label>
                </div>
            </div>
        </div>
        <div class="form-group">
            <label>休息模式颜色</label>
            <div class="color-row">
                <div class="color-item">
                    <input type="color" id="breakColor" value="#ffff00">
                    <label>选择颜色</label>
                </div>
            </div>
        </div>
    </div>
    
    <div class="card">
        <h2>🔔 蜂鸣器设置</h2>
        <div class="form-group checkbox-group">
            <input type="checkbox" id="buzzerEnabled" checked>
            <label>启用蜂鸣器音效</label>
        </div>
    </div>
    
    <div class="btn-group">
        <button class="btn btn-save" onclick="saveConfig()">💾 保存设置</button>
        <a href="/"><button class="btn btn-back">← 返回主页</button></a>
    </div>
    
    <div class="toast" id="toast">设置已保存！</div>
    
    <script>
        function hexToRgb(hex) {
            let r = parseInt(hex.slice(1,3), 16);
            let g = parseInt(hex.slice(3,5), 16);
            let b = parseInt(hex.slice(5,7), 16);
            return {r, g, b};
        }
        function rgbToHex(r, g, b) {
            return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
        }
        
        function loadConfig() {
            fetch('/api/info')
            .then(r => r.json())
            .then(info => {
                if (info.isAP) {
                    document.getElementById('apBanner').style.display = 'block';
                }
            });
            
            fetch('/api/config')
            .then(r => r.json())
            .then(d => {
                document.getElementById('ssid').value = d.ssid || '';
                document.getElementById('password').value = d.password || '';
                document.getElementById('ledEnabled').checked = d.ledEnabled;
                document.getElementById('ledBrightness').value = d.ledBrightness;
                document.getElementById('focusColor').value = rgbToHex(d.focusR, d.focusG, d.focusB);
                document.getElementById('breakColor').value = rgbToHex(d.breakR, d.breakG, d.breakB);
                document.getElementById('buzzerEnabled').checked = d.buzzerEnabled;
            });
        }
        
        function saveConfig() {
            let focusRgb = hexToRgb(document.getElementById('focusColor').value);
            let breakRgb = hexToRgb(document.getElementById('breakColor').value);
            
            let data = {
                ssid: document.getElementById('ssid').value,
                password: document.getElementById('password').value,
                ledEnabled: document.getElementById('ledEnabled').checked,
                ledBrightness: parseInt(document.getElementById('ledBrightness').value),
                focusR: focusRgb.r,
                focusG: focusRgb.g,
                focusB: focusRgb.b,
                breakR: breakRgb.r,
                breakG: breakRgb.g,
                breakB: breakRgb.b,
                buzzerEnabled: document.getElementById('buzzerEnabled').checked
            };
            
            fetch('/api/config', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(data)
            })
            .then(r => r.json())
            .then(d => {
                if(d.success) {
                    if(d.reboot) {
                        let toast = document.getElementById('toast');
                        toast.textContent = '配置保存成功！设备正在重启...';
                        toast.style.display = 'block';
                    } else {
                        let toast = document.getElementById('toast');
                        toast.textContent = '设置已保存！';
                        toast.style.display = 'block';
                        setTimeout(() => toast.style.display = 'none', 2000);
                    }
                }
            });
        }
        
        loadConfig();
    </script>
</body>
</html>
)rawliteral";
    server.send(200, "text/html", html);
}

void handleApiInfo() {
    String json = "{";
    json += "\"version\":\"" + String(FW_VERSION) + "\",";
    json += "\"model\":\"" + String(HW_MODEL) + "\",";
    json += "\"spec\":\"" + String(HW_SPEC) + "\",";
    json += "\"isAP\":" + String(isAPMode ? "true" : "false") + ",";
    if (isAPMode) {
        json += "\"apSSID\":\"" + String(AP_SSID) + "\",";
        json += "\"ip\":\"" + WiFi.softAPIP().toString() + "\"";
    } else {
        json += "\"ip\":\"" + WiFi.localIP().toString() + "\"";
    }
    json += "}";
    server.send(200, "application/json", json);
}

void handleApiConfigGet() {
    String json = "{";
    json += "\"ssid\":\"" + String(wifiSSID) + "\",";
    json += "\"password\":\"" + String(wifiPassword) + "\",";
    json += "\"ledEnabled\":" + String(ledEnabled ? "true" : "false") + ",";
    json += "\"ledBrightness\":" + String(ledBrightness) + ",";
    json += "\"focusR\":" + String(focusLedR) + ",";
    json += "\"focusG\":" + String(focusLedG) + ",";
    json += "\"focusB\":" + String(focusLedB) + ",";
    json += "\"breakR\":" + String(breakLedR) + ",";
    json += "\"breakG\":" + String(breakLedG) + ",";
    json += "\"breakB\":" + String(breakLedB) + ",";
    json += "\"buzzerEnabled\":" + String(buzzerEnabled ? "true" : "false");
    json += "}";
    server.send(200, "application/json", json);
}

void handleApiConfigPost() {
    if (server.hasArg("plain")) {
        String body = server.arg("plain");
        
        int ssidKey = body.indexOf("\"ssid\"");
        if (ssidKey >= 0) {
            int ssidValStart = body.indexOf("\"", ssidKey + 6);
            int ssidValEnd = body.indexOf("\"", ssidValStart + 1);
            if (ssidValStart >= 0 && ssidValEnd >= 0) {
                String ssidVal = body.substring(ssidValStart + 1, ssidValEnd);
                ssidVal.toCharArray(wifiSSID, sizeof(wifiSSID));
            }
        }
        
        int pwdKey = body.indexOf("\"password\"");
        if (pwdKey >= 0) {
            int pwdValStart = body.indexOf("\"", pwdKey + 10);
            int pwdValEnd = body.indexOf("\"", pwdValStart + 1);
            if (pwdValStart >= 0 && pwdValEnd >= 0) {
                String pwdVal = body.substring(pwdValStart + 1, pwdValEnd);
                pwdVal.toCharArray(wifiPassword, sizeof(wifiPassword));
            }
        }
        
        if (body.indexOf("\"ledEnabled\"") >= 0) {
            ledEnabled = body.indexOf("\"ledEnabled\":true") >= 0;
        }
        
        int lbKey = body.indexOf("\"ledBrightness\":");
        if (lbKey >= 0) {
            int start = lbKey + 16;
            int end = body.indexOf(",", start);
            if (end < 0) end = body.indexOf("}", start);
            ledBrightness = body.substring(start, end).toInt();
        }
        
        int focusRKey = body.indexOf("\"focusR\":");
        if (focusRKey >= 0) {
            int start = focusRKey + 9;
            int end = body.indexOf(",", start);
            focusLedR = body.substring(start, end).toInt();
        }
        int focusGKey = body.indexOf("\"focusG\":");
        if (focusGKey >= 0) {
            int start = focusGKey + 9;
            int end = body.indexOf(",", start);
            focusLedG = body.substring(start, end).toInt();
        }
        int focusBKey = body.indexOf("\"focusB\":");
        if (focusBKey >= 0) {
            int start = focusBKey + 9;
            int end = body.indexOf(",", start);
            focusLedB = body.substring(start, end).toInt();
        }
        
        int breakRKey = body.indexOf("\"breakR\":");
        if (breakRKey >= 0) {
            int start = breakRKey + 9;
            int end = body.indexOf(",", start);
            breakLedR = body.substring(start, end).toInt();
        }
        int breakGKey = body.indexOf("\"breakG\":");
        if (breakGKey >= 0) {
            int start = breakGKey + 9;
            int end = body.indexOf(",", start);
            breakLedG = body.substring(start, end).toInt();
        }
        int breakBKey = body.indexOf("\"breakB\":");
        if (breakBKey >= 0) {
            int start = breakBKey + 9;
            int end = body.indexOf(",", start);
            if (end < 0) end = body.indexOf("}", start);
            breakLedB = body.substring(start, end).toInt();
        }
        
        if (body.indexOf("\"buzzerEnabled\"") >= 0) {
            buzzerEnabled = body.indexOf("\"buzzerEnabled\":true") >= 0;
        }
        
        saveConfig();
        
        Serial.println("Config saved!");
        Serial.print("SSID: ");
        Serial.println(wifiSSID);
        Serial.print("Password length: ");
        Serial.println(strlen(wifiPassword));
    }
    
    if (isAPMode) {
        server.send(200, "application/json", "{\"success\":true,\"reboot\":true}");
        delay(1000);
        ESP.restart();
    } else {
        server.send(200, "application/json", "{\"success\":true}");
    }
}

void setup() {
    Serial.begin(115200);
    pinMode(BUTTON_PIN, INPUT_PULLUP);
    
    loadConfig();
    
    ledcAttach(BUZZER_PIN, BUZZER_FREQ, BUZZER_RESOLUTION);
    buzzerOff();

    pixels.begin();
    pixels.clear();
    pixels.show();

    delay(100);
    if(!display.begin(SSD1306_SWITCHCAPVCC)) {
        Serial.println("OLED init failed");
        // 不要死循环，而是继续运行，只是显示功能不可用
        displayEnabled = false;
        Serial.println("Display disabled");
    } else {
        Serial.println("OLED OK");
        display.clearDisplay();
        display.setTextColor(SSD1306_WHITE);
        display.setCursor(0,0);
        display.println("TomatoLight");
        display.println("Starting...");
        display.display();
        delay(2000);
        displayEnabled = true;
    }
    display.setRotation(0);
    display.clearDisplay();
    display.display();
    
    Serial.println("OLED initialized successfully");

    // 初始化传感器（带保护机制，不会卡死）
    Serial.println("Initializing sensors...");
    dht11.init();
    pir.init();

    initScreenSaver();
    lastScreenOnTime = millis();
    screenOn = true;

    if (strlen(wifiSSID) == 0) {
        Serial.println("No WiFi config, starting AP mode");
        startAPMode();
    } else {
        WiFi.mode(WIFI_STA);
        WiFi.begin(wifiSSID, wifiPassword);
        Serial.print("Connecting to WiFi");
        
        unsigned long startTime = millis();
        while (WiFi.status() != WL_CONNECTED) {
            if (millis() - startTime > WIFI_CONNECT_TIMEOUT) {
                Serial.println("\nWiFi timeout, starting AP mode");
                startAPMode();
                break;
            }
            delay(500);
            Serial.print(".");
        }
        
        if (!isAPMode) {
            Serial.println("\nWiFi OK");
            Serial.println(WiFi.localIP());
        }
    }

    server.on("/", handleRoot);
    server.on("/status", handleStatus);
    server.on("/start", handleStart);
    server.on("/reset", handleReset);
    server.on("/config", handleConfig);
    server.on("/api/info", handleApiInfo);
    server.on("/api/config", HTTP_GET, handleApiConfigGet);
    server.on("/api/config", HTTP_POST, handleApiConfigPost);
    server.begin();

    updateDisplay();
}

void loop() {
    server.handleClient();
    unsigned long now = millis();

    int btn = digitalRead(BUTTON_PIN);
    
    if (btn == LOW) {
        if (!buttonPressed) {
            buttonPressed = true;
            buttonPressStart = now;
            isLongPressing = false;
        } else if (!isLongPressing) {
            unsigned long pressDuration = now - buttonPressStart;
            // 长按3秒：重置WiFi
            if (pressDuration >= LONG_PRESS_TIME && pressDuration < SOFT_RESET_TIME) {
                isLongPressing = true;
                Serial.println("Long press (3s) detected, resetting WiFi...");
                resetWifiConfig();
                if (buzzerEnabled) buzzerTone(1000, 200);
                delay(250);
                if (buzzerEnabled) buzzerTone(1500, 200);
                delay(250);
                if (buzzerEnabled) buzzerTone(2000, 300);
                ESP.restart();
            }
            // 长按5秒：软复位
            else if (pressDuration >= SOFT_RESET_TIME) {
                isLongPressing = true;
                Serial.println("Long press (5s) detected, soft reset...");
                if (buzzerEnabled) {
                    buzzerTone(800, 100);
                    delay(100);
                    buzzerTone(800, 100);
                    delay(100);
                    buzzerTone(800, 100);
                }
                ESP.restart();
            }
        }
    } else if (btn == HIGH && buttonPressed) {
        if (!isLongPressing) {
            lastButtonTime = now;
            if (!timerLocked) {
                startTimer();
                displayEnabled = true;
                updateDisplay();
            } else if (currentState == FOCUS || currentState == BREAK) {
                displayEnabled = !displayEnabled;
                if (!displayEnabled) {
                    display.clearDisplay();
                    display.display();
                }
            } else if (currentState == IDLE) {
                // 空闲状态下短按按键触发 DHT11 立即读取
                Serial.println("Short press detected, triggering DHT11 read...");
                dht11.triggerRead();
                if (buzzerEnabled) buzzerTone(800, 100);
            }
        }
        buttonPressed = false;
    }
    
    // 更新传感器状态（非阻塞）
    dht11.update();
    pir.update();
    
    // 检查 PIR 状态（可选）
    if (pir.hasMotion()) {
        // 有人时的逻辑
    }

    static unsigned long lastRefresh = 0;
    if (now - lastRefresh > 1000) {
        lastRefresh = now;
        updateDisplay();
    }

    if (currentState == FOCUS && now - startTime >= FOCUS_DURATION) {
        currentState = BREAK;
        startTime = now;
        updateDisplay();
    }

    if (currentState == BREAK && now - startTime >= BREAK_DURATION) {
        currentState = COMPLETED;
        timerLocked = false;
        if (buzzerEnabled) {
            playMarioVictory();
            playMarioPipeSound();
        }
        pixels.clear();
        pixels.show();
        updateDisplay();
    }

    updateBreathEffect();

    if (currentState == IDLE) {
        if (!screenOn && now - lastScreenOnTime >= SCREEN_INTERVAL) {
            screenOn = true;
            lastScreenOnTime = now;
            initScreenSaver();
        }
        if (screenOn) {
            if (now - lastAnimUpdate > 50) {
                lastAnimUpdate = now;
                drawScreenSaver();
            }
            if (now - lastScreenOnTime >= SCREEN_DURATION) {
                screenOn = false;
                display.clearDisplay();
                display.display();
            }
        }
    }
}
