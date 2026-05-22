#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <ArduinoJson.h>
#include "tomato_hardware.h"

// ==================== 硬件配置 ====================
#define LED_PIN     4
#define NUM_LEDS    30

// ==================== 按键配置 ====================
#define BUTTON_PIN  0
#define DEBOUNCE_DELAY 50
#define SOFT_RESET_TIME 5000

Adafruit_NeoPixel strip(NUM_LEDS, LED_PIN, NEO_GRB + NEO_KHZ800);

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

// ==================== 灯光 ====================
unsigned long lastBreathUpdate = 0;
int breathBrightness = 0;
bool breathDirection = true;
int breathStep = 5;                // 呼吸步长，控制呼吸频率
unsigned long lastFrequencyUpdate = 0; // 上次更新呼吸频率的时间
const int ACTIVE_LEDS = 25;        // 实际点亮的灯珠数量（熄灭5颗）

// ==================== 展示流程 ====================
bool isInDemoMode = false;         // 是否在展示模式
int demoStep = 0;                  // 展示步骤
unsigned long demoStartTime = 0;   // 展示开始时间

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

  // 运行中标记：待机和展示模式是停止，其他是运行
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
      strip.setBrightness(255);
      strip.show();
      if (elapsed > 1000) {
        demoStep = 1;
        demoStartTime = currentTime;
        Serial.println("展示步骤1: 开始分段熄灭");
      }
      break;

    case 1:
      strip.fill(strip.Color(0, 255, 0));
      strip.setBrightness(255);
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
      strip.setBrightness(200);
      strip.show();
      if (elapsed > 3000) {
        demoStep = 3;
        demoStartTime = currentTime;
        Serial.println("展示步骤3: 切换黄灯");
      }
      break;

    case 3:
      strip.fill(strip.Color(255, 255, 0));
      strip.setBrightness(200);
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

// ==================== 更新呼吸频率（每5分钟变慢） ====================
void updateBreathFrequency() {
  unsigned long currentTime = millis();
  unsigned long elapsed = currentTime - stateStartTime;
  
  // 每5分钟更新一次呼吸频率
  if (currentTime - lastFrequencyUpdate > 5 * 60 * 1000) {
    lastFrequencyUpdate = currentTime;
    
    // 计算已经过去的5分钟间隔数
    int intervals = elapsed / (5 * 60 * 1000);
    
    // 呼吸步长逐渐减小，频率变慢（最小步长为1）
    breathStep = max(1, 5 - intervals);
    Serial.printf("呼吸频率更新: 步长 = %d\n", breathStep);
  }
}

