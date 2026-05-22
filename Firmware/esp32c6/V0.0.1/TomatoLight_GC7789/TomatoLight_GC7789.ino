#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <Adafruit_ST7789.h>
#include <Adafruit_GFX.h>
#include <WiFiUdp.h>
#include <NTPClient.h>

// ==============================================
// 硬件引脚定义
// ==============================================
#define BUTTON_PIN 0
#define LED_PIN 48
#define BUZZER_PIN 19
#define NUM_LEDS 30

// TFT 引脚定义
#define TFT_CS 35
#define TFT_DC 20
#define TFT_RST 21
#define TFT_SCK 37
#define TFT_MOSI 36
#define TFT_BL_PIN 47

// ==============================================
// PWM 配置
// ==============================================
#define BUZZER_RESOLUTION 8
#define BUZZER_FREQ 5000
#define BACKLIGHT_FREQ 3000UL   // 背光 PWM 频率 3000Hz
#define BACKLIGHT_RESOLUTION 8  // 8位分辨率
#define BACKLIGHT_DEFAULT 200   // 默认背光亮度

// ==============================================
// 超时配置
// ==============================================
#define INIT_TIMEOUT 3000       // 外设初始化超时（毫秒）
#define WIFI_TIMEOUT 10000      // WiFi 连接超时（毫秒）

// ==============================================
// 外设状态标志
// ==============================================
bool tftAvailable = false;
bool wifiAvailable = false;
bool buzzerAvailable = false;

Adafruit_ST7789 tft = Adafruit_ST7789(TFT_CS, TFT_DC, TFT_RST);

// ==============================================
// 背光 PWM 函数
// ==============================================
void setBacklight(uint8_t brightness) {
    if (tftAvailable) {
        ledcWrite(TFT_BL_PIN, brightness);
    }
}

bool initBacklight() {
    if (tftAvailable) {
        ledcAttach(TFT_BL_PIN, BACKLIGHT_FREQ, BACKLIGHT_RESOLUTION);
        setBacklight(BACKLIGHT_DEFAULT);
        Serial.printf("背光初始化完成: PWM频率=%luHz\n", BACKLIGHT_FREQ);
        return true;
    }
    return false;
}

const char* ssid = "Hi_juice";
const char* password = "aa555888";

WiFiUDP ntpUdp;
NTPClient timeClient(ntpUdp, "pool.ntp.org", 8 * 3600, 60000);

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

uint8_t breathBrightness = 0;
bool breathDirection = true;
const int BREATH_STEP = 3;
const unsigned long BREATH_INTERVAL = 30;
unsigned long lastBreathUpdate = 0;
bool buttonPressed = false;
unsigned long lastButtonTime = 0;
const unsigned long DEBOUNCE_DELAY = 200;

#define RGB565_BLACK 0x0000
#define RGB565_WHITE 0xFFFF
#define RGB565_GREEN 0x07E0
#define RGB565_YELLOW 0xFFE0
#define RGB565_ORANGE 0xFC40
#define RGB565_DARKGREY 0x39E7

uint16_t rgb565(uint8_t r, uint8_t g, uint8_t b) {
    return ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3);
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

String getCurrentTimeString() {
    timeClient.update();
    unsigned long epochTime = timeClient.getEpochTime();
    struct tm *tmInfo = localtime((time_t *)&epochTime);

    char timeStr[6];
    strftime(timeStr, 6, "%H:%M", tmInfo);
    return String(timeStr);
}

String getCurrentDateString() {
    timeClient.update();
    unsigned long epochTime = timeClient.getEpochTime();
    struct tm *tmInfo = localtime((time_t *)&epochTime);

    char dateStr[11];
    strftime(dateStr, 11, "%Y-%m-%d", tmInfo);
    return String(dateStr);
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
    if (timerLocked) return;
    currentState = FOCUS;
    startTime = millis();
    timerLocked = true;
    playCoinSound();
    coinLightEffect();
}

void resetTimer() {
    currentState = IDLE;
    timerLocked = false;
    breathBrightness = 0;
    pixels.clear();
    pixels.show();
    buzzerOff();
    updateDisplay();
}

void buzzerTone(uint16_t freq, uint16_t duration) {
    ledcWriteTone(BUZZER_PIN, freq);
    delay(duration);
    ledcWriteTone(BUZZER_PIN, 0);
}

void buzzerOff() {
    ledcWriteTone(BUZZER_PIN, 0);
}

