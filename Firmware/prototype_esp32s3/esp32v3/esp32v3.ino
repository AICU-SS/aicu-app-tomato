#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <ArduinoJson.h>

// ==================== 硬件配置 ====================
#define LED_PIN     48  // WS2812B 数据线连接的 GPIO
#define NUM_LEDS    30   // 灯珠数量
Adafruit_NeoPixel strip(NUM_LEDS, LED_PIN, NEO_GRB + NEO_KHZ800);

// ==================== 番茄钟状态机 ====================
// ==================== 状态定义 ====================
enum SystemState {
  STATE_IDLE_OFF,       // 熄灭待机
  STATE_GREEN_FOCUS,    // 绿灯专注
  STATE_GREEN_WARNING,  // 绿灯 -> 黄灯 的跑马灯预告
  STATE_YELLOW_BREAK,   // 黄灯休整
  STATE_YELLOW_WARNING, // 黄灯 -> 结束 的跑马灯预告
  STATE_YELLOW_FLASHING // 黄灯闪烁 (周期结束)
};
SystemState currentState = STATE_IDLE_OFF;
unsigned long stateStartTime = 0;
const unsigned long FOCUS_DURATION = 25 * 60 * 1000; // 25分钟
const unsigned long BREAK_DURATION = 5 * 60 * 1000;  // 5分钟
const unsigned long WARNING_DURATION = 15 * 1000;    // 预告持续时间 15秒
const unsigned long FLASHING_DURATION = 10 * 1000;   // 结束闪烁持续时间 10秒

// ==================== 灯光控制 ====================

unsigned long lastBreathUpdate = 0;
int breathBrightness = 0;
bool breathDirection = true; // true = increasing, false = decreasing

// ==================== 网络配置 ====================
const char* ssid = "Hi_juice";     // 修改为你的Wi-Fi名称
const char* password = "aa555888"; // 修改为你的Wi-Fi密码
WebServer server(80); // 创建Web服务器对象，端口80

// ==================== 函数声明 ====================
void setState(SystemState newState);
void updateLEDs();
void handleRoot();
void handleApiStatus();
void handleApiSet();
unsigned long calculateRemainingTime();
void updateStateMachine();
void runMarqueeEffect(uint32_t color);

// ==================== 核心函数实现 ====================

void setState(SystemState newState) {
  currentState = newState;
  stateStartTime = millis();
  Serial.print("State changed to: ");
  Serial.println(newState);
  // 状态切换时，立即更新一次灯光
  updateLEDs();
}

void updateLEDs() {
  strip.clear();
  uint32_t color = 0;
  uint8_t brightness = 100;
  unsigned long currentTime = millis();

  switch (currentState) {
    case STATE_IDLE_OFF:
      strip.show();
      return; // 直接熄灭并返回

    case STATE_GREEN_FOCUS:
      // 实现绿色呼吸效果
      color = strip.Color(0, 255, 0);
      // 呼吸逻辑（示例，5秒周期）
      if (currentTime - lastBreathUpdate > 20) { // 每20ms更新一次亮度
        lastBreathUpdate = currentTime;
        breathBrightness += breathDirection ? 5 : -5;
        if (breathBrightness >= 255) { breathBrightness = 255; breathDirection = false; }
        if (breathBrightness <= 50)  { breathBrightness = 50;  breathDirection = true; } // 最低亮度50
      }
      brightness = breathBrightness;
      strip.fill(color);
      break;

    case STATE_GREEN_WARNING:
    case STATE_YELLOW_WARNING:
      // 跑马灯效果
      runMarqueeEffect(currentState == STATE_GREEN_WARNING ? 
                       strip.Color(0, 255, 0) : strip.Color(255, 255, 0));
      strip.show();
      return; // 跑马灯有自己的显示逻辑，直接返回

    case STATE_YELLOW_BREAK:
      color = strip.Color(255, 255, 0); // 黄色
      brightness = 200; // 常亮亮度
      strip.fill(color);
      break;

    case STATE_YELLOW_FLASHING:
      // 黄色闪烁，频率1Hz
      color = strip.Color(255, 255, 0);
      brightness = ((currentTime / 500) % 2) ? 255 : 0; // 500ms开，500ms关
      strip.fill(color);
      break;
  }
  strip.setBrightness(brightness);
  strip.show();
}

