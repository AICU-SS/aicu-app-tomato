#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>

#define BUTTON_PIN 9
#define LED_PIN 8
#define BUZZER_PIN 19
#define NUM_LEDS 4

#define BUZZER_RESOLUTION 8
#define BUZZER_FREQ 5000

const char* ssid = "YOUR_SSID";
const char* password = "YOUR_PASSWORD";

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

// ==============================================
// 呼吸效果配置（0.3Hz 正弦波）
// 公式: brightness(t) = (1 + cos(2πft)) × 127.5
// 频率 f = 0.3Hz，周期 ≈ 3333ms
// ==============================================
#define BREATHE_FREQUENCY 0.3f    // 呼吸频率 0.3Hz（自然呼吸节奏）
#define BREATHE_PERIOD    (1000.0f / BREATHE_FREQUENCY)  // 呼吸周期（毫秒）

unsigned long breathStartTime = 0;  // 呼吸效果开始时间
bool breathActive = false;          // 呼吸效果是否激活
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
    updateDisplay();
}

void playBuzzer() {
    digitalWrite(BUZZER_PIN, HIGH);
    delay(100);
    digitalWrite(BUZZER_PIN, LOW);
    delay(100);
    digitalWrite(BUZZER_PIN, HIGH);
    delay(100);
    digitalWrite(BUZZER_PIN, LOW);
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
        buzzerOff();
        delay(30);
    }
    buzzerOff();
}