void playBeep() {
    buzzerTone(800, 100);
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
    // 无 TFT 模式：只通过串口输出状态
    if (!tftAvailable) {
        static TimerState lastState = IDLE;
        if (currentState != lastState) {
            lastState = currentState;
            Serial.printf("[状态] %s\n", 
                currentState == IDLE ? "待机" :
                currentState == FOCUS ? "专注中" :
                currentState == BREAK ? "休息中" : "完成");
        }
        return;
    }
    
    // TFT 模式：完整显示
    unsigned long currentTime = millis();
    int breathPhase = (currentTime / BREATH_INTERVAL) % 100;
    int breathValue = breathPhase < 50 ? breathPhase * 5 : (100 - breathPhase) * 5;

    if (currentState == IDLE) {
        uint8_t brightness = 200 + (breathValue * 55 / 255);
        uint16_t bgColor = rgb565(brightness, brightness, brightness);
        uint16_t textColor = RGB565_BLACK;

        tft.fillScreen(bgColor);
        tft.setTextColor(textColor);

        String currentTimeStr = getCurrentTimeString();
        String currentDate = getCurrentDateString();

        tft.setTextSize(1);
        tft.setCursor(20, 20);
        tft.print("Tomato Timer");

        tft.setTextSize(7);
        tft.setCursor(5, 60);
        tft.print(currentTimeStr);

        tft.setTextSize(2);
        tft.setCursor(65, 140);
        tft.print(currentDate);

        tft.setTextSize(3);
        tft.setCursor(45, 180);
        tft.print("25:00");

        tft.setTextSize(1);
        tft.setCursor(80, 220);
        tft.print("Press to Start");

    } else {
        uint16_t bgColor, textColor;

        switch(currentState) {
            case FOCUS:
                bgColor = RGB565_GREEN;
                textColor = RGB565_WHITE;
                break;
            case BREAK:
                bgColor = RGB565_YELLOW;
                textColor = RGB565_BLACK;
                break;
            case COMPLETED:
                bgColor = RGB565_ORANGE;
                textColor = RGB565_WHITE;
                break;
            default:
                bgColor = RGB565_BLACK;
                textColor = RGB565_WHITE;
                break;
        }

        tft.fillScreen(bgColor);
        tft.setTextColor(textColor);

        String timeStr = getTimeString();

        tft.setTextSize(2);
        String statusText = (currentState == FOCUS) ? "Focusing" : (currentState == BREAK) ? "Resting" : "Done";
        tft.setCursor(70, 25);
        tft.print(statusText);

        tft.setTextSize(1);
        int percent = 100 - (getTimeRemaining() * 100 / (currentState == FOCUS ? FOCUS_DURATION : BREAK_DURATION));
        tft.setCursor(105, 55);
        tft.print(percent);
        tft.print("%");

        tft.setTextSize(7);
        tft.setCursor(15, 95);
        tft.print(timeStr);

        int progressHeight = 12;
        int progressWidth = 200;
        int progressX = (240 - progressWidth) / 2;
        int progressY = 195;

        tft.drawRect(progressX, progressY, progressWidth, progressHeight, textColor);
        int progress = (getTimeRemaining() * progressWidth) / (currentState == FOCUS ? FOCUS_DURATION : BREAK_DURATION);
        tft.fillRect(progressX, progressY, progressWidth - progress, progressHeight, textColor);

        if (currentState == COMPLETED) {
            tft.setTextSize(3);
            tft.setCursor(80, 218);
            tft.print("Done!");
        }
    }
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
    unsigned long currentTime = millis();

    switch (currentState) {
        case FOCUS: {
            uint32_t color = pixels.Color(0, 255, 0);
            pixels.fill(color);
            
            if (currentTime - lastBreathUpdate > BREATH_INTERVAL) {
                lastBreathUpdate = currentTime;
                breathBrightness += breathDirection ? BREATH_STEP : -BREATH_STEP;
                if (breathBrightness >= 255) { breathBrightness = 255; breathDirection = false; }
                if (breathBrightness <= 50)  { breathBrightness = 50;  breathDirection = true; }
            }
            pixels.setBrightness(breathBrightness);
            pixels.show();
            break;
        }
        case BREAK:
            pixels.fill(pixels.Color(255, 255, 0));
            pixels.setBrightness(200);
            pixels.show();
            break;
        case IDLE:
            pixels.clear();
            pixels.show();
            break;
        default:
            pixels.clear();
            pixels.show();
            break;
    }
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
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
            -webkit-tap-highlight-color: transparent;
            -webkit-user-select: none;
            user-select: none;
        }
        
        :root {
            --focus-color: #00b894;     /* 专注绿色 */
            --break-color: #fdcb6e;     /* 休整黄色 */
            --alert-color: #e17055;     /* 干扰橙色 */
            --idle-color: #0a0e14;      /* 待机深色 */
            --text-color: #ffffff;      /* 文字白色 */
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
        
        /* 初始界面容器 */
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
        
        /* 按钮样式 */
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

        /* 协议相关样式 */
        .license-link {
            color: #3498db;
            cursor: pointer;
            text-decoration: underline;
            font-size: 1em;
            margin-top: 10px;
            display: inline-block;
        }

        .license-modal {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.9);
            z-index: 9999;
            display: none;
            align-items: center;
            justify-content: center;
            padding: 20px;
        }

        .license-content {
            background: #1a1a1a;
            border-radius: 15px;
            padding: 30px;
            max-width: 800px;
            max-height: 80vh;
            overflow-y: auto;
            color: #e0e0e0;
            line-height: 1.6;
            font-size: 0.9em;
        }

        .license-close {
            position: absolute;
            top: 20px;
            right: 20px;
            background: var(--alert-color);
            color: white;
            border: none;
            border-radius: 50%;
            width: 40px;
            height: 40px;
            font-size: 1.2em;
            cursor: pointer;
        }
        
        /* 专注模式容器 */
        #focusContainer {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            z-index: 50;
            display: none;
        }
        
        /* 高分辨率画布 */
        #focusCanvas {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            z-index: 1;
        }
        
        /* 倒计时显示 */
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
        
        /* 干扰警告 */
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
        
        /* 休整模式容器 */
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
        
        /* 响应式调整 */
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
            .license-content {
                max-width: 100%;
                padding: 20px;
            }
        }
    </style>
