#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>

#define BUTTON_PIN 0
#define LED_PIN 2
#define BUZZER_PIN 4
#define NUM_LEDS 4

#define EEPROM_SIZE 512
#define SSID_ADDR 0
#define PASSWORD_ADDR 32

const char* default_ssid = "Hi_juice";
const char* default_password = "aa555888";

char ssid[32] = {0};
char password[32] = {0};

ESP8266WebServer server(80);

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

uint8_t breathBrightness = 128;
bool breathDirection = true;
int breathStep = 5;
unsigned long lastBreathUpdate = 0;
bool buttonPressed = false;
unsigned long lastButtonTime = 0;
const unsigned long DEBOUNCE_DELAY = 200;
const unsigned long SOFT_RESET_TIME = 5000;

void loadWiFiConfig() {
    EEPROM.begin(EEPROM_SIZE);
    for (int i = 0; i < 32; i++) {
        ssid[i] = EEPROM.read(SSID_ADDR + i);
        password[i] = EEPROM.read(PASSWORD_ADDR + i);
    }
    EEPROM.end();

    if (ssid[0] == 0) {
        strcpy(ssid, default_ssid);
        strcpy(password, default_password);
    }
}

void saveWiFiConfig(const char* new_ssid, const char* new_password) {
    EEPROM.begin(EEPROM_SIZE);
    for (int i = 0; i < 32; i++) {
        EEPROM.write(SSID_ADDR + i, new_ssid[i]);
        EEPROM.write(PASSWORD_ADDR + i, new_password[i]);
    }
    EEPROM.commit();
    EEPROM.end();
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

void buzzerTone(uint16_t freq, uint16_t duration) {
    if (freq == 0) {
        noTone(BUZZER_PIN);
        delay(duration);
        return;
    }

    tone(BUZZER_PIN, freq, duration);
    delay(duration);
    noTone(BUZZER_PIN);
}

void playCoinSound() {
    buzzerTone(800, 100);
    delay(50);
    buzzerTone(1000, 150);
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
}

void playMarioPipeSound() {
    for (int i = 0; i < 5; i++) {
        buzzerTone(800 - i * 100, 100);
        delay(50);
    }
    buzzerTone(1200, 50);
    buzzerTone(1000, 50);
    buzzerTone(800, 100);
}

void coinLightEffect() {
    for (int i = 0; i < NUM_LEDS; i++) {
        analogWrite(LED_PIN, 255);
        delay(80);
    }
    for (int i = NUM_LEDS - 1; i >= 0; i--) {
        analogWrite(LED_PIN, 0);
        delay(60);
    }
}

void startTimer() {
    if (timerLocked) return;
    currentState = FOCUS;
    startTime = millis();
    timerLocked = true;
    playCoinSound();
}

void resetTimer() {
    currentState = IDLE;
    timerLocked = false;
    breathBrightness = 128;
    noTone(BUZZER_PIN);
}

void updateBreathEffect() {
    if (currentState != FOCUS) return;

    unsigned long currentTime = millis();
    if (currentTime - lastBreathUpdate > 30) {
        lastBreathUpdate = currentTime;
        breathBrightness += breathDirection ? breathStep : -breathStep;
        if (breathBrightness >= 255) { breathBrightness = 255; breathDirection = false; }
        if (breathBrightness <= 50)  { breathBrightness = 50;  breathDirection = true; }
        analogWrite(LED_PIN, breathBrightness);
    }
}

void handleRoot() {
    String html = R"rawliteral(
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>🍅 番茄钟 - 精简版</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            min-height: 100vh;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            background: #1a1a2e;
            color: #eee;
            transition: background 0.5s;
        }
        #breathBg {
            position: fixed;
            top: 0; left: 0; right: 0; bottom: 0;
            z-index: -1;
            transition: opacity 0.3s;
        }
        .container {
            text-align: center;
            padding: 40px;
            border-radius: 20px;
            background: rgba(255,255,255,0.1);
            backdrop-filter: blur(10px);
        }
        h1 { font-size: 3em; margin-bottom: 10px; }
        .status { font-size: 1.5em; color: #aaa; margin-bottom: 30px; }
        .timer {
            font-size: 5em;
            font-weight: bold;
            font-family: 'Courier New', monospace;
            margin: 20px 0;
        }
        .btn-group { display: flex; gap: 20px; justify-content: center; margin-top: 30px; }
        .btn {
            padding: 15px 40px;
            font-size: 1.2em;
            border: none;
            border-radius: 30px;
            cursor: pointer;
            transition: all 0.3s;
        }
        .btn-start {
            background: linear-gradient(135deg, #00b894, #00cec9);
            color: white;
        }
        .btn-start:hover { transform: scale(1.05); box-shadow: 0 10px 30px rgba(0,184,148,0.4); }
        .btn-reset {
            background: linear-gradient(135deg, #e17055, #d63031);
            color: white;
        }
        .btn-reset:hover { transform: scale(1.05); }
        .btn:active { transform: scale(0.95); }
        @keyframes breathe {
            0%, 100% { opacity: 0.3; }
            50% { opacity: 0.8; }
        }
        .breathing { animation: breathe 4s ease-in-out infinite; }
    </style>
</head>
<body>
    <div id="breathBg" class="breathing"></div>
    <div class="container">
        <h1>🍅 番茄钟</h1>
        <p class="status" id="statusText">等待开始</p>
        <div class="timer" id="timerDisplay">25:00</div>
        <div class="btn-group">
            <button class="btn btn-start" id="startBtn">开始专注</button>
            <button class="btn btn-reset" id="resetBtn">重置</button>
        </div>
    </div>
    <script>
        const STATE = { IDLE: 'idle', FOCUS: 'focus', BREAK: 'break', COMPLETED: 'completed' };
        let currentState = STATE.IDLE;
        let breathBrightness = 128;

        function updateBg(state, brightness) {
            const bg = document.getElementById('breathBg');
            const statusText = document.getElementById('statusText');
            if (state === STATE.FOCUS) {
                const g = Math.round(brightness * 1);
                const b = Math.round(brightness * 0.5);
                bg.style.background = `rgb(0, ${g}, ${b})`;
                statusText.textContent = '专注中...';
                document.getElementById('startBtn').disabled = true;
            } else if (state === STATE.BREAK) {
                bg.style.background = '#fdcb6e';
                statusText.textContent = '休息中';
            } else if (state === STATE.COMPLETED) {
                bg.style.background = '#e17055';
                bg.style.opacity = '0.8';
                statusText.textContent = '🎉 完成！';
                document.getElementById('startBtn').disabled = false;
            } else {
                bg.style.background = '#2d3436';
                bg.style.opacity = '1';
                statusText.textContent = '等待开始';
                document.getElementById('startBtn').disabled = false;
            }
        }

        function updateStatus() {
            fetch('/status')
            .then(r => r.json())
            .then(data => {
                currentState = data.state;
                document.getElementById('timerDisplay').textContent = data.time;
                updateBg(data.state, data.brightness);
            });
        }

        document.getElementById('startBtn').addEventListener('click', () => {
            fetch('/start');
        });

        document.getElementById('resetBtn').addEventListener('click', () => {
            fetch('/reset');
        });

        setInterval(updateStatus, 500);
        updateStatus();
    </script>
</body>
</html>
)rawliteral";
    server.send(200, "text/html", html);
}

void handleSave() {
    if (server.hasArg("ssid") && server.hasArg("password")) {
        String new_ssid = server.arg("ssid");
        String new_password = server.arg("password");
        new_ssid.toCharArray(ssid, 32);
        new_password.toCharArray(password, 32);
        saveWiFiConfig(ssid, password);
        server.send(200, "text/html", "配置已保存！设备将重启...<meta http-equiv='refresh' content='3;url=/'");
        delay(1000);
        ESP.restart();
    } else {
        server.send(400, "text/html", "参数错误");
    }
}

void handleStart() {
    if (!timerLocked) {
        startTimer();
    }
    server.send(200, "text/plain", "OK");
}

void handleReset() {
    resetTimer();
    server.send(200, "text/plain", "OK");
}

void handleStatus() {
    String json = "{";
    json += "\"time\":\"" + getTimeString() + "\",";
    json += "\"state\":\"" + getStateString() + "\",";
    json += "\"locked\":" + String(timerLocked ? "true" : "false") + ",";
    json += "\"brightness\":" + String(breathBrightness);
    json += "}";
    server.send(200, "application/json", json);
}

void setup() {
    Serial.begin(115200);

    pinMode(BUTTON_PIN, INPUT_PULLUP);
    pinMode(BUZZER_PIN, OUTPUT);
    pinMode(LED_PIN, OUTPUT);
    analogWrite(LED_PIN, 0);

    loadWiFiConfig();

    WiFi.begin(ssid, password);
    Serial.print("Connecting to ");
    Serial.println(ssid);

    unsigned long timeout = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - timeout < 15000) {
        delay(500);
        Serial.print(".");
    }

    if (WiFi.status() == WL_CONNECTED) {
        Serial.println("");
        Serial.println("WiFi connected");
        Serial.println("IP address: ");
        Serial.println(WiFi.localIP());
    } else {
        Serial.println("");
        Serial.println("WiFi连接失败，启动AP模式");
        WiFi.softAP("TomatoTimer-AP", "12345678");
        Serial.println("AP IP: " + WiFi.softAPIP().toString());
    }

    server.on("/", handleRoot);
    server.on("/save", handleSave);
    server.on("/start", handleStart);
    server.on("/reset", handleReset);
    server.on("/status", handleStatus);
    server.begin();

    Serial.println("Server started");
}