void playCoinSound() {
    buzzerTone(800, 100);
    buzzerOff();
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

void updateBreathEffect() {
    pixels.clear();
    
    if (currentState == IDLE) {
        pixels.show();
        return;
    }
    
    uint32_t color;
    uint8_t brightness;
    unsigned long currentTime = millis();
    
    switch (currentState) {
        case FOCUS: {
            color = pixels.Color(0, 255, 0);
            
            // ==============================================
            // 0.3Hz 正弦波呼吸效果
            // 使用余弦函数实现平滑的亮度变化
            // brightness(t) = (1 + cos(2πft)) × 127.5
            // ==============================================
            if (!breathActive) {
                breathStartTime = currentTime;
                breathActive = true;
            }
            
            unsigned long elapsed = currentTime - breathStartTime;
            float phase = (elapsed / BREATHE_PERIOD) * 2 * PI;  // 计算相位
            brightness = (uint8_t)((1.0f + cos(phase)) * 127.5f);  // 正弦波亮度计算
            
            pixels.fill(color);
            break;
        }
        case BREAK:
            color = pixels.Color(255, 255, 0);
            brightness = 200;
            pixels.fill(color);
            break;
        case COMPLETED:
            color = pixels.Color(255, 128, 0);
            brightness = 255;
            pixels.fill(color);
            break;
        default:
            return;
    }
    pixels.setBrightness(brightness);
    pixels.show();
}

void handleRoot() {
    String html = R"rawliteral(
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>🍅 沉浸式番茄专注</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; }
        :root {
            --focus-color: #00b894;
            --break-color: #fdcb6e;
            --alert-color: #e17055;
            --idle-color: #0a0e14;
            --text-color: #ffffff;
        }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', sans-serif;
            height: 100vh;
            width: 100vw;
            overflow: hidden;
            position: relative;
            background-color: var(--idle-color);
            color: var(--text-color);
            transition: background-color 1s cubic-bezier(0.4, 0, 0.2, 1);
        }
        #initContainer {
            position: absolute; top: 0; left: 0; width: 100%; height: 100%; display: flex; flex-direction: column;
            align-items: center; justify-content: center; z-index: 100; background: rgba(10, 14, 20, 0.95); backdrop-filter: blur(20px);
        }
        .init-content { text-align: center; padding: 40px; max-width: 600px; }
        h1 {
            font-size: 3.5em; font-weight: 800; margin-bottom: 20px;
            background: linear-gradient(135deg, var(--focus-color), #3498db);
            -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;
        }
        .subtitle { font-size: 1.2em; color: #a0aec0; margin-bottom: 40px; line-height: 1.6; }
        .feature-list { text-align: left; margin: 30px 0; padding: 20px; background: rgba(255, 255, 255, 0.05); border-radius: 15px; }
        .feature-item { margin: 15px 0; color: #cbd5e0; display: flex; align-items: center; }
        .feature-item::before { content: "✓"; color: var(--focus-color); margin-right: 10px; font-weight: bold; }
        .btn {
            border: none; border-radius: 20px; padding: 25px 50px; font-size: 1.5em; font-weight: 700; cursor: pointer;
            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); text-align: center; position: relative; overflow: hidden;
            min-width: 300px; margin: 20px 0;
        }
        .btn.primary {
            background: linear-gradient(135deg, var(--focus-color), #1dd1a1); color: white;
            box-shadow: 0 20px 40px rgba(0, 184, 148, 0.3);
        }
        .btn.primary:hover { transform: translateY(-5px); box-shadow: 0 25px 50px rgba(0, 184, 148, 0.4); }
        .btn.primary:active { transform: translateY(-2px); }
        .btn.primary:disabled { background: #666; cursor: not-allowed; box-shadow: none; transform: none; }
        .license-link { color: #3498db; cursor: pointer; text-decoration: underline; font-size: 1em; margin-top: 10px; display: inline-block; }
        .license-modal {
            position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.9);
            z-index: 9999; display: none; align-items: center; justify-content: center; padding: 20px;
        }
        .license-content {
            background: #1a1a1a; border-radius: 15px; padding: 30px; max-width: 800px;
            max-height: 80vh; overflow-y: auto; color: #e0e0e0; line-height: 1.6; font-size: 0.9em;
        }
        .license-close {
            position: absolute; top: 20px; right: 20px; background: var(--alert-color); color: white;
            border: none; border-radius: 50%; width: 40px; height: 40px; font-size: 1.2em; cursor: pointer;
        }
        #focusContainer {
            position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 50; display: none;
        }
        #focusCanvas {
            position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 1;
        }
        .timer-overlay {
            position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 2; text-align: center;
        }
        .timer-display {
            font-size: 6em; font-weight: 900; font-family: 'JetBrains Mono', 'Courier New', monospace;
            letter-spacing: 4px; text-shadow: 0 0 40px rgba(255, 255, 255, 0.3); margin-bottom: 20px;
        }
        .status-text { font-size: 2.5em; font-weight: 700; letter-spacing: 2px; }
        .alert-overlay {
            position: absolute; top: 0; left: 0; width: 100%; height: 100%; background-color: var(--alert-color);
            z-index: 1000; opacity: 0; pointer-events: none; transition: opacity 0.3s ease;
        }
        .alert-overlay.active { opacity: 0.8; }
        .disturb-count {
            position: absolute; top: 40px; right: 40px; font-size: 1.2em; color: rgba(255, 255, 255, 0.8); z-index: 3;
        }
        #breakContainer {
            position: absolute; top: 0; left: 0; width: 100%; height: 100%; background-color: var(--break-color);
            z-index: 40; display: none; flex-direction: column; align-items: center; justify-content: center;
        }
        .break-content { text-align: center; padding: 40px; }
        .break-timer {
            font-size: 5em; font-weight: 900; font-family: 'JetBrains Mono', 'Courier New', monospace;
            letter-spacing: 4px; margin: 30px 0; color: rgba(0, 0, 0, 0.8);
        }
        .break-message {
            font-size: 2em; color: rgba(0, 0, 0, 0.7); max-width: 600px; line-height: 1.5;
        }
        @media (max-width: 768px) {
            h1 { font-size: 2.5em; }
            .btn { padding: 20px 40px; font-size: 1.3em; min-width: 250px; }
            .timer-display { font-size: 4.5em; }
            .status-text { font-size: 2em; }
            .break-timer { font-size: 4em; }
            .break-message { font-size: 1.5em; }
        }
        @media (max-width: 480px) {
            h1 { font-size: 2em; }
            .btn { padding: 18px 35px; font-size: 1.2em; min-width: 220px; }
            .timer-display { font-size: 3.5em; }
            .status-text { font-size: 1.8em; }
            .break-timer { font-size: 3.5em; }
            .break-message { font-size: 1.3em; }
        }
    </style>
</head>
<body>
    <div id="initContainer">
        <div class="init-content">
            <h1>🍅 沉浸式番茄专注</h1>
            <div class="subtitle">
                全屏沉浸式工作体验，屏蔽一切干扰，专注25分钟
            </div>
            <div class="feature-list">
                <div class="feature-item">启动后隐藏所有界面元素，只保留纯色背景</div>
                <div class="feature-item">背景呼吸灯效果，营造专注氛围</div>
                <div class="feature-item">25分钟专注 + 5分钟休整的完整周期</div>
                <div class="feature-item">休整期自动切换为舒缓的黄色背景</div>
                <div class="feature-item">硬件灯光与Web完全同步</div>
            </div>
            <button class="btn primary" id="startBtn">开始专注 (25+5分钟)</button>
            <div class="license-link" id="licenseLink">查看开源许可证</div>
        </div>
    </div>
    <div id="focusContainer">
        <canvas id="focusCanvas"></canvas>
        <div class="timer-overlay">
            <div class="timer-display" id="focusTimer">25:00</div>
            <div class="status-text" id="focusStatus">专注中</div>
        </div>
        <div class="disturb-count" id="disturbCount">状态: 同步中</div>
        <div class="alert-overlay" id="alertOverlay"></div>
    </div>
    <div id="breakContainer">
        <div class="break-content">
            <h2 style="color: rgba(0, 0, 0, 0.8); font-size: 3em;">🔄 休息时间</h2>
            <div class="break-timer" id="breakTimer">5:00</div>
            <div class="break-message">
                专注25分钟已完成！请放松5分钟<br>
                起身走走、喝点水、看看远方
            </div>
        </div>
    </div>
    <div class="license-modal" id="licenseModal">
        <button class="license-close" id="licenseClose">×</button>
        <div class="license-content" id="licenseContent">
            <h2 style="text-align: center; margin-bottom: 20px; color: var(--focus-color);">Apache License</h2>
            <h3 style="margin: 15px 0;">Version 2.0, January 2004</h3>
            <p style="margin-bottom: 20px;">http://www.apache.org/licenses/</p>
            <h3 style="margin: 15px 0;">END OF TERMS AND CONDITIONS</h3>
            <p style="background: #2a2a2a; padding: 15px; border-radius: 8px; margin: 15px 0;">
                Copyright (c) 2026 悦和美物（YinHarmonoy，chider）<br>
                Licensed under the Apache License, Version 2.0
            </p>
        </div>
    </div>
    <script>
        const STATE = { IDLE: 'idle', FOCUS: 'focus', BREAK: 'break', COMPLETED: 'completed' };
        let currentState = STATE.IDLE;
        let timerInterval = null;
        let canvas = null;
        let ctx = null;
        let animationId = null;
        const initContainer = document.getElementById('initContainer');
        const focusContainer = document.getElementById('focusContainer');
        const breakContainer = document.getElementById('breakContainer');
        const focusTimer = document.getElementById('focusTimer');
        const breakTimer = document.getElementById('breakTimer');
        const focusStatus = document.getElementById('focusStatus');
        const alertOverlay = document.getElementById('alertOverlay');
        const startBtn = document.getElementById('startBtn');
        const licenseLink = document.getElementById('licenseLink');
        const licenseModal = document.getElementById('licenseModal');
        const licenseClose = document.getElementById('licenseClose');

        function initCanvas() {
            canvas = document.getElementById('focusCanvas');
            ctx = canvas.getContext('2d');
            const dpr = window.devicePixelRatio || 1;
            const rect = canvas.getBoundingClientRect();
            canvas.width = rect.width * dpr;
            canvas.height = rect.height * dpr;
            canvas.style.width = `${rect.width}px`;
            canvas.style.height = `${rect.height}px`;
            ctx.scale(dpr, dpr);
        }

        function createBreathingEffect(brightness) {
            if (canvas === null) return;
            const width = canvas.width / (window.devicePixelRatio || 1);
            const height = canvas.height / (window.devicePixelRatio || 1);
            const centerX = width / 2;
            const centerY = height / 2;
            const maxRadius = Math.sqrt(centerX * centerX + centerY * centerY);
            ctx.clearRect(0, 0, width, height);

            const pulse = 0.3 + 0.7 * (brightness / 255);
            const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, maxRadius * pulse);

            let colorStart, colorEnd;
            if (currentState === STATE.FOCUS) {
                colorStart = 'rgba(0, ' + brightness + ', ' + Math.round(brightness * 0.7) + ', 0.9)';
                colorEnd = 'rgba(0, ' + brightness + ', ' + Math.round(brightness * 0.7) + ', 0)';
            } else if (currentState === STATE.BREAK) {
                colorStart = 'rgba(' + brightness + ', ' + brightness + ', 0, 0.9)';
                colorEnd = 'rgba(' + brightness + ', ' + brightness + ', 0, 0)';
            } else {
                colorStart = 'rgba(0, 0, 0, 0.9)';
                colorEnd = 'rgba(0, 0, 0, 0)';
            }

            gradient.addColorStop(0, colorStart);
            gradient.addColorStop(1, colorEnd);
            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, width, height);
        }

        function updateStatus() {
            fetch('/status')
            .then(r => r.json())
            .then(data => {
                currentState = data.state;
                startBtn.disabled = data.locked;

                if (currentState === 'focus') {
                    initContainer.style.display = 'none';
                    focusContainer.style.display = 'block';
                    breakContainer.style.display = 'none';
                    document.body.style.backgroundColor = 'var(--idle-color)';
                    focusTimer.textContent = data.time;
                    focusStatus.textContent = '专注中';
                    if (!canvas) initCanvas();
                    createBreathingEffect(data.brightness);
                } else if (currentState === 'break') {
                    focusContainer.style.display = 'none';
                    breakContainer.style.display = 'flex';
                    document.body.style.backgroundColor = 'var(--break-color)';
                    breakTimer.textContent = data.time;
                    if (canvas) createBreathingEffect(data.brightness);
                } else if (currentState === 'completed') {
                    focusContainer.style.display = 'none';
                    breakContainer.style.display = 'none';
                    initContainer.style.display = 'flex';
                    document.body.style.backgroundColor = 'var(--idle-color)';
                } else {
                    focusContainer.style.display = 'none';
                    breakContainer.style.display = 'none';
                    initContainer.style.display = 'flex';
                    document.body.style.backgroundColor = 'var(--idle-color)';
                }
            })
            .catch(err => {});
        }

        startBtn.addEventListener('click', () => {
            fetch('/start');
        });

        licenseLink.addEventListener('click', () => {
            licenseModal.style.display = 'flex';
            document.body.style.overflow = 'hidden';
        });

        licenseClose.addEventListener('click', () => {
            licenseModal.style.display = 'none';
            document.body.style.overflow = '';
        });

        licenseModal.addEventListener('click', (e) => {
            if (e.target === licenseModal) {
                licenseModal.style.display = 'none';
                document.body.style.overflow = '';
            }
        });

        setInterval(updateStatus, 100);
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
            Serial.println("Timer started by button");
        }
    }
    if (buttonState == HIGH && buttonPressed) {
        buttonPressed = false;
    }

    if (currentState == FOCUS) {
        if (now - startTime >= FOCUS_DURATION) {
            currentState = BREAK;
            startTime = now;
            Serial.println("Switched to BREAK");
        }
    } else if (currentState == BREAK) {
        if (now - startTime >= BREAK_DURATION) {
            currentState = COMPLETED;
            timerLocked = false;
            playMarioVictory();
            Serial.println("Timer completed");
        }
    }

    updateBreathEffect();
}