</head>
<body>
    <!-- 初始界面 -->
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
            <div class="license-link" id="licenseLink">查看开源许可证</div>
        </div>
    </div>
    
    <!-- 专注模式容器 -->
    <div id="focusContainer">
        <canvas id="focusCanvas"></canvas>
        <div class="timer-overlay">
            <div class="timer-display" id="focusTimer">25:00</div>
            <div class="status-text" id="focusStatus">专注中</div>
        </div>
        <div class="disturb-count" id="disturbCount">干扰: 0次</div>
        <div class="alert-overlay" id="alertOverlay"></div>
    </div>
    
    <!-- 休整模式容器 -->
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

    <!-- 许可证弹窗 -->
    <div class="license-modal" id="licenseModal">
        <button class="license-close" id="licenseClose">×</button>
        <div class="license-content" id="licenseContent">
            <h2 style="text-align: center; margin-bottom: 20px; color: var(--focus-color);">Apache License</h2>
            <h3 style="margin: 15px 0;">Version 2.0, January 2004</h3>
            <p style="margin-bottom: 20px;">http://www.apache.org/licenses/</p>

            <h3 style="margin: 15px 0;">TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION</h3>

            <h4 style="margin: 15px 0;">1. Definitions.</h4>
            <p>"License" shall mean the terms and conditions for use, reproduction, and distribution as defined by Sections 1 through 9 of this document.</p>
            <p>"Licensor" shall mean the copyright owner or entity authorized by the copyright owner that is granting the License.</p>
            <p>"Legal Entity" shall mean the union of the acting entity and all other entities that control, are controlled by, or are under common control with that entity. For the purposes of this definition, "control" means (i) the power, direct or indirect, to cause the direction or management of such entity, whether by contract or otherwise, or (ii) ownership of fifty percent (50%) or more of the outstanding shares, or (iii) beneficial ownership of such entity.</p>
            <p>"You" (or "Your") shall mean an individual or Legal Entity exercising permissions granted by this License.</p>
            <p>"Source" form shall mean the preferred form for making modifications, including but not limited to software source code, documentation source, and configuration files.</p>
            <p>"Object" form shall mean any form resulting from mechanical transformation or translation of a Source form, including but not limited to compiled object code, generated documentation, and conversions to other media types.</p>
            <p>"Work" shall mean the work of authorship, whether in Source or Object form, made available under the License, as indicated by a copyright notice that is included in or attached to the work (an example is provided in the Appendix below).</p>
            <p>"Derivative Works" shall mean any work, whether in Source or Object form, that is based on (or derived from) the Work and for which the editorial revisions, annotations, elaborations, or other modifications represent, as a whole, an original work of authorship. For the purposes of this License, Derivative Works shall not include works that remain separable from, or merely link (or bind by name) to the interfaces of, the Work and Derivative Works thereof.</p>
            <p>"Contribution" shall mean any work of authorship, including the original version of the Work and any modifications or additions to that Work or Derivative Works thereof, that is intentionally submitted to Licensor for inclusion in the Work by the copyright owner or by an individual or Legal Entity authorized to submit on behalf of the copyright owner. For the purposes of this definition, "submitted" means any form of electronic, verbal, or written communication sent to the Licensor or its representatives, including but not limited to communication on electronic mailing lists, source code control systems, and issue tracking systems that are managed by, or on behalf of, the Licensor for the purpose of discussing and improving the Work, but excluding communication that is conspicuously marked or otherwise designated in writing by the copyright owner as "Not a Contribution."</p>
            <p>"Contributor" shall mean Licensor and any individual or Legal Entity on behalf of whom a Contribution has been received by Licensor and subsequently incorporated within the Work.</p>

            <h4 style="margin: 15px 0;">2. Grant of Copyright License.</h4>
            <p>Subject to the terms and conditions of this License, each Contributor hereby grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license to reproduce, prepare Derivative Works of, publicly display, publicly perform, sublicense, and distribute the Work and such Derivative Works in Source or Object form.</p>

            <h4 style="margin: 15px 0;">3. Grant of Patent License.</h4>
            <p>Subject to the terms and conditions of this License, each Contributor hereby grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable (except as stated in this section) patent license to make, have made, use, offer to sell, sell, import, and otherwise transfer the Work, where such license applies only to those patent claims licensable by such Contributor that are necessarily infringed by their Contribution(s) alone or by combination of their Contribution(s) with the Work to which such Contribution(s) was submitted. If You institute patent litigation against any entity (including a cross-claim or counterclaim in a lawsuit) alleging that the Work or a Contribution incorporated within the Work constitutes direct or contributory patent infringement, then any patent licenses granted to You under this License for that Work shall terminate as of the date such litigation is filed.</p>

            <h4 style="margin: 15px 0;">4. Redistribution.</h4>
            <p>You may reproduce and distribute copies of the Work or Derivative Works thereof in any medium, with or without modifications, and in Source or Object form, provided that You meet the following conditions:</p>
            <p>(a) You must give any other recipients of the Work or Derivative Works a copy of this License; and</p>
            <p>(b) You must cause any modified files to carry prominent notices stating that You changed the files; and</p>
            <p>(c) You must retain, in the Source form of any Derivative Works that You distribute, all copyright, patent, trademark, and attribution notices from the Source form of the Work, excluding those notices that do not pertain to any part of the Derivative Works; and</p>
            <p>(d) If the Work includes a "NOTICE" text file as part of its distribution, then any Derivative Works that You distribute must include a readable copy of the attribution notices contained within such NOTICE file, excluding those notices that do not pertain to any part of the Derivative Works, in at least one of the following places: within a NOTICE text file distributed as part of the Derivative Works; within the Source form or documentation, if provided along with the Derivative Works; or, within a display generated by the Derivative Works, if and wherever such third-party notices normally appear. The contents of the NOTICE file are for informational purposes only and do not modify the License. You may add Your own attribution notices within Derivative Works that You distribute, alongside or as an addendum to the NOTICE text from the Work, provided that such additional attribution notices cannot be construed as modifying the License.</p>
            <p>You may add Your own copyright statement to Your modifications and may provide additional or different license terms and conditions for use, reproduction, or distribution of Your modifications, or for any such Derivative Works as a whole, provided Your use, reproduction, and distribution of the Work otherwise complies with the conditions stated in this License.</p>

            <h4 style="margin: 15px 0;">5. Submission of Contributions.</h4>
            <p>Unless You explicitly state otherwise, any Contribution intentionally submitted for inclusion in the Work by You to the Licensor shall be under the terms and conditions of this License, without any additional terms or conditions. Notwithstanding the above, nothing herein shall supersede or modify the terms of any separate license agreement you may have executed with Licensor regarding such Contributions.</p>

            <h4 style="margin: 15px 0;">6. Trademarks.</h4>
            <p>This License does not grant permission to use the trade names, trademarks, service marks, or product names of the Licensor, except as required for reasonable and customary use in describing the origin of the Work and reproducing the content of the NOTICE file.</p>

            <h4 style="margin: 15px 0;">7. Disclaimer of Warranty.</h4>
            <p>Unless required by applicable law or agreed to in writing, Licensor provides the Work (and each Contributor provides its Contributions) on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied, including, without limitation, any warranties or conditions of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A PARTICULAR PURPOSE. You are solely responsible for determining the appropriateness of using or redistributing the Work and assume any risks associated with Your exercise of permissions under this License.</p>

            <h4 style="margin: 15px 0;">8. Limitation of Liability.</h4>
            <p>In no event and under no legal theory, whether in tort (including negligence), contract, or otherwise, unless required by applicable law (such as deliberate and grossly negligent acts) or agreed to in writing, shall any Contributor be liable to You for damages, including any direct, indirect, special, incidental, or consequential damages of any character arising as a result of this License or out of the use or inability to use the Work (including but not limited to damages for loss of goodwill, work stoppage, computer failure or malfunction, or any and all other commercial damages or losses), even if such Contributor has been advised of the possibility of such damages.</p>

            <h4 style="margin: 15px 0;">9. Accepting Warranty or Additional Liability.</h4>
            <p>While redistributing the Work or Derivative Works thereof, You may choose to offer, and charge a fee for, acceptance of support, warranty, indemnity, or other liability obligations and/or rights consistent with this License. However, in accepting such obligations, You may act only on Your own behalf and on Your sole responsibility, not on behalf of any other Contributor, and only if You agree to indemnify, defend, and hold each Contributor harmless for any liability incurred by, or claims asserted against, such Contributor by reason of your accepting any such warranty or additional liability.</p>

            <h3 style="margin: 15px 0;">END OF TERMS AND CONDITIONS</h3>

            <h3 style="margin: 15px 0;">APPENDIX: How to apply the Apache License to your work.</h3>
            <p>To apply the Apache License to your work, attach the following boilerplate notice, with the fields enclosed by brackets "[]" replaced with your own identifying information. (Don't include the brackets!) The text should be enclosed in the appropriate comment syntax for the file format. We also recommend that a file or class name and description of purpose be included on the same "printed page" as the copyright notice for easier identification within third-party archives.</p>
            <p style="background: #2a2a2a; padding: 15px; border-radius: 8px; margin: 15px 0;">
                Copyright (c) 2026 悦和美物（YinHarmonoy，chider）<br>
                Licensed under the Apache License, Version 2.0 (the "License");<br>
                you may not use this file except in compliance with the License.<br>
                You may obtain a copy of the License at<br>
                <br>
                http://www.apache.org/licenses/LICENSE-2.0<br>
                <br>
                Unless required by applicable law or agreed to in writing, software<br>
                distributed under the License is distributed on an "AS IS" BASIS,<br>
                WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.<br>
                See the License for the specific language governing permissions and<br>
                limitations under the License.
            </p>
        </div>
    </div>

    <script>
        // 状态定义
        const STATE = {
            IDLE: 'idle',
            FOCUS: 'focus',
            BREAK: 'break',
            ALERT: 'alert'
        };
        
        // 应用状态
        let currentState = STATE.IDLE;
        let focusEndTime = 0;
        let breakEndTime = 0;
        let disturbCount = 0;
        let timerInterval = null;
        let canvas = null;
        let ctx = null;
        let animationId = null;
        let lastTouchTime = 0;
        const TOUCH_COOLDOWN = 2000; // 触摸冷却时间2秒
        
        // DOM元素
        const initContainer = document.getElementById('initContainer');
        const focusContainer = document.getElementById('focusContainer');
        const breakContainer = document.getElementById('breakContainer');
        const focusTimer = document.getElementById('focusTimer');
        const breakTimer = document.getElementById('breakTimer');
        const focusStatus = document.getElementById('focusStatus');
        const disturbCountEl = document.getElementById('disturbCount');
        const alertOverlay = document.getElementById('alertOverlay');
        const startBtn = document.getElementById('startBtn');
        // 协议相关元素
        const licenseLink = document.getElementById('licenseLink');
        const licenseModal = document.getElementById('licenseModal');
        const licenseClose = document.getElementById('licenseClose');
        
        // 初始化画布
        function initCanvas() {
            canvas = document.getElementById('focusCanvas');
            ctx = canvas.getContext('2d');
            
            // 设置高分辨率画布
            const dpr = window.devicePixelRatio || 1;
            const rect = canvas.getBoundingClientRect();
            
            canvas.width = rect.width * dpr;
            canvas.height = rect.height * dpr;
            canvas.style.width = `${rect.width}px`;
            canvas.style.height = `${rect.height}px`;
            
            ctx.scale(dpr, dpr);
        }
        
        // 呼吸灯效果
        function createBreathingEffect() {
            if (canvas === null) return;
            
            const width = canvas.width / (window.devicePixelRatio || 1);
            const height = canvas.height / (window.devicePixelRatio || 1);
            const centerX = width / 2;
            const centerY = height / 2;
            const maxRadius = Math.sqrt(centerX * centerX + centerY * centerY);
            
            let time = 0;
            
            function animate() {
                if (currentState !== STATE.FOCUS) return;
                
                // 清除画布
                ctx.clearRect(0, 0, width, height);
                
                // 计算呼吸周期
                const breathingSpeed = 0.002;
                const pulse = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time * breathingSpeed));
                
                // 创建径向渐变
                const gradient = ctx.createRadialGradient(
                    centerX, centerY, 0,
                    centerX, centerY, maxRadius * pulse
                );
                
                // 根据状态设置颜色
                let colorStart, colorEnd;
                if (currentState === STATE.FOCUS) {
                    colorStart = 'rgba(0, 184, 148, 0.9)';  // 绿色
                    colorEnd = 'rgba(0, 184, 148, 0)';
                } else if (currentState === STATE.BREAK) {
                    colorStart = 'rgba(253, 203, 110, 0.9)'; // 黄色
                    colorEnd = 'rgba(253, 203, 110, 0)';
                }
                
                gradient.addColorStop(0, colorStart);
                gradient.addColorStop(1, colorEnd);
                
                // 绘制渐变
                ctx.fillStyle = gradient;
                ctx.fillRect(0, 0, width, height);
                
                time += 16; // 大约60fps
                animationId = requestAnimationFrame(animate);
            }
            
            animate();
        }
        
        // 显示通知
        function showNotification(message, duration = 3000) {
            // 创建临时通知元素
            const notification = document.createElement('div');
            notification.textContent = message;
            notification.style.cssText = `
                position: fixed;
                top: 20px;
                left: 50%;
                transform: translateX(-50%);
                background: rgba(0, 0, 0, 0.9);
                color: white;
                padding: 15px 30px;
                border-radius: 10px;
                font-size: 1.1em;
                z-index: 2000;
                opacity: 0;
                transition: opacity 0.3s ease;
            `;
            
            document.body.appendChild(notification);
            
            // 淡入
            setTimeout(() => {
                notification.style.opacity = '1';
            }, 10);
            
            // 淡出并移除
            setTimeout(() => {
                notification.style.opacity = '0';
                setTimeout(() => {
                    document.body.removeChild(notification);
                }, 300);
            }, duration);
        }
        
        // 更新专注倒计时
        function updateFocusTimer() {
            if (currentState !== STATE.FOCUS) return;
            
            const now = Date.now();
            const remaining = Math.max(0, focusEndTime - now);
            
            const minutes = Math.floor(remaining / 60000);
            const seconds = Math.floor((remaining % 60000) / 1000);
            focusTimer.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
            
            // 更新状态文字
            if (remaining < 5 * 60 * 1000) { // 最后5分钟
                focusStatus.textContent = '专注中 (最后5分钟)';
            } else if (remaining < 60 * 1000) { // 最后1分钟
                focusStatus.textContent = '专注中 (最后1分钟)';
            } else {
                focusStatus.textContent = '专注中';
            }
            
            // 检查是否该结束专注
            if (remaining <= 0) {
                switchToBreak();
            }
        }
        
        // 更新休整倒计时
        function updateBreakTimer() {
            if (currentState !== STATE.BREAK) return;
            
            const now = Date.now();
            const remaining = Math.max(0, breakEndTime - now);
            
            const minutes = Math.floor(remaining / 60000);
            const seconds = Math.floor((remaining % 60000) / 1000);
            breakTimer.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
            
            if (remaining <= 0) {
                switchToIdle();
            }
        }
        
        // 切换到专注状态
        function switchToFocus() {
            currentState = STATE.FOCUS;
            focusEndTime = Date.now() + 25 * 60 * 1000; // 25分钟
            disturbCount = 0;
            
            // 隐藏初始界面，显示专注界面
            initContainer.style.display = 'none';
            focusContainer.style.display = 'block';
            breakContainer.style.display = 'none';
            
            // 初始化画布
            initCanvas();
            createBreathingEffect();
            
            // 更新显示
            updateDisturbCount();
            updateFocusTimer();
            
            // 启动计时器
            if (timerInterval) clearInterval(timerInterval);
            timerInterval = setInterval(() => {
                if (currentState === STATE.FOCUS) {
                    updateFocusTimer();
                } else if (currentState === STATE.BREAK) {
                    updateBreakTimer();
                }
            }, 1000);
            
            showNotification('🍅 专注开始！请勿触摸屏幕');
        }
        
        // 切换到休整状态
        function switchToBreak() {
            currentState = STATE.BREAK;
            breakEndTime = Date.now() + 5 * 60 * 1000; // 5分钟
            
            // 停止呼吸灯动画
            if (animationId) {
                cancelAnimationFrame(animationId);
            }
            
            // 切换界面
            focusContainer.style.display = 'none';
            breakContainer.style.display = 'flex';
            
            // 设置休整背景色
            document.body.style.backgroundColor = 'var(--break-color)';
            
            // 更新计时
            updateBreakTimer();
            
            showNotification('🔄 切换到5分钟休息时间');
        }
        
        // 切换回待机状态
        function switchToIdle() {
            currentState = STATE.IDLE;
            
            // 停止所有动画和计时器
            if (animationId) {
                cancelAnimationFrame(animationId);
            }
            if (timerInterval) {
                clearInterval(timerInterval);
                timerInterval = null;
            }
            
            // 恢复初始界面
            focusContainer.style.display = 'none';
            breakContainer.style.display = 'none';
            initContainer.style.display = 'flex';
            
            // 恢复背景色
            document.body.style.backgroundColor = 'var(--idle-color)';
            
            showNotification('⏹️ 番茄周期完成！');
        }
        
        // 处理干扰
        function handleDisturbance() {
            if (currentState !== STATE.FOCUS) return;
            
            const now = Date.now();
            if (now - lastTouchTime < TOUCH_COOLDOWN) return;
            
            lastTouchTime = now;
            disturbCount++;
            
            // 显示干扰警告
            alertOverlay.classList.add('active');
            setTimeout(() => {
                alertOverlay.classList.remove('active');
            }, 1000);
            
            // 更新计数显示
            updateDisturbCount();
            
            showNotification(`⚠️ 检测到干扰 (${disturbCount}次)`);
        }
        
        // 更新干扰计数显示
        function updateDisturbCount() {
            disturbCountEl.textContent = `干扰: ${disturbCount}次`;
        }

        // 协议弹窗控制
        function openLicenseModal() {
            licenseModal.style.display = 'flex';
            document.body.style.overflow = 'hidden';
        }

        function closeLicenseModal() {
            licenseModal.style.display = 'none';
            document.body.style.overflow = '';
        }
        
        // 事件监听
        startBtn.addEventListener('click', switchToFocus);
        licenseLink.addEventListener('click', openLicenseModal);
        licenseClose.addEventListener('click', closeLicenseModal);
        licenseModal.addEventListener('click', (e) => {
            if (e.target === licenseModal) {
                closeLicenseModal();
            }
        });
        
        // 触摸事件监听
        document.addEventListener('touchstart', (e) => {
            if (currentState === STATE.FOCUS) {
                handleDisturbance();
                e.preventDefault();
            }
        });
        
        // 点击事件监听（用于鼠标设备）
        document.addEventListener('click', (e) => {
            if (currentState === STATE.FOCUS && e.target === document.body) {
                handleDisturbance();
            }
        });
        
        // 阻止默认触摸行为
        document.addEventListener('touchmove', (e) => {
            if (currentState === STATE.FOCUS) {
                e.preventDefault();
            }
        }, { passive: false });
        
        // 阻止右键菜单
        document.addEventListener('contextmenu', (e) => {
            if (currentState === STATE.FOCUS) {
                e.preventDefault();
            }
        });
        
        // 窗口大小变化时重新初始化画布
        window.addEventListener('resize', () => {
            if (currentState === STATE.FOCUS) {
                initCanvas();
            }
        });
        
        // 初始化
        showNotification('点击"开始专注"按钮进入沉浸式工作模式');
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

