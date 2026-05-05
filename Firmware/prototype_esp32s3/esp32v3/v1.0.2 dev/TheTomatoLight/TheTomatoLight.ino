#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <ArduinoJson.h>

// ==================== 硬件配置 ====================
#define LED_PIN     14
#define NUM_LEDS    30

// ==================== 按键配置 ====================
#define BUTTON_PIN  4
#define DEBOUNCE_DELAY 50

Adafruit_NeoPixel strip(NUM_LEDS, LED_PIN, NEO_GRB + NEO_KHZ800);

// ==================== 状态机 ====================
enum SystemState {
  STATE_IDLE_OFF,
  STATE_GREEN_FOCUS,
  STATE_GREEN_WARNING,
  STATE_YELLOW_BREAK,
  STATE_YELLOW_WARNING,
  STATE_YELLOW_FLASHING
};

// ==================== 【核心缓存变量】 ====================
SystemState currentState = STATE_IDLE_OFF;
unsigned long stateStartTime = 0;
bool isTimerRunning = false;  // 全局缓存：是否正在运行计时

const unsigned long FOCUS_DURATION = 25 * 60 * 1000;
const unsigned long BREAK_DURATION = 5 * 60 * 1000;
const unsigned long WARNING_DURATION = 15 * 1000;
const unsigned long FLASHING_DURATION = 10 * 1000;

// ==================== 灯光 ====================
unsigned long lastBreathUpdate = 0;
int breathBrightness = 0;
bool breathDirection = true;

// ==================== 网络 ====================
const char* ssid = "Hi_juice";
const char* password = "aa555888";
WebServer server(80);

// ==================== 按键 ====================
int lastButtonState = HIGH;
int currentButtonState;
unsigned long lastDebounceTime = 0;

// ==================== 函数声明 ====================
void setState(SystemState newState);
void updateLEDs();
void handleRoot();
void handleApiStatus();
void handleApiSet();
unsigned long calculateRemainingTime();
void updateStateMachine();
void runMarqueeEffect(uint32_t color);
void checkButton();
const char* getStateText(SystemState state);
void syncUIFromHardware();

// ==================== 设置状态（自动更新运行标记） ====================
void setState(SystemState newState) {
  currentState = newState;
  stateStartTime = millis();

  // 运行中标记：只有待机是停止，其他全部是运行
  isTimerRunning = (newState != STATE_IDLE_OFF);

  Serial.print("状态切换: ");
  Serial.println(newState);
  Serial.print("运行状态: ");
  Serial.println(isTimerRunning ? "运行中" : "待机");
  
  updateLEDs();
}

// ==================== 灯光 ====================
void updateLEDs() {
  strip.clear();
  uint32_t color = 0;
  uint8_t brightness = 100;
  unsigned long currentTime = millis();

  switch (currentState) {
    case STATE_IDLE_OFF:
      strip.show();
      return;

    case STATE_GREEN_FOCUS:
      color = strip.Color(0, 255, 0);
      if (currentTime - lastBreathUpdate > 20) {
        lastBreathUpdate = currentTime;
        breathBrightness += breathDirection ? 5 : -5;
        if (breathBrightness >= 255) { breathBrightness = 255; breathDirection = false; }
        if (breathBrightness <= 50)  { breathBrightness = 50;  breathDirection = true; }
      }
      brightness = breathBrightness;
      strip.fill(color);
      break;

    case STATE_GREEN_WARNING:
    case STATE_YELLOW_WARNING:
      runMarqueeEffect(currentState == STATE_GREEN_WARNING ? 
                       strip.Color(0, 255, 0) : strip.Color(255, 255, 0));
      strip.show();
      return;

    case STATE_YELLOW_BREAK:
      color = strip.Color(255, 255, 0);
      brightness = 200;
      strip.fill(color);
      break;

    case STATE_YELLOW_FLASHING:
      color = strip.Color(255, 255, 0);
      brightness = ((currentTime / 500) % 2) ? 255 : 0;
      strip.fill(color);
      break;
  }
  strip.setBrightness(brightness);
  strip.show();
}

// ==================== 状态文本辅助函数 ====================
const char* getStateText(SystemState state) {
  switch(state) {
    case STATE_IDLE_OFF: return "待机";
    case STATE_GREEN_FOCUS: return "专注中";
    case STATE_GREEN_WARNING: return "专注中 (即将切换)";
    case STATE_YELLOW_BREAK: return "休息中";
    case STATE_YELLOW_WARNING: return "休息中 (即将切换)";
    case STATE_YELLOW_FLASHING: return "即将结束";
    default: return "未知";
  }
}