unsigned long calculateRemainingTime() {
  unsigned long elapsed = millis() - stateStartTime;
  unsigned long totalDuration = 0;
  switch (currentState) {
    case STATE_GREEN_FOCUS:
      totalDuration = FOCUS_DURATION;
      break;
    case STATE_YELLOW_BREAK:
      totalDuration = BREAK_DURATION;
      break;
    case STATE_GREEN_WARNING:
    case STATE_YELLOW_WARNING:
      totalDuration = WARNING_DURATION;
      break;
    case STATE_YELLOW_FLASHING:
      totalDuration = FLASHING_DURATION;
      break;
    default:
      totalDuration = 0;
      break;
  }
  if (elapsed > totalDuration) return 0;
  return totalDuration - elapsed;
}

// 更新状态机逻辑
void updateStateMachine() {
  unsigned long currentTime = millis();
  unsigned long stateElapsed = currentTime - stateStartTime;

  switch (currentState) {
    case STATE_GREEN_FOCUS:
      // 1. 检查是否需要进入“预告”状态
      if (stateElapsed > (FOCUS_DURATION - WARNING_DURATION)) {
        setState(STATE_GREEN_WARNING);
      }
      // 2. 检查25分钟专注时间是否完全结束
      else if (stateElapsed > FOCUS_DURATION) {
        setState(STATE_YELLOW_BREAK);
      }
      // 3. 更新绿灯呼吸效果 (在updateLEDs函数中实现)
      break;

    case STATE_GREEN_WARNING:
      // 持续15秒跑马灯，时间到则切换
      if (stateElapsed > WARNING_DURATION) {
        setState(STATE_YELLOW_BREAK);
      }
      break;

    case STATE_YELLOW_BREAK:
      // 1. 检查是否需要进入“预告”状态
      if (stateElapsed > (BREAK_DURATION - WARNING_DURATION)) {
        setState(STATE_YELLOW_WARNING);
      }
      // 2. 检查5分钟休整时间是否完全结束 (总30分钟到)
      else if (stateElapsed > BREAK_DURATION) {
        setState(STATE_YELLOW_FLASHING);
      }
      break;

    case STATE_YELLOW_WARNING:
      // 持续15秒跑马灯，时间到则切换
      if (stateElapsed > WARNING_DURATION) {
        setState(STATE_YELLOW_FLASHING);
      }
      break;

    case STATE_YELLOW_FLASHING:
      // 闪烁10秒后熄灭
      if (stateElapsed > FLASHING_DURATION) {
        setState(STATE_IDLE_OFF);
      }
      break;

    case STATE_IDLE_OFF:
    default:
      // 等待用户按钮按下
      break;
  }
}

// 跑马灯效果函数
void runMarqueeEffect(uint32_t color) {
  unsigned long effectStart = stateStartTime;
  unsigned long now = millis();
  unsigned long elapsedInEffect = now - effectStart;
  int cycleDuration = 2000; // 一次完整的跑马灯周期（所有灯跑一遍）用时2秒
  int cyclesToRun = 3; // 跑3次
  int totalEffectTime = cycleDuration * cyclesToRun; // 总效果时间6秒

  if (elapsedInEffect >= totalEffectTime) {
    // 效果已结束，显示全亮
    strip.fill(color);
    strip.setBrightness(200);
    return;
  }

  // 计算当前在哪个周期内
  int currentCycle = elapsedInEffect / cycleDuration;
  int posInCycle = elapsedInEffect % cycleDuration;
  int ledPos = map(posInCycle, 0, cycleDuration, 0, NUM_LEDS * 2);

  strip.clear();
  for (int i = 0; i < NUM_LEDS; i++) {
    // 创建一个移动的光点
    int distance = abs(i - ledPos % NUM_LEDS);
    if (distance < 3) { // 光点宽度
      int b = 255 - distance * 85;
      strip.setPixelColor(i, color);
      strip.setBrightness(b);
    }
  }
}