// ==============================================
// 初始化函数（带超时保护）
// ==============================================
bool initBuzzer() {
    if (buzzerAvailable) return true;
    
    unsigned long start = millis();
    Serial.print("初始化蜂鸣器...");
    while (millis() - start < INIT_TIMEOUT) {
        ledcAttach(BUZZER_PIN, BUZZER_FREQ, BUZZER_RESOLUTION);
        buzzerOff();
        buzzerAvailable = true;
        Serial.println("完成");
        return true;
    }
    Serial.println("超时！跳过");
    return false;
}

bool initLED() {
    unsigned long start = millis();
    Serial.print("初始化LED...");
    while (millis() - start < INIT_TIMEOUT) {
        pixels.begin();
        pixels.clear();
        pixels.show();
        Serial.println("完成");
        return true;
    }
    Serial.println("超时！跳过");
    return false;
}

bool initTFT() {
    if (tftAvailable) return true;
    
    unsigned long start = millis();
    Serial.print("初始化TFT...");
    while (millis() - start < INIT_TIMEOUT) {
        SPI.begin(TFT_SCK, -1, TFT_MOSI);
        tft.init(240, 240);
        tft.setRotation(2);
        tft.fillScreen(RGB565_BLACK);
        tftAvailable = true;
        initBacklight();
        Serial.println("完成");
        return true;
    }
    Serial.println("超时！跳过");
    return false;
}