// ==================== 计算剩余时间 ====================
unsigned long calculateRemainingTime() {
  unsigned long elapsed = millis() - stateStartTime;
  unsigned long totalDuration = 0;

  switch (currentState) {
    case STATE_GREEN_FOCUS: totalDuration = FOCUS_DURATION; break;
    case STATE_YELLOW_BREAK: totalDuration = BREAK_DURATION; break;
    case STATE_GREEN_WARNING:
    case STATE_YELLOW_WARNING: totalDuration = WARNING_DURATION; break;
    case STATE_YELLOW_FLASHING: totalDuration = FLASHING_DURATION; break;
    default: return 0;
  }
  return (elapsed > totalDuration) ? 0 : (totalDuration - elapsed);
}

// ==================== 状态机 ====================
void updateStateMachine() {
  unsigned long currentTime = millis();
  unsigned long stateElapsed = currentTime - stateStartTime;

  switch (currentState) {
    case STATE_GREEN_FOCUS:
      if (stateElapsed > (FOCUS_DURATION - WARNING_DURATION)) {
        setState(STATE_GREEN_WARNING);
      } else if (stateElapsed > FOCUS_DURATION) {
        setState(STATE_YELLOW_BREAK);
      }
      break;

    case STATE_GREEN_WARNING:
      if (stateElapsed > WARNING_DURATION) {
        setState(STATE_YELLOW_BREAK);
      }
      break;

    case STATE_YELLOW_BREAK:
      if (stateElapsed > (BREAK_DURATION - WARNING_DURATION)) {
        setState(STATE_YELLOW_WARNING);
      } else if (stateElapsed > BREAK_DURATION) {
        setState(STATE_YELLOW_FLASHING);
      }
      break;

    case STATE_YELLOW_WARNING:
      if (stateElapsed > WARNING_DURATION) {
        setState(STATE_YELLOW_FLASHING);
      }
      break;

    case STATE_YELLOW_FLASHING:
      if (stateElapsed > FLASHING_DURATION) {
        setState(STATE_IDLE_OFF);
      }
      break;

    case STATE_IDLE_OFF:
      break;
  }
}

void runMarqueeEffect(uint32_t color) {
  unsigned long now = millis();
  unsigned long elapsedInEffect = now - stateStartTime;
  int cycleDuration = 2000;
  int totalEffectTime = cycleDuration * 3;

  if (elapsedInEffect >= totalEffectTime) {
    strip.fill(color);
    strip.setBrightness(200);
    return;
  }

  int posInCycle = elapsedInEffect % cycleDuration;
  int ledPos = map(posInCycle, 0, cycleDuration, 0, NUM_LEDS * 2);
  strip.clear();

  for (int i = 0; i < NUM_LEDS; i++) {
    int distance = abs(i - ledPos % NUM_LEDS);
    if (distance < 3) {
      strip.setPixelColor(i, color);
      strip.setBrightness(255 - distance * 85);
    }
  }
}

// ==================== 按键检测（只在待机有效） ====================
void checkButton() {
  currentButtonState = digitalRead(BUTTON_PIN);
  unsigned long currentTime = millis();

  if (currentButtonState != lastButtonState) {
    lastDebounceTime = currentTime;
  }

  if ((currentTime - lastDebounceTime) > DEBOUNCE_DELAY) {
    // 【运行中直接屏蔽按键】
    if (currentButtonState == LOW && currentState == STATE_IDLE_OFF) {
      Serial.println("物理按键：启动番茄");
      setState(STATE_GREEN_FOCUS);
    }
  }
  lastButtonState = currentButtonState;
}