// ==================== Web 服务器路由处理 ====================

void handleRoot() {
  // 直接返回一个简单的控制页面
  String html = R"rawliteral(
  <!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>🍅 番茄灯控制面板</title>
    <style>
        * {
            box-sizing: border-box;
            font-family: 'Segoe UI', 'Microsoft YaHei', sans-serif;
        }
        body {
            background: linear-gradient(135deg, #f5f7fa 0%, #e4efe9 100%);
            margin: 0;
            padding: 20px;
            min-height: 100vh;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
        }
        .container {
            background-color: white;
            border-radius: 20px;
            padding: 30px 40px;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.08);
            width: 100%;
            max-width: 500px;
            text-align: center;
        }
        h1 {
            color: #2d3436;
            margin-bottom: 5px;
            font-size: 2.2em;
        }
        .subtitle {
            color: #636e72;
            margin-bottom: 30px;
            font-size: 1em;
        }
        .status-box {
            background: #f8f9fa;
            border-radius: 15px;
            padding: 25px;
            margin: 25px 0;
            border-left: 5px solid #00b894;
        }
        .state-name {
            font-size: 1.8em;
            font-weight: bold;
            color: #2d3436;
            margin-bottom: 10px;
        }
        .timer {
            font-size: 4em;
            font-weight: bold;
            font-family: 'Courier New', monospace;
            color: #00b894;
            margin: 20px 0;
            letter-spacing: 3px;
        }
        .phase-info {
            color: #636e72;
            font-size: 1.1em;
            margin-top: 10px;
        }
        .buttons {
            display: flex;
            flex-direction: column;
            gap: 15px;
            margin: 30px 0;
        }
        button {
            border: none;
            border-radius: 12px;
            padding: 18px 25px;
            font-size: 1.2em;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.3s ease;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 12px;
        }
        .start-btn {
            background-color: #00b894;
            color: white;
        }
        .start-btn:hover {
            background-color: #00a085;
            transform: translateY(-2px);
            box-shadow: 0 5px 15px rgba(0, 184, 148, 0.3);
        }
        .disturb-btn {
            background-color: #e17055;
            color: white;
        }
        .disturb-btn:hover {
            background-color: #d65b40;
            transform: translateY(-2px);
            box-shadow: 0 5px 15px rgba(225, 112, 85, 0.3);
        }
        .disturb-btn:disabled {
            background-color: #b2bec3;
            cursor: not-allowed;
            transform: none;
            box-shadow: none;
        }
        .icon {
            font-size: 1.4em;
        }
        .disturb-count {
            margin-top: 20px;
            padding: 15px;
            background-color: #ffeaa7;
            border-radius: 10px;
            color: #d63031;
            font-weight: bold;
        }
        .note {
            color: #636e72;
            font-size: 0.9em;
            margin-top: 30px;
            line-height: 1.5;
            border-top: 1px solid #eee;
            padding-top: 20px;
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>🍅 番茄专注灯</h1>
        <div class="subtitle">深度工作 · 不可打断计时</div>
        
        <div class="status-box">
            <div class="state-name" id="stateText">待机中</div>
            <div class="timer" id="timerText">25:00</div>
            <div class="phase-info" id="phaseText">点击下方按钮开始一个完整的番茄周期</div>
        </div>
        
        <div class="buttons">
            <button class="start-btn" onclick="startFocus()">
                <span class="icon">▶</span>
                <span>开始专注 (25+5分钟)</span>
            </button>
            
            <button class="disturb-btn" id="disturbBtn" onclick="simulateDisturb()" disabled>
                <span class="icon">⚠</span>
                <span>模拟打扰 (测试用)</span>
            </button>
        </div>
        
        <div class="disturb-count" id="disturbCount">
            当前干扰次数: <span id="count">0</span> 次
        </div>
        
        <div class="note">
            <p><strong>工作模式说明：</strong></p>
            <p>1. 点击"开始专注"后，将进入<strong>25分钟专注 + 5分钟休整</strong>的完整周期。</p>
            <p>2. 此倒计时<strong>绝对不可打断、不可暂停、不可重置</strong>，直到30分钟完整结束。</p>
            <p>3. "模拟打扰"按钮仅用于测试灯光反馈，<strong>不会中断倒计时</strong>。</p>
            <p>4. 一个周期结束后，需要手动点击"开始专注"启动下一个周期。</p>
        </div>
    </div>

    <script>
        // 状态定义
        const STATE_IDLE = 0;      // 待机
        const STATE_FOCUS = 1;     // 专注 (25分钟)
        const STATE_BREAK = 2;     // 休整 (5分钟)
        
        let currentState = STATE_IDLE;
        let endTime = 0;           // 当前状态结束的时间戳
        let disturbCount = 0;      // 干扰次数
        let timerInterval = null;  // 计时器引用
        
        // 状态名称映射
        const stateNames = {
            [STATE_IDLE]: "待机中",
            [STATE_FOCUS]: "专注中 🟢",
            [STATE_BREAK]: "休整中 🟡"
        };
        
        // 状态描述
        const stateDescriptions = {
            [STATE_IDLE]: "点击下方按钮开始一个完整的番茄周期",
            [STATE_FOCUS]: "深度工作状态，请勿打扰",
            [STATE_BREAK]: "休息与整理时间"
        };
        
        // 更新时间显示
        function updateDisplay() {
            const now = Date.now();
            let remainingMs = 0;
            
            if (currentState !== STATE_IDLE && endTime > now) {
                remainingMs = endTime - now;
            }
            
            // 更新倒计时显示
            const minutes = Math.floor(remainingMs / 60000);
            const seconds = Math.floor((remainingMs % 60000) / 1000);
            document.getElementById('timerText').textContent = 
                `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
            
            // 更新状态文字
            document.getElementById('stateText').textContent = stateNames[currentState];
            
            // 更新阶段信息
            let phaseText = stateDescriptions[currentState];
            if (currentState === STATE_FOCUS && remainingMs < 5 * 60 * 1000) {
                phaseText += " (最后5分钟)";
            } else if (currentState === STATE_BREAK && remainingMs < 60 * 1000) {
                phaseText += " (最后1分钟)";
            }
            document.getElementById('phaseText').textContent = phaseText;
            
            // 更新按钮状态
            const disturbBtn = document.getElementById('disturbBtn');
            if (currentState === STATE_IDLE) {
                disturbBtn.disabled = true;
            } else {
                disturbBtn.disabled = false;
            }
            
            // 检查状态是否结束
            if (currentState !== STATE_IDLE && remainingMs <= 0) {
                if (currentState === STATE_FOCUS) {
                    // 专注结束，切换到休整
                    switchToBreak();
                } else if (currentState === STATE_BREAK) {
                    // 休整结束，回到待机
                    switchToIdle();
                }
            }
        }
        
        // 切换到专注状态
        function startFocus() {
            if (currentState !== STATE_IDLE) return;
            
            currentState = STATE_FOCUS;
            endTime = Date.now() + 25 * 60 * 1000; // 25分钟
            disturbCount = 0;
            updateDisturbCount();
            
            // 发送请求到ESP32
            fetch('/api/set?state=FOCUS', { method: 'POST' })
                .catch(err => console.log("API请求失败:", err));
            
            // 启用模拟打扰按钮
            document.getElementById('disturbBtn').disabled = false;
            
            // 启动计时器
            if (timerInterval) clearInterval(timerInterval);
            timerInterval = setInterval(updateDisplay, 1000);
            
            updateDisplay();
            console.log("🍅 开始25分钟专注周期");
        }
        
        // 切换到休整状态
        function switchToBreak() {
            currentState = STATE_BREAK;
            endTime = Date.now() + 5 * 60 * 1000; // 5分钟
            
            // 发送请求到ESP32
            fetch('/api/set?state=BREAK', { method: 'POST' })
                .catch(err => console.log("API请求失败:", err));
            
            // 禁用模拟打扰按钮
            document.getElementById('disturbBtn').disabled = true;
            
            updateDisplay();
            console.log("🔄 切换到5分钟休整");
        }
        
        // 切换回待机状态
        function switchToIdle() {
            currentState = STATE_IDLE;
            endTime = 0;
            
            // 发送请求到ESP32
            fetch('/api/set?state=IDLE', { method: 'POST' })
                .catch(err => console.log("API请求失败:", err));
            
            // 清除计时器
            if (timerInterval) {
                clearInterval(timerInterval);
                timerInterval = null;
            }
            
            updateDisplay();
            console.log("⏹️ 番茄周期结束，返回待机");
        }
        
        // 模拟打扰
        function simulateDisturb() {
            if (currentState === STATE_IDLE) return;
            
            disturbCount++;
            updateDisturbCount();
            
            // 发送打扰请求到ESP32
            fetch('/api/set?state=ALERT', { method: 'POST' })
                .then(() => {
                    console.log(`⚠️ 模拟打扰 ${disturbCount} 次`);
                    // 3秒后自动恢复当前状态
                    setTimeout(() => {
                        if (currentState === STATE_FOCUS) {
                            fetch('/api/set?state=FOCUS', { method: 'POST' });
                        } else if (currentState === STATE_BREAK) {
                            fetch('/api/set?state=BREAK', { method: 'POST' });
                        }
                    }, 3000);
                })
                .catch(err => console.log("API请求失败:", err));
        }
        
        // 更新干扰次数显示
        function updateDisturbCount() {
            document.getElementById('count').textContent = disturbCount;
        }
        
        // 初始化
        function init() {
            // 初始获取状态
            fetch('/api/status')
                .then(response => response.json())
                .then(data => {
                    // 这里可以根据ESP32返回的实际状态初始化界面
                    console.log("当前设备状态:", data);
                })
                .catch(err => console.log("获取状态失败:", err));
            
            updateDisplay();
        }
        
        // 页面加载完成后初始化
        window.onload = init;
    </script>
</body>
</html>
  )rawliteral";
  server.send(200, "text/html; charset=utf-8", html);
}

void handleApiStatus() {
  // 返回当前状态的 JSON
  DynamicJsonDocument doc(256);
  doc["state"] = (int)currentState;
  doc["remaining"] = calculateRemainingTime();
  String response;
  serializeJson(doc, response);
  server.send(200, "application/json", response);
}

void handleApiSet() {
  // 处理状态设置请求，例如 /api/set?state=FOCUS 或 /api/set?state=0
  if (server.hasArg("state")) {
    String stateStr = server.arg("state");
    SystemState newState;
    
    // 处理字符串状态值
    if (stateStr == "FOCUS") {
      newState = STATE_GREEN_FOCUS;
    } else if (stateStr == "BREAK") {
      newState = STATE_YELLOW_BREAK;
    } else if (stateStr == "IDLE") {
      newState = STATE_IDLE_OFF;
    } else if (stateStr == "ALERT") {
      // 暂时使用STATE_YELLOW_FLASHING作为提醒状态
      newState = STATE_YELLOW_FLASHING;
    } else {
      // 处理数字状态值
      int s = stateStr.toInt();
      if (s >= 0 && s <= 5) {
        newState = (SystemState)s;
      } else {
        server.send(400, "text/plain", "Invalid state");
        return;
      }
    }
    
    setState(newState);
    server.send(200, "text/plain", "OK");
  } else {
    server.send(400, "text/plain", "Missing 'state' parameter");
  }
}

// ==================== Arduino 标准入口函数 ====================

void setup() {
  Serial.begin(115200);
  strip.begin();
  strip.show(); // 初始化灯带为全灭

  // 连接 Wi-Fi
  WiFi.begin(ssid, password);
  Serial.print("Connecting to WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nConnected! IP: " + WiFi.localIP().toString());

  // 设置 Web 服务器路由
  server.on("/", handleRoot);
  server.on("/api/status", handleApiStatus);
  server.on("/api/set", handleApiSet);
  server.begin();
  Serial.println("HTTP server started");
}

void loop() {
  server.handleClient(); // 如果你保留了Web服务器
  updateStateMachine();  // 更新状态逻辑
  updateLEDs();          // 更新灯光
  // ... 其他代码，如检查物理按钮
  delay(10);
}