bool initWiFi() {
    if (wifiAvailable) return true;
    
    unsigned long start = millis();
    Serial.print("连接WiFi...");
    WiFi.begin(ssid, password);
    
    while (millis() - start < WIFI_TIMEOUT) {
        if (WiFi.status() == WL_CONNECTED) {
            wifiAvailable = true;
            Serial.print("完成! IP:");
            Serial.println(WiFi.localIP());
            
            // 启动网络服务
            timeClient.begin();
            server.on("/", handleRoot);
            server.on("/status", handleStatus);
            server.on("/start", handleStart);
            server.on("/reset", handleReset);
            server.begin();
            Serial.println("Web服务器启动");
            
            return true;
        }
        delay(100);
    }
    Serial.println("超时！跳过");
    WiFi.disconnect(true);
    return false;
}

void initAllPeripherals() {
    Serial.println("\n=== 正在初始化所有外设 ===");
    initTFT();
    initBuzzer();
    initWiFi();
    
    Serial.println("\n=== 外设初始化完成 ===");
    Serial.println("功能状态:");
    Serial.printf("%s TFT屏幕\n", tftAvailable ? "✓" : "✗");
    Serial.printf("%s 蜂鸣器\n", buzzerAvailable ? "✓" : "✗");
    Serial.printf("%s WiFi网络\n", wifiAvailable ? "✓" : "✗");
}