// ==================== Web ====================
void handleRoot() {
  String html = R"rawliteral(
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>🍅 沉浸式番茄专注</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
            -webkit-tap-highlight-color: transparent;
            -webkit-user-select: none;
            user-select: none;
        }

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
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            z-index: 100;
            background: rgba(10, 14, 20, 0.95);
            backdrop-filter: blur(20px);
        }

        .init-content {
            text-align: center;
            padding: 40px;
            max-width: 600px;
        }

        h1 {
            font-size: 3.5em;
            font-weight: 800;
            margin-bottom: 20px;
            background: linear-gradient(135deg, var(--focus-color), #3498db);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            background-clip: text;
        }

        .subtitle {
            font-size: 1.2em;
            color: #a0aec0;
            margin-bottom: 40px;
            line-height: 1.6;
        }

        .feature-list {
            text-align: left;
            margin: 30px 0;
            padding: 20px;
            background: rgba(255, 255, 255, 0.05);
            border-radius: 15px;
        }

        .feature-item {
            margin: 15px 0;
            color: #cbd5e0;
            display: flex;
            align-items: center;
        }

        .feature-item::before {
            content: "✓";
            color: var(--focus-color);
            margin-right: 10px;
            font-weight: bold;
        }

        .btn {
            border: none;
            border-radius: 20px;
            padding: 25px 50px;
            font-size: 1.5em;
            font-weight: 700;
            cursor: pointer;
            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            text-align: center;
            position: relative;
            overflow: hidden;
            min-width: 300px;
            margin: 20px 0;
        }

        .btn.primary {
            background: linear-gradient(135deg, var(--focus-color), #1dd1a1);
            color: white;
            box-shadow: 0 20px 40px rgba(0, 184, 148, 0.3);
        }

        .btn.primary:hover {
            transform: translateY(-5px);
            box-shadow: 0 25px 50px rgba(0, 184, 148, 0.4);
        }

        .btn.primary:active {
            transform: translateY(-2px);
        }

        #focusContainer {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            z-index: 50;
            display: none;
        }

        #focusCanvas {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            z-index: 1;
        }

        .timer-overlay {
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: 2;
            text-align: center;
        }

        .timer-display {
            font-size: 6em;
            font-weight: 900;
            font-family: 'JetBrains Mono', 'Cascadia Code', 'Courier New', monospace;
            letter-spacing: 4px;
            text-shadow: 0 0 40px rgba(255, 255, 255, 0.3);
            margin-bottom: 20px;
        }

        .status-text {
            font-size: 2.5em;
            font-weight: 700;
            letter-spacing: 2px;
        }

        .alert-overlay {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background-color: var(--alert-color);
            z-index: 1000;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.3s ease;
        }

        .alert-overlay.active {
            opacity: 0.8;
        }

        .disturb-count {
            position: absolute;
            top: 40px;
            right: 40px;
            font-size: 1.2em;
            color: rgba(255, 255, 255, 0.8);
            z-index: 3;
        }

        #breakContainer {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background-color: var(--break-color);
            z-index: 40;
            display: none;
            flex-direction: column;
            align-items: center;
            justify-content: center;
        }

        .break-content {
            text-align: center;
            padding: 40px;
        }

        .break-timer {
            font-size: 5em;
            font-weight: 900;
            font-family: 'JetBrains Mono', 'Cascadia Code', 'Courier New', monospace;
            letter-spacing: 4px;
            margin: 30px 0;
            color: rgba(0, 0, 0, 0.8);
        }

        .break-message {
            font-size: 2em;
            color: rgba(0, 0, 0, 0.7);
            max-width: 600px;
            line-height: 1.5;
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
                <div class="feature-item">触摸屏幕视为干扰，短暂显示警告</div>
                <div class="feature-item">25分钟专注 + 5分钟休整的完整周期</div>
                <div class="feature-item">休整期自动切换为舒缓的黄色背景</div>
            </div>

            <button class="btn primary" id="startBtn">开始专注 (25+5分钟)</button>
        </div>
    </div>

    <div id="focusContainer">
        <canvas id="focusCanvas"></canvas>
        <div class="timer-overlay">
            <div class="timer-display" id="focusTimer">25:00</div>
            <div class="status-text" id="focusStatus">专注中</div>
        </div>
        <div class="disturb-count" id="disturbCount">干扰: 0次</div>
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

    <script>
        const STATE = {
            IDLE: 0,
            FOCUS: 1,
            WARNING_FOCUS: 2,
            BREAK: 3,
            WARNING_BREAK: 4,
            FLASHING: 5
        };

        let localState = STATE.IDLE;
        let disturbCount = 0;
        let timerInterval = null;
        let canvas = null;
        let ctx = null;
        let animationId = null;
        let lastTouchTime = 0;
        const TOUCH_COOLDOWN = 2000;
        const POLL_INTERVAL = 1000;

        const initContainer = document.getElementById('initContainer');
        const focusContainer = document.getElementById('focusContainer');
        const breakContainer = document.getElementById('breakContainer');
        const focusTimer = document.getElementById('focusTimer');
        const breakTimer = document.getElementById('breakTimer');
        const focusStatus = document.getElementById('focusStatus');
        const disturbCountEl = document.getElementById('disturbCount');
        const alertOverlay = document.getElementById('alertOverlay');
        const startBtn = document.getElementById('startBtn');

        function initCanvas() {
            canvas = document.getElementById('focusCanvas');
            ctx = canvas.getContext('2d');
            const dpr = window.devicePixelRatio || 1;
            const rect = canvas.getBoundingClientRect();
            canvas.width = rect.width * dpr;
            canvas.height = rect.height * dpr;
            canvas.style.width = rect.width + 'px';
            canvas.style.height = rect.height + 'px';
            ctx.scale(dpr, dpr);
        }

        function createBreathingEffect() {
            if (canvas === null) return;
            const width = canvas.width / (window.devicePixelRatio || 1);
            const height = canvas.height / (window.devicePixelRatio || 1);
            const centerX = width / 2;
            const centerY = height / 2;
            const maxRadius = Math.sqrt(centerX * centerX + centerY * centerY);
            let time = 0;

            function animate() {
                if (localState !== STATE.FOCUS && localState !== STATE.WARNING_FOCUS) return;
                ctx.clearRect(0, 0, width, height);
                const breathingSpeed = 0.002;
                const pulse = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time * breathingSpeed));
                const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, maxRadius * pulse);
                const colorStart = 'rgba(0, 184, 148, 0.9)';
                const colorEnd = 'rgba(0, 184, 148, 0)';
                gradient.addColorStop(0, colorStart);
                gradient.addColorStop(1, colorEnd);
                ctx.fillStyle = gradient;
                ctx.fillRect(0, 0, width, height);
                time += 16;
                animationId = requestAnimationFrame(animate);
            }
            animate();
        }

        function showNotification(message, duration = 3000) {
            const notification = document.createElement('div');
            notification.textContent = message;
            notification.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.9);color:white;padding:15px 30px;border-radius:10px;font-size:1.1em;z-index:2000;opacity:0;transition:opacity 0.3s ease;';
            document.body.appendChild(notification);
            setTimeout(() => { notification.style.opacity = '1'; }, 10);
            setTimeout(() => {
                notification.style.opacity = '0';
                setTimeout(() => { document.body.removeChild(notification); }, 300);
            }, duration);
        }

        function syncUIFromHardware(data) {
            const hwState = data.state;
            const remaining = data.remaining;
            const isFocusPhase = data.isFocusPhase;
            const isBreakPhase = data.isBreakPhase;
            
            const minutes = Math.floor(remaining / 60000);
            const seconds = Math.floor((remaining % 60000) / 1000);
            const timeStr = minutes.toString().padStart(2, '0') + ':' + seconds.toString().padStart(2, '0');

            if (hwState !== localState) {
                localState = hwState;
                
                if (isFocusPhase) {
                    focusTimer.textContent = timeStr;
                    focusStatus.textContent = data.stateText;
                    initContainer.style.display = 'none';
                    focusContainer.style.display = 'block';
                    breakContainer.style.display = 'none';
                    initCanvas();
                    createBreathingEffect();
                } else if (isBreakPhase) {
                    breakTimer.textContent = timeStr;
                    initContainer.style.display = 'none';
                    focusContainer.style.display = 'none';
                    breakContainer.style.display = 'flex';
                    document.body.style.backgroundColor = 'var(--break-color)';
                    if (animationId) {
                        cancelAnimationFrame(animationId);
                    }
                } else {
                    initContainer.style.display = 'flex';
                    focusContainer.style.display = 'none';
                    breakContainer.style.display = 'none';
                    document.body.style.backgroundColor = 'var(--idle-color)';
                    if (animationId) {
                        cancelAnimationFrame(animationId);
                    }
                }
            } else {
                if (isFocusPhase) {
                    focusTimer.textContent = timeStr;
                    focusStatus.textContent = data.stateText;
                } else if (isBreakPhase) {
                    breakTimer.textContent = timeStr;
                }
            }
        }

        async function syncStatus() {
            try {
                const res = await fetch('/api/status');
                if (!res.ok) {
                    console.error('Status fetch failed:', res.status);
                    return;
                }
                const data = await res.json();
                syncUIFromHardware(data);
            } catch (e) {
                console.error('Sync error:', e);
            }
        }

        function startPolling() {
            if (timerInterval) clearInterval(timerInterval);
            timerInterval = setInterval(syncStatus, POLL_INTERVAL);
        }

        async function startFocus() {
            try {
                const res = await fetch('/api/set?state=FOCUS', { method: 'POST' });
                if (res.status === 403) {
                    showNotification('⚠️ 番茄钟已在运行中');
                    return;
                }
                await syncStatus();
            } catch (e) {
                console.error('Start focus error:', e);
            }
        }

        function handleDisturbance() {
            if (localState !== STATE.FOCUS && localState !== STATE.WARNING_FOCUS) return;
            const now = Date.now();
            if (now - lastTouchTime < TOUCH_COOLDOWN) return;
            lastTouchTime = now;
            disturbCount++;
            alertOverlay.classList.add('active');
            setTimeout(() => {
                alertOverlay.classList.remove('active');
            }, 1000);
            disturbCountEl.textContent = '干扰: ' + disturbCount + '次';
            fetch('/api/set?state=ALERT', { method: 'POST' });
            showNotification('⚠️ 检测到干扰 (' + disturbCount + '次)');
        }

        startBtn.addEventListener('click', startFocus);

        document.addEventListener('touchstart', (e) => {
            if (localState === STATE.FOCUS || localState === STATE.WARNING_FOCUS) {
                handleDisturbance();
                e.preventDefault();
            }
        });

        document.addEventListener('click', (e) => {
            if ((localState === STATE.FOCUS || localState === STATE.WARNING_FOCUS) && e.target === document.body) {
                handleDisturbance();
            }
        });

        document.addEventListener('touchmove', (e) => {
            if (localState === STATE.FOCUS || localState === STATE.WARNING_FOCUS) {
                e.preventDefault();
            }
        }, { passive: false });

        document.addEventListener('contextmenu', (e) => {
            if (localState === STATE.FOCUS || localState === STATE.WARNING_FOCUS) {
                e.preventDefault();
            }
        });

        window.addEventListener('resize', () => {
            if (localState === STATE.FOCUS || localState === STATE.WARNING_FOCUS) {
                initCanvas();
            }
        });

        window.onload = async () => {
            await syncStatus();
            startPolling();
            showNotification('点击"开始专注"按钮进入沉浸式工作模式');
        };
    </script>
