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
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>番茄钟 - 同步ESP状态</title>
    <style>
        body{text-align:center;font-family:Arial;padding:30px;background:#f0f0f0;}
        .container{max-width:400px;margin:0 auto;background:white;padding:30px;border-radius:16px;}
        .timer{font-size:48px;margin:20px 0;font-weight:bold;color:#222;}
        .state{font-size:20px;margin:10px 0;}
        button{padding:16px 30px;font-size:18px;border:none;border-radius:10px;background:#00b894;color:white;width:100%;}
        button:disabled{background:#ccc;}
        .tip{color:#666;margin-top:20px;}
    </style>
</head>
<body>
    <div class="container">
        <h1>🍅 番茄专注灯</h1>
        <div class="state" id="stateText">加载中...</div>
        <div class="timer" id="timerText">--:--</div>
        <button id="startBtn" onclick="startTimer()">开始专注</button>
        <div class="tip">Web仅同步ESP真实状态，运行中不可操作</div>
    </div>

    <script>
        let isRunning = false;
        let remain = 0;
        let state = 0;
        let timer = null;

        // 页面打开第一件事：同步ESP真实状态
        async function syncStatus() {
            try {
                let res = await fetch("/api/status");
                let data = await res.json();
                state = data.state;
                remain = data.remaining;
                isRunning = data.running;

                document.getElementById("startBtn").disabled = isRunning;
                updateUI();
                
                if(isRunning){
                    startSyncTimer();
                }
            } catch(e){
                document.getElementById("stateText").innerText = "连接失败";
            }
        }

        function updateUI() {
            let stateText = "待机";
            if (state == 1 || state == 2) stateText = "专注中 🟢";
            else if (state == 3 || state == 4) stateText = "休整中 🟡";
            else if (state == 5) stateText = "即将结束";

            document.getElementById("stateText").innerText = stateText;

            let m = Math.floor(remain / 60000);
            let s = Math.floor((remain % 60000) / 1000);
            document.getElementById("timerText").innerText = 
                `${m.toString().padStart(2,'0')}:${s.toString().padStart(2,'0')}`;
        }

        function startSyncTimer() {
            if(timer) clearInterval(timer);
            timer = setInterval(()=>{
                if(remain > 0){
                    remain -= 1000;
                    updateUI();
                } else {
                    clearInterval(timer);
                    syncStatus();
                }
            },1000);
        }

        async function startTimer() {
            await fetch("/api/set?state=FOCUS");
            syncStatus();
        }

        window.onload = syncStatus;
    </script>
</body>
</html>
  )rawliteral";
  server.send(200, "text/html; charset=utf-8", html);
}

// ==================== API：返回状态 + 运行标记 ====================
void handleApiStatus() {
  DynamicJsonDocument doc(256);
  doc["state"] = (int)currentState;
  doc["remaining"] = calculateRemainingTime();
  doc["running"] = isTimerRunning;  // 【关键】告诉Web是否在运行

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