void setup() {
    Serial.begin(115200);
    delay(100);
    Serial.println("\n=== TomatoLight 核心系统启动 ===");
    
    // 核心功能：必须初始化
    pinMode(BUTTON_PIN, INPUT_PULLUP);
    Serial.println("按钮初始化完成");
    
    // LED 初始化（核心功能）
    initLED();
    
    // 蜂鸣器初始化（快速初始化）
    initBuzzer();
    
    // TFT 和 WiFi 不在启动时初始化！
    // 用户可以通过按键手动初始化
    
    Serial.println("\n=== 番茄钟核心系统就绪 ===");
    Serial.println("核心功能:");
    Serial.printf("✓ LED呼吸灯: 可用\n");
    Serial.printf("✓ 按钮控制: 可用\n");
    Serial.printf("✓ 25分钟倒计时: 可用\n");
    Serial.println("\n可选功能:");
    Serial.printf("%s 蜂鸣器提示音\n", buzzerAvailable ? "✓" : "✗");
    Serial.printf("%s TFT屏幕显示（未初始化）\n", tftAvailable ? "✓" : "✗");
    Serial.printf("%s WiFi网页控制（未初始化）\n", wifiAvailable ? "✓" : "✗");
    Serial.println("\n快捷键操作:");
    Serial.println("  - 短按: 开始/暂停计时");
    Serial.println("  - 长按(2秒): 初始化所有外设");
    Serial.println("  - 长按(5秒): 系统软复位\n");
}