void loop() {
    server.handleClient();

    unsigned long now = millis();
    static bool isLongPressHandled = false;

    int buttonState = digitalRead(BUTTON_PIN);
    if (buttonState == LOW) {
        if (!buttonPressed && now - lastButtonTime > DEBOUNCE_DELAY) {
            buttonPressed = true;
            lastButtonTime = now;
            isLongPressHandled = false;
        } else if (buttonPressed && !isLongPressHandled) {
            unsigned long pressDuration = now - lastButtonTime;
            // 长按5秒：软复位
            if (pressDuration >= SOFT_RESET_TIME) {
                isLongPressHandled = true;
                Serial.println("Long press (5s) detected, soft reset...");
                buzzerTone(800, 100);
                delay(100);
                buzzerTone(800, 100);
                delay(100);
                buzzerTone(800, 100);
                ESP.restart();
            }
        }
    } else if (buttonState == HIGH && buttonPressed) {
        if (!isLongPressHandled && now - lastButtonTime < SOFT_RESET_TIME) {
            if (!timerLocked) {
                startTimer();
                Serial.println("Timer started by button");
            }
        }
        buttonPressed = false;
    }

    if (currentState == FOCUS) {
        if (now - startTime >= FOCUS_DURATION) {
            currentState = BREAK;
            startTime = now;
            breathBrightness = 200;
            analogWrite(LED_PIN, 200);
            Serial.println("Switched to BREAK");
        }
    } else if (currentState == BREAK) {
        if (now - startTime >= BREAK_DURATION) {
            currentState = COMPLETED;
            timerLocked = false;
            breathBrightness = 0;
            analogWrite(LED_PIN, 0);
            playMarioVictory();
            delay(500);
            playMarioPipeSound();
            Serial.println("Timer completed");
        }
    }

    updateBreathEffect();
}