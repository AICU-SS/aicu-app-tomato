#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "ConfigManager.h"

#define BUTTON_PIN 9
#define BUZZER_PIN 19
#define BUZZER_CHANNEL 0

#define BUZZER_RESOLUTION 8
#define BUZZER_FREQ 5000

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64

#define RESET_WIFI_HOLD_TIME 5000

Adafruit_SSD1306 display;
Adafruit_NeoPixel* pixels = nullptr;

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
    playCoinSound();
    coinLightEffect();
}

void resetTimer() {
    currentState = IDLE;
    timerLocked = false;
    breathBrightness = 0;
        if (pixels) {
        pixels->clear();
        pixels->show();
    }
    buzzerOff();
    display.clearDisplay();
    display.display();
}

void buzzerTone(uint16_t freq, uint16_t duration) {
    ledcWriteTone(BUZZER_CHANNEL, freq);
    delay(duration);
    ledcWriteTone(BUZZER_CHANNEL, 0);
}

void buzzerOff() {
    ledcWriteTone(BUZZER_CHANNEL, 0);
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
        if (pixels) {
        pixels->clear();
        for (int i = 0; i < Config::led.count; i++) {
            pixels->setPixelColor(i, pixels->Color(255, 215, 0));
            pixels->setBrightness(Config::buzzer.volume);
            pixels->show();
            delay(80);
        }
        for (int i = Config::led.count - 1; i >= 0; i--) {
            pixels->setPixelColor(i, pixels->Color(0, 0, 0));
            pixels->show();
            delay(60);
        }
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
    if (!pixels) return;

    if (currentState == IDLE || currentState == COMPLETED) {
        pixels->clear();
        pixels->show();
        return;
    }

    unsigned long currentTime = millis();
    if (currentTime - lastBreathUpdate > Config::led.breathSpeed) {
        lastBreathUpdate = currentTime;
        breathBrightness += breathDirection ? breathStep : -breathStep;
        if (breathBrightness >= 255) { breathDirection = false; }
        if (breathBrightness <= Config::led.breathMin) { breathDirection = true; }
    }

    uint32_t color = (currentState == FOCUS) ? pixels->Color(0, 255, 0) : pixels->Color(255, 255, 0);
    pixels->fill(color);
    pixels->setBrightness(breathBrightness);
    pixels->show();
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
            height: 100vh;
            background-color: var(--idle-bg);
            color: var(--text-color);
            transition: background-color 1s;
            text-align: center;
            padding-top: 50px;
        }
        h1 { font-size: 4em; margin-bottom: 10px; }
        .status { font-size: 1.8em; margin-bottom: 30px; }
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
        .btn {
            padding: 15px 40px;
            font-size: 1.2em;
            border: none;
            border-radius: 30px;
            margin: 10px;
            color: white;
        }
        .btn-start { background: #00b894; }
        .btn-reset { background: #636e72; }
    </style>
</head>
<body>
    <h1>🍅</h1>
    <p class="status" id="statusText">等待开始</p>
    <div class="timer" id="timerDisplay">25:00</div>
    <div class="progress"><div class="progress-bar" id="progressBar" style="width:0%"></div></div>
    <button class="btn btn-start" id="startBtn">开始专注</button>
    <button class="btn btn-reset" id="resetBtn">重置</button>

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
        setInterval(update,500);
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

void setup() {
    Serial.begin(115200);
    Serial.println("\n=== Pomodoro Light Starting ===");

    Config::load();

    pinMode(BUTTON_PIN, INPUT_PULLUP);
    
    // 蜂鸣器初始化
    ledcAttach(BUZZER_PIN, BUZZER_FREQ, BUZZER_RESOLUTION);
    buzzerOff();

    // LED初始化（根据配置）
    if (Config::led.count > 0) {
        pixels = new Adafruit_NeoPixel(Config::led.count, Config::led.pin, NEO_GRB + NEO_KHZ800);
        pixels->begin();
        pixels->clear();
        pixels->show();
    }

    // OLED初始化（根据配置）
    if (Config::display.type == 0) {
        display = Adafruit_SSD1306(SCREEN_WIDTH, SCREEN_HEIGHT, 
            Config::display.mosi, Config::display.sck, 
            Config::display.dc, Config::display.rst, Config::display.cs);
        if(!display.begin(SSD1306_SWITCHCAPVCC)) {
            Serial.println("OLED init failed");
        } else {
            Serial.println("OLED init OK");
            display.clearDisplay();
            display.display();
        }
    }

    // 初始化屏幕保护动画
    initScreenSaver();
    lastScreenOnTime = millis();
    screenOn = true;

    // WiFi和配置服务器
    WiFiManager::init();

    if (WiFiManager::isConnected()) {
        Serial.println("\nWiFi Connected!");
        Serial.print("SSID: ");
        Serial.println(WiFiManager::getSSID());
        Serial.print("IP: ");
        Serial.println(WiFiManager::getIP());

        // 启动Web服务器
        server.on("/", handleRoot);
        server.on("/status", handleStatus);
        server.on("/start", handleStart);
        server.on("/reset", handleReset);
        server.begin();
        Serial.println("Web Server Started");
    } else {
        Serial.println("\nConfig Portal Active");
        Serial.println("Connect to AP: PomodoroLight");
        Serial.println("Password: 12345678");
        Serial.println("Then open http://192.168.4.1");
    }

    updateDisplay();
    Serial.println("=== Setup Complete ===");
}

void loop() {
    WiFiManager::handleClient();
    if (WiFiManager::isConnected()) {
        server.handleClient();
    }
    unsigned long now = millis();

    // 按键处理
    int btn = digitalRead(BUTTON_PIN);
    
    if (btn == LOW) {
        if (!buttonPressed) {
            // 首次按下
            buttonPressed = true;
            lastButtonTime = now;
        } else if (now - lastButtonTime >= RESET_WIFI_HOLD_TIME) {
            // 长按5秒 - 复位WiFi配置
            Serial.println("\n!!! WiFi Reset Triggered !!!");
            
            buzzerTone(1000, 200);
            delay(250);
            buzzerTone(1500, 200);
            delay(250);
            buzzerTone(2000, 300);
            
            display.clearDisplay();
            display.setTextSize(1);
            display.setTextColor(SSD1306_WHITE);
            display.setCursor(20, 20);
            display.print("WiFi Reset!");
            display.setCursor(10, 35);
            display.print("Restarting...");
            display.display();
            
            delay(1000);
            
            Config::reset();
            WiFi.disconnect(true);
            delay(100);
            ESP.restart();
        }
    } else if (buttonPressed) {
        // 按钮释放 - 执行短按功能
        buttonPressed = false;
        
        if (now - lastButtonTime < RESET_WIFI_HOLD_TIME) {
            // 短按功能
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
            }
        }
    }

    // 每秒刷新屏幕
    static unsigned long lastRefresh = 0;
    if (now - lastRefresh > 1000) {
        lastRefresh = now;
        updateDisplay();
    }

    // 状态机
    if (currentState == FOCUS && now - startTime >= FOCUS_DURATION) {
        currentState = BREAK;
        startTime = now;
        updateDisplay();
    }

    if (currentState == BREAK && now - startTime >= BREAK_DURATION) {
        currentState = COMPLETED;
        timerLocked = false;
        playMarioVictory();
        playMarioPipeSound();
        if (pixels) {
            pixels->clear();
            pixels->show();
        }
        updateDisplay();
    }

    updateBreathEffect();

    // 待机屏幕动画控制（10分钟显示30秒）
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