#define LONG_PRESS_2S 2000    // 长按2秒触发外设初始化
#define LONG_PRESS_5S 5000    // 长按5秒触发软复位

void loop() {
    // WiFi 可用时才处理网络请求
    if (wifiAvailable) {
        server.handleClient();
    }

    unsigned long now = millis();

    int buttonState = digitalRead(BUTTON_PIN);
    
    // 检测按键按下
    if (buttonState == LOW && !buttonPressed && now - lastButtonTime > DEBOUNCE_DELAY) {
        buttonPressed = true;
        lastButtonTime = now;
    }
    
    // 检测按键释放
    if (buttonState == HIGH && buttonPressed) {
        unsigned long pressDuration = now - lastButtonTime;
        
        // 判断按键类型
        if (pressDuration < LONG_PRESS_2S) {
            // 短按：开始/暂停计时
            if (!timerLocked) {
                startTimer();
                if (buzzerAvailable) {
                    playBeep();
                }
                updateDisplay();
            }
        } else if (pressDuration >= LONG_PRESS_2S && pressDuration < LONG_PRESS_5S) {
            // 长按2秒：初始化所有外设
            Serial.println("\n检测到长按(2秒)，初始化外设...");
            initAllPeripherals();
        } else if (pressDuration >= LONG_PRESS_5S) {
            // 长按5秒：系统软复位
            Serial.println("\n检测到长按(5秒)，系统软复位...");
            ESP.restart();
        }
        
        buttonPressed = false;
    }

    static unsigned long lastDisplayUpdate = 0;
    if (now - lastDisplayUpdate > 500) {
        lastDisplayUpdate = now;
        if (currentState == IDLE || currentState == FOCUS || currentState == BREAK) {
            updateDisplay();
        }
    }

    if (currentState == FOCUS) {
        if (now - startTime >= FOCUS_DURATION) {
            currentState = BREAK;
            startTime = now;
            if (buzzerAvailable) {
                playBeep();
            }
            updateDisplay();
        }
    } else if (currentState == BREAK) {
        if (now - startTime >= BREAK_DURATION) {
            currentState = COMPLETED;
            timerLocked = false;
            if (buzzerAvailable) {
                playMarioVictory();
                delay(500);
                playMarioPipeSound();
            }
            pixels.clear();
            pixels.show();
            breathBrightness = 0;
            updateDisplay();
        }
    }

    updateBreathEffect();
}