// ==================== 灯光 ====================
void updateLEDs() {
  // 展示模式有独立的灯光处理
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
      // 更新呼吸频率
      updateBreathFrequency();
      
      color = strip.Color(0, 255, 0);
      if (currentTime - lastBreathUpdate > 20) {
        lastBreathUpdate = currentTime;
        breathBrightness += breathDirection ? breathStep : -breathStep;
        if (breathBrightness >= 255) { breathBrightness = 255; breathDirection = false; }
        if (breathBrightness <= 50)  { breathBrightness = 50;  breathDirection = true; }
      }
      brightness = breathBrightness;
      
      // 动态计算点亮的灯珠数量：前5分钟30颗全开，每5分钟关闭5颗
      unsigned long elapsed = currentTime - stateStartTime;
      int fiveMinuteIntervals = elapsed / (5 * 60 * 1000); // 计算经过了多少个5分钟间隔
      int ledsToLight = NUM_LEDS - (fiveMinuteIntervals * 5);
      if (ledsToLight < 0) ledsToLight = 0;
      if (ledsToLight > NUM_LEDS) ledsToLight = NUM_LEDS;
      
      // 点亮计算得出的灯珠数量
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
      // 展示模式由updateDemoMode()独立处理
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
  static unsigned long buttonPressStart = 0;
  static bool buttonPressed = false;
  static bool isLongPressHandled = false;
  
  currentButtonState = digitalRead(BUTTON_PIN);
  unsigned long currentTime = millis();

  if (currentButtonState != lastButtonState) {
    lastDebounceTime = currentTime;
  }

  if ((currentTime - lastDebounceTime) > DEBOUNCE_DELAY) {
    if (currentButtonState == LOW) {
      if (!buttonPressed) {
        buttonPressed = true;
        buttonPressStart = currentTime;
        isLongPressHandled = false;
      } else if (!isLongPressHandled) {
        unsigned long pressDuration = currentTime - buttonPressStart;
        // 长按5秒：软复位
        if (pressDuration >= SOFT_RESET_TIME) {
          isLongPressHandled = true;
          Serial.println("物理按键：长按5秒，软复位");
          ESP.restart();
        }
      }
    } else if (buttonPressed) {
      if (!isLongPressHandled && (currentTime - buttonPressStart) < SOFT_RESET_TIME) {
        // 短按：启动展示流程（只在待机时有效）
        if (currentState == STATE_IDLE_OFF) {
          Serial.println("物理按键：启动展示流程");
          isInDemoMode = true;
          demoStep = 0;
          demoStartTime = currentTime;
          setState(STATE_DEMO_MODE);
        }
      }
      buttonPressed = false;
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

        /* 协议弹窗样式 */
        .modal-overlay {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.7);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 1000;
        }

        .modal-content {
            background: white;
            border-radius: 16px;
            max-width: 600px;
            width: 90%;
            max-height: 80vh;
            overflow: hidden;
            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
        }

        .modal-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 20px 25px;
            background: linear-gradient(135deg, #00b894, #00cec9);
            color: white;
        }

        .modal-header h3 {
            margin: 0;
            font-size: 1.4em;
        }

        .modal-close {
            background: none;
            border: none;
            color: white;
            font-size: 1.8em;
            cursor: pointer;
            padding: 0 10px;
        }

        .modal-body {
            padding: 25px;
            color: #333;
            max-height: 60vh;
            overflow-y: auto;
        }

        .modal-body p {
            margin: 8px 0;
            line-height: 1.6;
        }

        .modal-body a {
            color: #00b894;
            text-decoration: none;
        }

        .modal-body a:hover {
            text-decoration: underline;
        }

        /* 底部版权链接 */
        .footer {
            position: fixed;
            bottom: 20px;
            right: 20px;
            font-size: 0.9em;
        }

        .footer a {
            color: rgba(0, 0, 0, 0.4);
            text-decoration: none;
            padding: 8px 15px;
            background: rgba(255, 255, 255, 0.8);
            border-radius: 20px;
        }

        .footer a:hover {
            color: #00b894;
            background: rgba(255, 255, 255, 1);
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

    <!-- Apache License 2.0 协议弹窗 -->
    <div id="licenseModal" class="modal-overlay" style="display: none;">
        <div class="modal-content">
            <div class="modal-header">
                <h3>📜 Apache License 2.0</h3>
                <button class="modal-close" onclick="closeLicenseModal()">&times;</button>
            </div>
            <div class="modal-body">
                <p>Copyright (c) 2026 悦和美物（YinHarmonoy，chider）</p>
                <p>Licensed under the Apache License, Version 2.0 (the "License");</p>
                <p>you may not use this file except in compliance with the License.</p>
                <p>You may obtain a copy of the License at</p>
                <p><a href="http://www.apache.org/licenses/LICENSE-2.0" target="_blank">http://www.apache.org/licenses/LICENSE-2.0</a></p>
                <p>Unless required by applicable law or agreed to in writing, software</p>
                <p>distributed under the License is distributed on an "AS IS" BASIS,</p>
                <p>WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.</p>
                <p>See the License for the specific language governing permissions and</p>
                <p>limitations under the License.</p>
            </div>
        </div>
    </div>

    <!-- 底部版权链接 -->
    <div class="footer">
        <a href="#" onclick="openLicenseModal()">📜 Apache License 2.0</a>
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
        
        // 呼吸效果同步变量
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
                // 使用同步的呼吸速度参数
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
            
            // 同步呼吸效果参数
            if (data.breathSpeed !== undefined) {
                // 将硬件步长转换为Web呼吸速度
                breathSpeed = 0.001 + (6 - data.breathSpeed) * 0.0005;
            }
            if (data.breathBrightness !== undefined) {
                breathBrightness = data.breathBrightness;
            }
            if (data.breathDirection !== undefined) {
                breathDirection = data.breathDirection;
            }
            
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

        // 协议弹窗功能
        function openLicenseModal() {
            document.getElementById('licenseModal').style.display = 'flex';
        }

        function closeLicenseModal() {
            document.getElementById('licenseModal').style.display = 'none';
        }

        // ESC键关闭弹窗
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeLicenseModal();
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
  
  // 呼吸效果同步字段
  doc["breathSpeed"] = breathStep;  // 呼吸步长，控制呼吸频率
  doc["breathBrightness"] = breathBrightness;  // 当前呼吸亮度
  doc["breathDirection"] = breathDirection;    // 呼吸方向
  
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
  
  // 初始化额外硬件
  tomato_hardware_init();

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
  
  // 更新额外硬件状态
  tomato_update_leds_from_state((int)currentState);
  tomato_hardware_update();
  
  delay(10);
}