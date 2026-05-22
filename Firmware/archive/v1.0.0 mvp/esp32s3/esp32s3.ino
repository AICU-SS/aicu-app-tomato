#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <ArduinoJson.h>
#include <Preferences.h>

// ==================== 版本信息 ====================
#define FIRMWARE_VERSION "v1.0.0"
#define HARDWARE_VERSION "ESP32-S3 MVP"

// ==================== 硬件配置 ====================
#define LED_PIN     48          // GPIO48 - 板载RGB LED
#define NUM_LEDS    30          // 30颗WS2812灯珠

// ==================== 按键配置 ====================
#define BUTTON_PIN  0           // GPIO0  - 启动按钮
#define DEBOUNCE_DELAY 50

// ==================== GPIO分配说明 ====================
// GPIO48: 板载RGB LED (WS2812)
// GPIO43: UART TX (调试串口)
// GPIO44: UART RX (调试串口)
// GPIO0:  启动按钮 (strap引脚，需内部上拉)
// 
// ⚠️ 避免使用的GPIO:
// GPIO3:  JTAG信号源
// GPIO45: VDD_SPI电压
// GPIO46: 启动模式选择
// GPIO35-37: Octal Flash/PSRAM (某些型号)

Adafruit_NeoPixel strip(NUM_LEDS, LED_PIN, NEO_GRB + NEO_KHZ800);
Preferences preferences;  // NVS存储对象

