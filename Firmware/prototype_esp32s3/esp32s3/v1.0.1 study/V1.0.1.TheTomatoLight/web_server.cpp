#include "web_server.h"
#include <WebServer.h>
#include <ArduinoJson.h>
#include "state_machine.h"
#include <Arduino.h>


extern WebServer server;

WebServer server(80);

const char MAIN_PAGE[] PROGMEM = R"rawliteral(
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
            BREAK: 2,
            ALERT: 5
        };

        let currentState = STATE.IDLE;
        let focusEndTime = 0;
        let breakEndTime = 0;
        let disturbCount = 0;
        let timerInterval = null;
        let canvas = null;
        let ctx = null;
        let animationId = null;
        let lastTouchTime = 0;
        const TOUCH_COOLDOWN = 2000;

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
                if (currentState !== STATE.FOCUS) return;
                ctx.clearRect(0, 0, width, height);
                const breathingSpeed = 0.002;
                const pulse = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time * breathingSpeed));
                const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, maxRadius * pulse);
                let colorStart, colorEnd;
                if (currentState === STATE.FOCUS) {
                    colorStart = 'rgba(0, 184, 148, 0.9)';
                    colorEnd = 'rgba(0, 184, 148, 0)';
                } else if (currentState === STATE.BREAK) {
                    colorStart = 'rgba(253, 203, 110, 0.9)';
                    colorEnd = 'rgba(253, 203, 110, 0)';
                }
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

        function updateFocusTimer() {
            if (currentState !== STATE.FOCUS) return;
            const now = Date.now();
            const remaining = Math.max(0, focusEndTime - now);
            const minutes = Math.floor(remaining / 60000);
            const seconds = Math.floor((remaining % 60000) / 1000);
            focusTimer.textContent = minutes.toString().padStart(2, '0') + ':' + seconds.toString().padStart(2, '0');
            if (remaining < 5 * 60 * 1000) {
                focusStatus.textContent = '专注中 (最后5分钟)';
            } else if (remaining < 60 * 1000) {
                focusStatus.textContent = '专注中 (最后1分钟)';
            } else {
                focusStatus.textContent = '专注中';
            }
            if (remaining <= 0) {
                switchToBreak();
            }
        }

        function updateBreakTimer() {
            if (currentState !== STATE.BREAK) return;
            const now = Date.now();
            const remaining = Math.max(0, breakEndTime - now);
            const minutes = Math.floor(remaining / 60000);
            const seconds = Math.floor((remaining % 60000) / 1000);
            breakTimer.textContent = minutes.toString().padStart(2, '0') + ':' + seconds.toString().padStart(2, '0');
            if (remaining <= 0) {
                switchToIdle();
            }
        }

        function switchToFocus() {
            currentState = STATE.FOCUS;
            focusEndTime = Date.now() + 25 * 60 * 1000;
            disturbCount = 0;
            initContainer.style.display = 'none';
            focusContainer.style.display = 'block';
            breakContainer.style.display = 'none';
            initCanvas();
            createBreathingEffect();
            updateDisturbCount();
            updateFocusTimer();
            if (timerInterval) clearInterval(timerInterval);
            timerInterval = setInterval(() => {
                if (currentState === STATE.FOCUS) {
                    updateFocusTimer();
                } else if (currentState === STATE.BREAK) {
                    updateBreakTimer();
                }
            }, 1000);
            fetch('/api/set?state=FOCUS', { method: 'POST' });
            showNotification('🍅 专注开始！请勿触摸屏幕');
        }

        function switchToBreak() {
            currentState = STATE.BREAK;
            breakEndTime = Date.now() + 5 * 60 * 1000;
            if (animationId) {
                cancelAnimationFrame(animationId);
            }
            focusContainer.style.display = 'none';
            breakContainer.style.display = 'flex';
            document.body.style.backgroundColor = 'var(--break-color)';
            updateBreakTimer();
            fetch('/api/set?state=BREAK', { method: 'POST' });
            showNotification('🔄 切换到5分钟休息时间');
        }

        function switchToIdle() {
            currentState = STATE.IDLE;
            if (animationId) {
                cancelAnimationFrame(animationId);
            }
            if (timerInterval) {
                clearInterval(timerInterval);
                timerInterval = null;
            }
            focusContainer.style.display = 'none';
            breakContainer.style.display = 'none';
            initContainer.style.display = 'flex';
            document.body.style.backgroundColor = 'var(--idle-color)';
            fetch('/api/set?state=IDLE', { method: 'POST' });
            showNotification('⏹️ 番茄周期完成！');
        }

        function handleDisturbance() {
            if (currentState !== STATE.FOCUS) return;
            const now = Date.now();
            if (now - lastTouchTime < TOUCH_COOLDOWN) return;
            lastTouchTime = now;
            disturbCount++;
            alertOverlay.classList.add('active');
            setTimeout(() => {
                alertOverlay.classList.remove('active');
            }, 1000);
            updateDisturbCount();
            fetch('/api/set?state=ALERT', { method: 'POST' });
            showNotification('⚠️ 检测到干扰 (' + disturbCount + '次)');
        }

        function updateDisturbCount() {
            disturbCountEl.textContent = '干扰: ' + disturbCount + '次';
        }

        startBtn.addEventListener('click', switchToFocus);

        document.addEventListener('touchstart', (e) => {
            if (currentState === STATE.FOCUS) {
                handleDisturbance();
                e.preventDefault();
            }
        });

        document.addEventListener('click', (e) => {
            if (currentState === STATE.FOCUS && e.target === document.body) {
                handleDisturbance();
            }
        });

        document.addEventListener('touchmove', (e) => {
            if (currentState === STATE.FOCUS) {
                e.preventDefault();
            }
        }, { passive: false });

        document.addEventListener('contextmenu', (e) => {
            if (currentState === STATE.FOCUS) {
                e.preventDefault();
            }
        });

        window.addEventListener('resize', () => {
            if (currentState === STATE.FOCUS) {
                initCanvas();
            }
        });

        showNotification('点击"开始专注"按钮进入沉浸式工作模式');
    </script>
</body>
</html>
)rawliteral";

void handle_root() {
  server.send_P(200, "text/html; charset=utf-8", MAIN_PAGE);
}

void handle_status() {
  DynamicJsonDocument doc(256);
  doc["state"] = currentState;
  doc["remaining"] = state_remaining();
  doc["running"] = is_running;
  String res;
  serializeJson(doc, res);
  server.send(200, "application/json", res);
}

void handle_set() {
  if (server.hasArg("state")) {
    String stateStr = server.arg("state");
    if (stateStr == "FOCUS") {
      state_set(1);
    } else if (stateStr == "BREAK") {
      state_set(2);
    } else if (stateStr == "IDLE") {
      state_set(0);
    } else if (stateStr == "ALERT") {
      state_set(5);
    }
    server.send(200, "text/plain", "OK");
  } else {
    server.send(400, "text/plain", "Missing state parameter");
  }
}

void web_init() {
  server.on("/", handle_root);
  server.on("/api/status", handle_status);
  server.on("/api/set", handle_set);
  server.begin();
}

void web_handle() {
  server.handleClient();
}