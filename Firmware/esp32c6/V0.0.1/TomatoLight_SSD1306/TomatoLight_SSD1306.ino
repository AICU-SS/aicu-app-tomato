#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#define BUTTON_PIN 9
#define LED_PIN 18
#define BUZZER_PIN 19
#define NUM_LEDS 4

#define BUZZER_RESOLUTION 8
#define BUZZER_FREQ 5000

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

const char* ssid = "Hi_juice";
const char* password = "aa555888";

Adafruit_NeoPixel pixels(NUM_LEDS, LED_PIN, NEO_GRB + NEO_KHZ800);
WebServer server(80);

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
    breathPhase = 0;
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

    String timeStr = getTimeString();

    if (currentState == IDLE) {
        display.setTextSize(2);
        display.setTextColor(SSD1306_WHITE);
        display.setCursor(35, 10);
        display.print("番茄钟");
        display.setTextSize(1);
        display.setCursor(25, 35);
        display.print("等待开始");
        display.setTextSize(2);
        display.setCursor(30, 50);
        display.print(timeStr);
    } else {
        display.setTextSize(1);
        display.setTextColor(SSD1306_WHITE);

        if (currentState == FOCUS) {
            display.setCursor(45, 5);
            display.print("专注中");
        } else if (currentState == BREAK) {
            display.setCursor(45, 5);
            display.print("休息中");
        } else {
            display.setCursor(45, 5);
            display.print("已完成");
        }

        int percent = 100 - (getTimeRemaining() * 100 / (currentState == FOCUS ? FOCUS_DURATION : BREAK_DURATION));
        display.setCursor(55, 18);
        display.print(percent);
        display.print("%");

        display.setTextSize(3);
        display.setCursor(10, 32);
        display.print(timeStr);

        int progressWidth = 100;
        int progressHeight = 6;
        int progressX = (128 - progressWidth) / 2;
        int progressY = 58;

        display.drawRect(progressX, progressY, progressWidth, progressHeight, SSD1306_WHITE);
        int progress = (getTimeRemaining() * progressWidth) / (currentState == FOCUS ? FOCUS_DURATION : BREAK_DURATION);
        display.fillRect(progressX, progressY, progressWidth - progress, progressHeight, SSD1306_WHITE);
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
        return;
    }

    pixels.clear();

    uint32_t color;
    unsigned long currentTime = millis();

    switch (currentState) {
        case FOCUS: {
            color = pixels.Color(0, 255, 0);
            if (currentTime - lastBreathUpdate > 20) {
                lastBreathUpdate = currentTime;
                breathBrightness += breathDirection ? breathStep : -breathStep;
                if (breathBrightness >= 255) { breathBrightness = 255; breathDirection = false; }
                if (breathBrightness <= 50)  { breathBrightness = 50;  breathDirection = true; }
            }
            pixels.fill(color);
            pixels.setBrightness(breathBrightness);
            break;
        }
        case BREAK:
            color = pixels.Color(255, 255, 0);
            pixels.fill(color);
            pixels.setBrightness(200);
            break;
        default:
            return;
    }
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
            height: 100vh;
            width: 100vw;
            overflow: hidden;
            position: relative;
            background-color: var(--idle-bg);
            color: var(--text-color);
            transition: background-color 1s;
        }
        .container {
            position: absolute;
            top: 50%; left: 50%;
            transform: translate(-50%, -50%);
            text-align: center;
        }
        h1 { font-size: 4em; margin-bottom: 10px; }
        .status { font-size: 1.8em; opacity: 0.8; margin-bottom: 30px; }
        .timer {
            font-size: 7em;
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
        .btn-group { display: flex; gap: 20px; justify-content: center; margin-top: 40px; }
        .btn {
            padding: 18px 50px;
            font-size: 1.3em;
            border: none;
            border-radius: 30px;
            cursor: pointer;
            transition: all 0.3s;
        }
        .btn-start {
            background: linear-gradient(135deg, #00b894, #00cec9);
            color: white;
        }
        .btn-start:hover { transform: scale(1.05); }
        .btn-reset {
            background: linear-gradient(135deg, #636e72, #b2bec3);
            color: white;
        }
        .btn-reset:hover { transform: scale(1.05); }
        .btn:active { transform: scale(0.95); }
        @keyframes breathe {
            0%, 100% { opacity: 0.4; }
            50% { opacity: 1; }
        }
        .breathing { animation: breathe 3s ease-in-out infinite; }
    </style>
</head>
<body>
    <div id="bgOverlay" class="breathing"></div>
    <div class="container">
        <h1>🍅</h1>
        <p class="status" id="statusText">等待开始</p>
        <div class="timer" id="timerDisplay">25:00</div>
        <div class="progress"><div class="progress-bar" id="progressBar" style="width: 0%"></div></div>
        <div class="btn-group">
            <button class="btn btn-start" id="startBtn">开始专注</button>
            <button class="btn btn-reset" id="resetBtn">重置</button>
        </div>
    </div>
    <script>
        const STATE = { IDLE: 'idle', FOCUS: 'focus', BREAK: 'break', COMPLETED: 'completed' };
        let currentState = STATE.IDLE;

        function updateUI(state, time, brightness) {
            const bg = document.getElementById('bgOverlay');
            const status = document.getElementById('statusText');
            const timer = document.getElementById('timerDisplay');
            const progress = document.getElementById('progressBar');
            const startBtn = document.getElementById('startBtn');

            timer.textContent = time;

            if (state === STATE.FOCUS) {
                bg.style.background = `rgba(0, ${brightness}, ${Math.round(brightness * 0.5)}, 0.6)`;
                status.textContent = '专注中...';
                startBtn.disabled = true;
                progress.style.width = (100 - Math.round(brightness * 100 / 255)) + '%';
            } else if (state === STATE.BREAK) {
                bg.style.background = '#fdcb6e';
                bg.style.opacity = '0.8';
                status.textContent = '休息中';
                progress.style.width = '0%';
            } else if (state === STATE.COMPLETED) {
                bg.style.background = '#e17055';
                bg.style.opacity = '1';
                status.textContent = '🎉 完成！';
                progress.style.width = '100%';
                startBtn.disabled = false;
            } else {
                bg.style.background = '#2d3436';
                bg.style.opacity = '1';
                status.textContent = '等待开始';
                progress.style.width = '0%';
                startBtn.disabled = false;
            }
        }

        function updateStatus() {
            fetch('/status')
            .then(r => r.json())
            .then(data => {
                currentState = data.state;
                updateUI(data.state, data.time, data.brightness);
            });
        }

        document.getElementById('startBtn').addEventListener('click', () => fetch('/start'));
        document.getElementById('resetBtn').addEventListener('click', () => fetch('/reset'));

        setInterval(updateStatus, 500);
        updateStatus();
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
    json += "\"locked\":" + String(timerLocked ? "true" : "false") + ",";
    json += "\"brightness\":" + String(breathBrightness);
    json += "}";
    server.send(200, "application/json", json);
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

void setup() {
    Serial.begin(115200);

    pinMode(BUTTON_PIN, INPUT_PULLUP);
    ledcAttach(BUZZER_PIN, BUZZER_FREQ, BUZZER_RESOLUTION);
    buzzerOff();

    pixels.begin();
    pixels.clear();
    pixels.show();

    if(!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
        while(1);
    }
    display.clearDisplay();
    display.display();

    WiFi.begin(ssid, password);
    while (WiFi.status() != WL_CONNECTED) {
        delay(500);
    }
    Serial.println("WiFi connected");

    server.on("/", handleRoot);
    server.on("/status", handleStatus);
    server.on("/start", handleStart);
    server.on("/reset", handleReset);
    server.begin();

    Serial.print("Server started. IP: ");
    Serial.println(WiFi.localIP());

    updateDisplay();
}

void loop() {
    server.handleClient();

    unsigned long now = millis();

    int buttonState = digitalRead(BUTTON_PIN);
    if (buttonState == LOW && !buttonPressed && now - lastButtonTime > DEBOUNCE_DELAY) {
        buttonPressed = true;
        lastButtonTime = now;
        if (!timerLocked) {
            startTimer();
            updateDisplay();
        }
    }
    if (buttonState == HIGH && buttonPressed) {
        buttonPressed = false;
    }

    static unsigned long lastDisplayUpdate = 0;
    if (now - lastDisplayUpdate > 1000) {
        lastDisplayUpdate = now;
        if (currentState == FOCUS || currentState == BREAK) {
            updateDisplay();
        }
    }

    if (currentState == FOCUS) {
        if (now - startTime >= FOCUS_DURATION) {
            currentState = BREAK;
            startTime = now;
            updateDisplay();
        }
    } else if (currentState == BREAK) {
        if (now - startTime >= BREAK_DURATION) {
            currentState = COMPLETED;
            timerLocked = false;
            playMarioVictory();
            delay(500);
            playMarioPipeSound();
            pixels.clear();
            pixels.show();
            updateDisplay();
        }
    }

    updateBreathEffect();
}