// ==================== 状态机 ====================
enum SystemState {
  STATE_IDLE_OFF,
  STATE_DEMO_MODE,      // 展示模式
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

// ==============================================
// 呼吸效果配置（0.3Hz 正弦波）
// 公式: brightness(t) = (1 + cos(2πft)) × 127.5
// 频率 f = 0.3Hz，周期 ≈ 3333ms
// ==============================================
#define BREATHE_FREQUENCY 0.3f    // 呼吸频率 0.3Hz（自然呼吸节奏）
#define BREATHE_PERIOD    (1000.0f / BREATHE_FREQUENCY)  // 呼吸周期（毫秒）

// ==================== 灯光 ====================
unsigned long breathStartTime = 0; // 呼吸效果开始时间
bool breathActive = false;         // 呼吸效果是否激活
const uint8_t MAX_BRIGHTNESS = 191;    // 最大亮度（降低25%，255*0.75≈191）

// ==================== 展示流程 ====================
bool isInDemoMode = false;         // 是否在展示模式
int demoStep = 0;                  // 展示步骤
unsigned long demoStartTime = 0;   // 展示开始时间

// ==================== 网络配置 ====================
const char* ssid = "Hi_juice";      // 修改为您的WiFi名称
const char* password = "aa555888";  // 修改为您的WiFi密码
WebServer server(80);

// ==================== WiFi配网配置 ====================
#define WIFI_CONNECT_TIMEOUT 10000   // WiFi连接超时 10秒
#define RESET_WIFI_HOLD_TIME 3000   // 长按3秒复位WiFi
#define AP_SSID "TomatoLight"      // Tomato Light AP name
#define AP_PASSWORD "12345678"        // 配置热点密码

bool wifiConnected = false;
bool apMode = false;
unsigned long wifiStartTime = 0;
bool buttonPressed = false;
unsigned long buttonPressStartTime = 0;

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
void initWiFi();           // WiFi初始化
void handleWiFiConfig();  // WiFi配网页面
void handleWiFiSave();     // WiFi保存
void handleWiFiReset();    // WiFi重置
void updateDemoMode();     // 展示模式处理
void updateBreathFrequency(); // 更新呼吸频率
const char* getStateText(SystemState state); // 状态文本

// ==================== 设置状态（自动更新运行标记） ====================
void setState(SystemState newState) {
  currentState = newState;
  stateStartTime = millis();

  isTimerRunning = (newState != STATE_IDLE_OFF && newState != STATE_DEMO_MODE);

  Serial.print("状态切换: ");
  Serial.println(newState);
  Serial.print("运行状态: ");
  Serial.println(isTimerRunning ? "运行中" : "待机");
  
  updateLEDs();
}

// ==================== 展示流程处理 ====================
void updateDemoMode() {
  unsigned long currentTime = millis();
  unsigned long elapsed = currentTime - demoStartTime;
  int extinguished = 0;

  switch (demoStep) {
    case 0:
      strip.fill(strip.Color(0, 255, 0));
      strip.setBrightness(MAX_BRIGHTNESS);
      strip.show();
      if (elapsed > 1000) {
        demoStep = 1;
        demoStartTime = currentTime;
        Serial.println("展示步骤1: 开始分段熄灭");
      }
      break;

    case 1:
      strip.fill(strip.Color(0, 255, 0));
      strip.setBrightness(MAX_BRIGHTNESS);
      extinguished = (elapsed / 500) * 5;
      if (extinguished > NUM_LEDS) extinguished = NUM_LEDS;
      for (int i = NUM_LEDS - extinguished; i < NUM_LEDS; i++) {
        strip.setPixelColor(i, 0);
      }
      strip.show();
      if (elapsed > 3000) {
        demoStep = 2;
        demoStartTime = currentTime;
        Serial.println("展示步骤2: 跑马灯效果");
      }
      break;

    case 2:
      runMarqueeEffect(strip.Color(0, 255, 0));
      strip.setBrightness(MAX_BRIGHTNESS);
      strip.show();
      if (elapsed > 3000) {
        demoStep = 3;
        demoStartTime = currentTime;
        Serial.println("展示步骤3: 切换黄灯");
      }
      break;

    case 3:
      strip.fill(strip.Color(255, 255, 0));
      strip.setBrightness(MAX_BRIGHTNESS);
      strip.show();
      if (elapsed > 1000) {
        demoStep = 4;
        demoStartTime = currentTime;
        Serial.println("展示步骤4: 全灭");
      }
      break;

    case 4:
      strip.clear();
      strip.show();
      if (elapsed > 500) {
        demoStep = 5;
        demoStartTime = currentTime;
        Serial.println("展示步骤5: 结束展示，进入正常专注状态");
      }
      break;

    case 5:
      isInDemoMode = false;
      demoStep = 0;
      setState(STATE_GREEN_FOCUS);
      break;
  }
}

// ==================== 呼吸效果参数说明 ====================
// 使用 0.3Hz 正弦波实现自然呼吸效果
// 公式: brightness(t) = (1 + cos(2πft)) × 127.5
// 频率固定为 0.3Hz，周期约 3333ms
void updateBreathFrequency() {
  Serial.printf("呼吸频率: %.2f Hz, 周期: %.0f ms\n", BREATHE_FREQUENCY, BREATHE_PERIOD);
}

// ==================== 灯光 ====================
void updateLEDs() {
  if (currentState == STATE_DEMO_MODE) {
    updateDemoMode();
    return;
  }

  strip.clear();
  uint32_t color = 0;
  uint8_t brightness = 100;
  unsigned long currentTime = millis();

  switch (currentState) {
    case STATE_IDLE_OFF:
      strip.show();
      return;

    case STATE_GREEN_FOCUS: {
      updateBreathFrequency();
      
      color = strip.Color(0, 255, 0);
      
      // ==============================================
      // 0.3Hz 正弦波呼吸效果
      // 使用余弦函数实现平滑的亮度变化
      // brightness(t) = (1 + cos(2πft)) × 127.5
      // ==============================================
      if (!breathActive) {
        breathStartTime = currentTime;
        breathActive = true;
      }
      
      unsigned long breathElapsed = currentTime - breathStartTime;
      float phase = (breathElapsed / BREATHE_PERIOD) * 2 * PI;  // 计算相位
      int breathBrightness = (int)((1.0f + cos(phase)) * 127.5f);  // 正弦波亮度计算
      brightness = breathBrightness;
      
      unsigned long elapsed = currentTime - stateStartTime;
      int fiveMinuteIntervals = elapsed / (5 * 60 * 1000);
      int ledsToLight = NUM_LEDS - (fiveMinuteIntervals * 5);
      if (ledsToLight < 0) ledsToLight = 0;
      if (ledsToLight > NUM_LEDS) ledsToLight = NUM_LEDS;
      
      for (int i = 0; i < ledsToLight; i++) {
        strip.setPixelColor(i, color);
      }
      break;
    }

    case STATE_GREEN_WARNING:
    case STATE_YELLOW_WARNING:
      runMarqueeEffect(currentState == STATE_GREEN_WARNING ? 
                       strip.Color(0, 255, 0) : strip.Color(255, 255, 0));
      strip.show();
      return;

    case STATE_YELLOW_BREAK:
      color = strip.Color(255, 255, 0);
      brightness = MAX_BRIGHTNESS * 0.78;  // 约150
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
    case STATE_DEMO_MODE: return "展示中";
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

    case STATE_DEMO_MODE:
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
    strip.setBrightness(MAX_BRIGHTNESS);
    return;
  }

  int posInCycle = elapsedInEffect % cycleDuration;
  int ledPos = map(posInCycle, 0, cycleDuration, 0, NUM_LEDS * 2);
  strip.clear();

  for (int i = 0; i < NUM_LEDS; i++) {
    int distance = abs(i - ledPos % NUM_LEDS);
    if (distance < 3) {
      strip.setPixelColor(i, color);
      strip.setBrightness(MAX_BRIGHTNESS - distance * (MAX_BRIGHTNESS / 3));
    }
  }
}

// ==================== 按键检测 ====================
void checkButton() {
  currentButtonState = digitalRead(BUTTON_PIN);
  unsigned long currentTime = millis();

  if (currentButtonState != lastButtonState) {
    lastDebounceTime = currentTime;
  }

  if ((currentTime - lastDebounceTime) > DEBOUNCE_DELAY) {
    if (currentButtonState == LOW) {
      if (!buttonPressed) {
        buttonPressed = true;
        buttonPressStartTime = currentTime;
        Serial.println("Button pressed");
      }
      
      if (currentTime - buttonPressStartTime >= RESET_WIFI_HOLD_TIME) {
        Serial.println("\n!!! WiFi Reset !!!");
        
        for (int i = 0; i < 3; i++) {
          strip.fill(strip.Color(255, 0, 0));
          strip.setBrightness(MAX_BRIGHTNESS);
          strip.show();
          delay(200);
          strip.clear();
          strip.show();
          delay(200);
        }
        
        // 清除NVS配置
        preferences.begin("wifi", false);
        preferences.clear();
        preferences.end();
        
        WiFi.disconnect(true);
        delay(500);
        ESP.restart();
      }
    }
    else if (buttonPressed) {
      buttonPressed = false;
      unsigned long pressDuration = currentTime - buttonPressStartTime;
      
      if (pressDuration < RESET_WIFI_HOLD_TIME && currentState == STATE_IDLE_OFF) {
        Serial.println("Button: Start Demo Mode");
        isInDemoMode = true;
        demoStep = 0;
        demoStartTime = currentTime;
        setState(STATE_DEMO_MODE);
      }
    }
  }
  lastButtonState = currentButtonState;
}

// ==================== Web ====================
void handleRoot() {
  // AP模式下直接显示配置页面
  if (apMode) {
    handleWiFiConfig();
    return;
  }
  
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

        .info-panel {
            position: fixed;
            bottom: 30px;
            left: 30px;
            background: rgba(0, 0, 0, 0.5);
            padding: 15px 20px;
            border-radius: 10px;
            font-size: 0.9em;
            color: #a0aec0;
            z-index: 10;
        }

        .info-panel p {
            margin: 5px 0;
        }

        @media (max-width: 768px) {
            h1 { font-size: 2.5em; }
            .btn { padding: 20px 40px; font-size: 1.3em; min-width: 250px; }
            .timer-display { font-size: 4.5em; }
            .status-text { font-size: 2em; }
            .break-timer { font-size: 4em; }
            .break-message { font-size: 1.5em; }
            .info-panel { display: none; }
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

    <div class="info-panel">
        <p><strong>🍅 番茄灯</strong></p>
        <p id="wifiStatus">网络: 检查中...</p>
        <p>固件: v1.0.0</p>
        <p><a href="/config" style="color:#00b894;text-decoration:none;font-size:0.8em;">⚙️ WiFi配置</a></p>
    </div>

    <script>
        const STATE = {
            IDLE: 0,
            DEMO: 1,
            FOCUS: 2,
            WARNING_FOCUS: 3,
            BREAK: 4,
            WARNING_BREAK: 5,
            FLASHING: 6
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
        
        let breathSpeed = 0.002;
        let breathBrightness = 128;
        let breathDirection = true;

        const initContainer = document.getElementById('initContainer');
        const focusContainer = document.getElementById('focusContainer');
        const breakContainer = document.getElementById('breakContainer');
        const focusTimer = document.getElementById('focusTimer');
        const breakTimer = document.getElementById('breakTimer');
        const focusStatus = document.getElementById('focusStatus');
        const disturbCountEl = document.getElementById('disturbCount');
        const alertOverlay = document.getElementById('alertOverlay');
        const startBtn = document.getElementById('startBtn');
        const wifiStatusEl = document.getElementById('wifiStatus');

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
                const pulse = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time * breathSpeed));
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
            
            if (data.breathSpeed !== undefined) {
                breathSpeed = 0.001 + (6 - data.breathSpeed) * 0.0005;
            }
            if (data.breathBrightness !== undefined) {
                breathBrightness = data.breathBrightness;
            }
            if (data.breathDirection !== undefined) {
                breathDirection = data.breathDirection;
            }
            
            if (wifiStatusEl) {
                if (data.wifiConnected) {
                    wifiStatusEl.textContent = 'WiFi: ' + (data.wifiSSID || '已连接');
                    wifiStatusEl.style.color = '#4caf50';
                } else if (data.apMode) {
                    wifiStatusEl.textContent = 'AP: TomatoLight';
                    wifiStatusEl.style.color = '#ff9800';
                } else {
                    wifiStatusEl.textContent = '网络: 连接中...';
                    wifiStatusEl.style.color = '#999';
                }
            }
            
            const minutes = Math.floor(remaining / 60000);
            const seconds = Math.floor((remaining % 60000) / 1000);
            const timeStr = minutes.toString().padStart(2, '0') + ':' + seconds.toString().padStart(2, '0');

            if (hwState !== localState) {
                localState = hwState;
                
                if (isFocusPhase) {
                    focusTimer.textContent = timeStr;
                    focusStatus.textContent = data.stateText || '专注中';
                    initContainer.style.display = 'none';
                    focusContainer.style.display = 'block';
                    breakContainer.style.display = 'none';
                    document.body.style.backgroundColor = '#00b894';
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
                    focusStatus.textContent = data.stateText || '专注中';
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
  doc["version"] = FIRMWARE_VERSION;
  
  doc["breathFrequency"] = BREATHE_FREQUENCY;
  doc["breathPeriod"] = BREATHE_PERIOD;
  doc["breathActive"] = breathActive;
  
  doc["wifiConnected"] = wifiConnected;
  doc["apMode"] = apMode;
  if (wifiConnected) {
    doc["wifiSSID"] = WiFi.SSID();
    doc["wifiIP"] = WiFi.localIP().toString();
    doc["wifiRSSI"] = WiFi.RSSI();
  } else if (apMode) {
    doc["apIP"] = WiFi.softAPIP().toString();
  }
  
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

// ==================== WiFi配网 ====================
void initWiFi() {
    wifiStartTime = millis();
    
    Serial.println("=== WiFi Init ===");
    
    // 从NVS读取保存的WiFi配置
    preferences.begin("wifi", true);
    String savedSSID = preferences.getString("ssid", "");
    String savedPassword = preferences.getString("password", "");
    preferences.end();
    
    if (savedSSID.length() > 0) {
        Serial.print("从NVS加载WiFi: ");
        Serial.println(savedSSID);
        
        WiFi.mode(WIFI_STA);
        WiFi.begin(savedSSID.c_str(), savedPassword.c_str());
    } else {
        Serial.println("未找到保存的WiFi配置，启动AP模式");
        startAPMode();
    }
}

void startAPMode() {
    if (apMode) return;
    
    apMode = true;
    WiFi.mode(WIFI_AP);
    WiFi.softAP(AP_SSID, AP_PASSWORD);
    
    Serial.println("\n=== AP Mode Started ===");
    Serial.print("AP IP: ");
    Serial.println(WiFi.softAPIP());
    
    // 启动Web服务器
    server.on("/", handleRoot);
    server.on("/api/status", handleApiStatus);
    server.on("/api/set", handleApiSet);
    server.on("/config", handleWiFiConfig);
    server.on("/save", handleWiFiSave);
    server.on("/reset", handleWiFiReset);
    server.begin();
    Serial.println("Web Server Started");
}

void handleWiFiTick() {
    unsigned long elapsed = millis() - wifiStartTime;
    
    // WiFi已连接
    if (wifiConnected) {
        if (!WiFi.isConnected()) {
            wifiConnected = false;
            Serial.println("WiFi disconnected");
        }
        return;
    }
    
    // AP模式已启动
    if (apMode) return;
    
    // 检查WiFi连接状态
    if (WiFi.status() == WL_CONNECTED) {
        wifiConnected = true;
        Serial.println("\nWiFi Connected!");
        Serial.print("IP: ");
        Serial.println(WiFi.localIP());
        
        server.on("/", handleRoot);
        server.on("/api/status", handleApiStatus);
        server.on("/api/set", handleApiSet);
        server.on("/config", handleWiFiConfig);
        server.on("/save", handleWiFiSave);
        server.on("/reset", handleWiFiReset);
        server.begin();
        Serial.println("Web Server Started");
        return;
    }
    
    // 10秒超时，启动AP模式（纯静默，不改变灯光）
    if (elapsed > WIFI_CONNECT_TIMEOUT) {
        startAPMode();
        return;
    }
    
    // 还在尝试中
    if (elapsed % 1000 < 500) {
        Serial.print(".");
    }
}

void handleWiFiConfig() {
    String html = R"rawliteral(
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>WiFi配置 - 番茄灯</title>
    <style>
        body{font-family:Arial;padding:20px;background:#f5f5f5;}
        .container{max-width:400px;margin:0 auto;background:white;padding:30px;border-radius:12px;}
        h1{text-align:center;color:#333;}
        .status{background:)rawliteral";
    html += wifiConnected ? "#e8f5e9" : "#fff3e0";
    html += R"rawliteral(;padding:15px;border-radius:8px;margin:20px 0;font-size:14px;}
        .status.connected{background:#e8f5e9;}
        .status.ap{background:#fff3e0;}
        .status h3{margin:0 0 10px 0;}
        .status p{margin:5px 0;}
        label{display:block;margin:15px 0 5px;color:#555;}
        input{width:100%;padding:12px;border:1px solid #ddd;border-radius:8px;box-sizing:border-box;}
        button{width:100%;padding:15px;margin-top:20px;border:none;border-radius:8px;background:#00b894;color:white;font-size:16px;cursor:pointer;}
        button:hover{background:#00a885;}
        .reset-btn{background:#e74c3c;}
        .back{text-align:center;margin-top:15px;}
        .back a{color:#00b894;text-decoration:none;}
        .info{background:#e3f2fd;padding:10px 15px;border-radius:8px;margin-top:15px;font-size:13px;}
    </style>
</head>
<body>
    <div class="container">
        <h1>⚙️ WiFi配置</h1>
        <div class="status )rawliteral";
    html += wifiConnected ? "connected" : "ap";
    html += R"rawliteral(">
            <h3>)rawliteral";
    if (wifiConnected) {
        html += "✓ WiFi已连接";
    } else if (apMode) {
        html += "📶 AP模式 (未配置WiFi)";
    } else {
        html += "⏳ 正在连接...";
    }
    html += R"rawliteral(</h3>
            <p><b>模式:</b> )rawliteral";
    if (wifiConnected) {
        html += "WiFi Station";
    } else {
        html += "AP热点";
    }
    html += R"rawliteral(</p>)rawliteral";
    if (wifiConnected) {
        html += R"rawliteral(
            <p><b>SSID:</b> )rawliteral";
        html += WiFi.SSID();
        html += R"rawliteral(</p>
            <p><b>IP:</b> )rawliteral";
        html += WiFi.localIP().toString();
        html += R"rawliteral(</p>
            <p><b>信号:</b> )rawliteral";
        html += String(WiFi.RSSI()) + " dBm";
        html += R"rawliteral(</p>)rawliteral";
    } else {
        html += R"rawliteral(
            <p><b>热点名:</b> TomatoLight</p>
            <p><b>密码:</b> 12345678</p>)rawliteral";
    }
    html += R"rawliteral(
        </div>
        
        <div class="info">
            <b>📌 配网说明：</b><br>
            连接热点后访问 192.168.4.1<br>
            修改上方WiFi信息即可远程配置
        </div>
        
        <form action="/save" method="POST">
            <label>WiFi名称 (SSID)</label>
            <input type="text" name="ssid" placeholder="输入WiFi名称" value=")rawliteral";
    html += ssid;
    html += R"rawliteral(">
            
            <label>WiFi密码</label>
            <input type="password" name="password" placeholder="输入WiFi密码">
            
            <button type="submit">保存并重启</button>
        </form>
        
        <form action="/reset" method="POST" style="margin-top:10px;">
            <button type="submit" class="reset-btn">重置WiFi配置</button>
        </form>
        
        <div class="back">
            <a href="/">← 返回主页</a>
        </div>
    </div>
</body>
</html>
)rawliteral";
    server.send(200, "text/html; charset=utf-8", html);
}

void handleWiFiSave() {
    String newSSID = server.arg("ssid");
    String newPassword = server.arg("password");
    
    if(newSSID.length() > 0) {
        // 保存到NVS
        preferences.begin("wifi", false);
        preferences.putString("ssid", newSSID);
        preferences.putString("password", newPassword);
        preferences.end();
        
        Serial.println("WiFi配置已保存到NVS");
        
        // 尝试连接新配置的WiFi
        WiFi.disconnect();
        WiFi.mode(WIFI_STA);
        WiFi.begin(newSSID.c_str(), newPassword.c_str());
        
        // 显示保存成功页面
        String html = R"rawliteral(
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>配置成功 - 番茄灯</title>
    <style>
        body{font-family:Arial;padding:20px;background:#f5f5f5;text-align:center;}
        .container{max-width:400px;margin:0 auto;background:white;padding:30px;border-radius:12px;margin-top:50px;}
        h1{color:#4caf50;margin-bottom:20px;}
        .success-icon{font-size:60px;margin-bottom:20px;}
        p{color:#666;margin:10px 0;}
        .btn{display:inline-block;padding:12px 30px;background:#00b894;color:white;text-decoration:none;border-radius:8px;margin-top:20px;}
        .btn:hover{background:#00a885;}
    </style>
</head>
<body>
    <div class="container">
        <div class="success-icon">✅</div>
        <h1>配置保存成功!</h1>
        <p>WiFi SSID: )rawliteral";
        html += newSSID;
        html += R"rawliteral(</p>
        <p>正在尝试连接，请等待...</p>
        <p>如果连接失败，设备将重启并进入AP模式</p>
        <a href="/" class="btn">刷新查看状态</a>
    </div>
</body>
</html>
)rawliteral";
        server.send(200, "text/html; charset=utf-8", html);
        
        // 延迟后重启尝试连接
        delay(2000);
        ESP.restart();
    } else {
        server.send(400, "text/html", "<html><body><h2>错误：SSID不能为空</h2><a href='/config'>返回</a></body></html>");
    }
}

void handleWiFiReset() {
    // 清除NVS中的WiFi配置
    preferences.begin("wifi", false);
    preferences.clear();
    preferences.end();
    
    Serial.println("WiFi配置已重置");
    
    server.send(200, "text/html; charset=utf-8", 
        "<html><body><style>body{font-family:Arial;padding:20px;background:#f5f5f5;text-align:center;}.container{max-width:400px;margin:0 auto;background:white;padding:30px;border-radius:12px;margin-top:50px;}h1{color:#e74c3c;margin-bottom:20px;}.icon{font-size:60px;margin-bottom:20px;}p{color:#666;margin:10px 0;}</style><div class='container'><div class='icon'>🔄</div><h1>WiFi配置已重置</h1><p>设备将重启并进入AP模式</p></body></html>");
    
    delay(2000);
    ESP.restart();
}

// ==================== SETUP ====================
void setup() {
    Serial.begin(115200);
    Serial.println("\n\n=== Tomato Light ESP32-S3 ===");
    Serial.println("Firmware: " + String(FIRMWARE_VERSION));
    Serial.println("Hardware: " + String(HARDWARE_VERSION));
    
    strip.begin();
    strip.show();
    pinMode(BUTTON_PIN, INPUT_PULLUP);
    
    Serial.println("LED initialized");
    Serial.println("Button initialized");
    
    setState(STATE_IDLE_OFF);
    
    initWiFi();
    
    Serial.println("=== Hardware Ready ===");
    Serial.println("Press button or visit http://" + WiFi.localIP().toString() + " to start");
}

// ==================== LOOP ====================
void loop() {
    handleWiFiTick();
    
    // WiFi或AP模式下都处理Web请求
    if (wifiConnected || apMode) {
        server.handleClient();
    }
    
    updateStateMachine();
    updateLEDs();
    checkButton();
    delay(10);
}