</body>
</html>
  )rawliteral";
  server.send(200, "text/html; charset=utf-8", html);
}

// ==================== API：返回状态 + 运行标记（增强版） ====================
void handleApiStatus() {
  DynamicJsonDocument doc(512);
  
  unsigned long remaining = calculateRemainingTime();
  
  doc["state"] = (int)currentState;
  doc["stateText"] = getStateText(currentState);
  doc["remaining"] = remaining;
  doc["remainingMinutes"] = remaining / 60000;
  doc["remainingSeconds"] = (remaining % 60000) / 1000;
  doc["running"] = isTimerRunning;
  doc["isFocusPhase"] = (currentState == STATE_GREEN_FOCUS || currentState == STATE_GREEN_WARNING);
  doc["isBreakPhase"] = (currentState == STATE_YELLOW_BREAK || currentState == STATE_YELLOW_WARNING || currentState == STATE_YELLOW_FLASHING);
  doc["version"] = "1.0.2";
  
  String res;
  serializeJson(doc, res);
  server.send(200, "application/json", res);
}

// ==================== API：设置（运行中直接拒绝） ====================
void handleApiSet() {
  if (!server.hasArg("state")) {
    server.send(400, "text/plain", "缺少参数");
    return;
  }

  // ============== 核心锁定 ==============
  if (isTimerRunning) {
    server.send(403, "text/plain", "已在运行，无法启动");
    return;
  }

  String s = server.arg("state");
  if (s == "FOCUS") {
    setState(STATE_GREEN_FOCUS);
  } else if (s == "IDLE") {
    setState(STATE_IDLE_OFF);
  } else if (s == "BREAK") {
    setState(STATE_YELLOW_BREAK);
  } else if (s == "ALERT") {
    setState(STATE_YELLOW_FLASHING);
  }

  server.send(200, "text/plain", "OK");
}

// ==================== SETUP ====================
void setup() {
  Serial.begin(115200);
  strip.begin();
  strip.show();

  pinMode(BUTTON_PIN, INPUT_PULLUP);

  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nIP: " + WiFi.localIP().toString());

  server.on("/", handleRoot);
  server.on("/api/status", handleApiStatus);
  server.on("/api/set", handleApiSet);
  server.begin();
}

// ==================== LOOP ====================
void loop() {
  server.handleClient();
  updateStateMachine();
  updateLEDs();
  checkButton();
  delay(10);
}