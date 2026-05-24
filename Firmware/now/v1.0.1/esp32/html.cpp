#include "html.h"

namespace WebContent {
    const char* htmlHeader = R"rawliteral(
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
        .btn.config {
            background: linear-gradient(135deg, #0984e3, #74b9ff);
            color: white;
            padding: 15px 30px;
            font-size: 1em;
            min-width: 150px;
        }
        .sensor-info {
            margin: 20px 0;
            padding: 15px;
            background: rgba(0, 184, 148, 0.1);
            border-radius: 10px;
            font-size: 1.1em;
        }
        .sensor-info span {
            margin: 0 15px;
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
        .breathing-circle {
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            width: 600px;
            height: 600px;
            border-radius: 50%;
            background: radial-gradient(circle, rgba(0, 184, 148, 0.4) 0%, rgba(0, 184, 148, 0) 70%);
            animation: breathing 3s ease-in-out infinite;
            z-index: 0;
        }
        @keyframes breathing {
            0%, 100% {
                transform: translate(-50%, -50%) scale(1.6);
                opacity: 0.4;
            }
            50% {
                transform: translate(-50%, -50%) scale(2.4);
                opacity: 0.8;
            }
        }
        .status-panel {
            position: fixed;
            top: 20px;
            left: 20px;
            background: rgba(0, 0, 0, 0.6);
            padding: 15px 20px;
            border-radius: 10px;
            font-size: 0.85em;
            color: #a0aec0;
            z-index: 10;
            min-width: 200px;
        }
        .status-item {
            margin: 8px 0;
            display: flex;
            justify-content: space-between;
        }
        .status-label {
            color: #718096;
        }
        .status-value {
            color: var(--focus-color);
            font-weight: 600;
        }
        .status-value.warning {
            color: var(--break-color);
        }
        .status-value.error {
            color: var(--alert-color);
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
        .break-sensor {
            margin-top: 30px;
            font-size: 1.2em;
            color: rgba(0, 0, 0, 0.6);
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
        .sensor-panel {
            position: fixed;
            top: 20px;
            right: 20px;
            background: rgba(0, 0, 0, 0.6);
            padding: 15px 20px;
            border-radius: 10px;
            font-size: 0.85em;
            color: #a0aec0;
            z-index: 10;
            min-width: 180px;
        }
        .motion-indicator {
            display: inline-block;
            width: 10px;
            height: 10px;
            border-radius: 50%;
            margin-right: 6px;
            background: #718096;
        }
        .motion-indicator.active {
            background: #e17055;
            animation: pulse 0.5s ease-in-out infinite;
        }
        @keyframes pulse {
            0%, 100% { opacity: 0.5; }
            50% { opacity: 1; }
        }
        @media (max-width: 768px) {
            h1 { font-size: 2.5em; }
            .btn { padding: 20px 40px; font-size: 1.3em; min-width: 250px; }
            .timer-display { font-size: 4.5em; }
            .status-text { font-size: 2em; }
            .break-timer { font-size: 4em; }
            .break-message { font-size: 1.5em; }
            .info-panel { display: none; }
            .status-panel { display: none; }
            .sensor-panel { display: none; }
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
)rawliteral";

    const char* initContainer = R"rawliteral(
    <div id="initContainer">
        <div class="init-content">
            <h1>🍅 沉浸式番茄专注</h1>
            <div class="subtitle">全屏沉浸式工作体验，屏蔽一切干扰，专注25分钟</div>
            <div class="sensor-info">
                <span>🌡️ <span id="initTemp">--</span>°C</span>
                <span>💧 <span id="initHum">--</span>%</span>
            </div>
            <div class="feature-list">
                <div class="feature-item">25分钟专注 + 5分钟休息</div>
                <div class="feature-item">实时灯光同步效果</div>
                <div class="feature-item">倒计时结束提醒</div>
                <div class="feature-item">专注次数记录</div>
                <div class="feature-item">温湿度 & 人体感应监测</div>
            </div>
            <button class="btn primary" onclick="startFocus()">开始专注</button>
            <br>
            <a href="/config"><button class="btn config">⚙️ 系统设置</button></a>
        </div>
    </div>
)rawliteral";

    const char* focusContainer = R"rawliteral(
    <div id="focusContainer">
        <div class="breathing-circle"></div>
        <canvas id="focusCanvas"></canvas>
        <div class="status-panel" id="hardwareStatus">
            <div class="status-item">
                <span class="status-label">LED状态</span>
                <span class="status-value" id="ledStatus">未知</span>
            </div>
            <div class="status-item">
                <span class="status-label">系统状态</span>
                <span class="status-value" id="systemStatus">空闲</span>
            </div>
            <div class="status-item">
                <span class="status-label">WiFi信号</span>
                <span class="status-value" id="wifiSignal">-</span>
            </div>
        </div>
        <div class="sensor-panel" id="sensorStatus">
            <div class="status-item">
                <span class="status-label">温度</span>
                <span class="status-value" id="tempStatus">-°C</span>
            </div>
            <div class="status-item">
                <span class="status-label">湿度</span>
                <span class="status-value" id="humidityStatus">-%</span>
            </div>
            <div class="status-item">
                <span class="status-label">人体</span>
                <span id="motionStatus">
                    <span class="motion-indicator" id="motionIndicator"></span>
                    <span class="status-value" id="motionText">无</span>
                </span>
            </div>
        </div>
        <div class="timer-overlay">
            <div class="timer-display" id="timer">25:00</div>
            <div class="status-text" id="status">专注中...</div>
        </div>
        <div class="disturb-count" id="disturbCount">专注次数: 0</div>
        <div class="alert-overlay" id="alertOverlay"></div>
    </div>
)rawliteral";

    const char* breakContainer = R"rawliteral(
    <div id="breakContainer">
        <div class="break-content">
            <h1 style="color: rgba(0,0,0,0.8);">🍅 休息时间</h1>
            <div class="break-timer" id="breakTimer">05:00</div>
            <div class="break-message">休息一下，喝点水，看看窗外，让眼睛放松一下。</div>
            <div class="break-sensor">
                🌡️ <span id="breakTemp">--</span>°C | 💧 <span id="breakHum">--</span>%
            </div>
        </div>
    </div>
)rawliteral";

    const char* htmlFooter = R"rawliteral(
    <div class="info-panel">
        <p>🍅 Tomato Light v1.0.1</p>
        <p>状态: <span id="connectionStatus">已连接</span></p>
        <p><a href="/config" style="color: var(--focus-color); text-decoration: none;">⚙️ 系统设置</a></p>
    </div>
    <script>
        var focusCount = 0;
        var isFocusing = false;
        var pollTimer = null;
        var sensorData = {temp: 0, humidity: 0, motion: false};
        
        function startFocus() {
            document.getElementById('initContainer').style.display = 'none';
            document.getElementById('focusContainer').style.display = 'block';
            isFocusing = true;
            sendCommand('start');
            startPolling();
        }
        
        function sendCommand(cmd) {
            var xhr = new XMLHttpRequest();
            xhr.open('GET', '/api/command?cmd=' + cmd, true);
            xhr.onload = function() {
                if (xhr.status === 200) {
                    console.log('Command sent:', cmd);
                }
            };
            xhr.send();
        }
        
        function startPolling() {
            if (pollTimer) clearInterval(pollTimer);
            pollTimer = setInterval(requestStatus, 1000);
        }
        
        function stopPolling() {
            if (pollTimer) {
                clearInterval(pollTimer);
                pollTimer = null;
            }
        }
        
        function updateTimer(time) {
            document.getElementById('timer').textContent = time;
        }
        
        function updateBreakTimer(time) {
            document.getElementById('breakTimer').textContent = time;
        }
        
        function showBreak() {
            document.getElementById('focusContainer').style.display = 'none';
            document.getElementById('breakContainer').style.display = 'flex';
            isFocusing = false;
            stopPolling();
        }
        
        function showInit() {
            document.getElementById('breakContainer').style.display = 'none';
            document.getElementById('focusContainer').style.display = 'none';
            document.getElementById('initContainer').style.display = 'flex';
            stopPolling();
        }
        
        function updateFocusCount(count) {
            focusCount = count;
            document.getElementById('disturbCount').textContent = '专注次数: ' + count;
        }
        
        function updateSensorData(data) {
            if (data.temperature !== undefined) {
                document.getElementById('tempStatus').textContent = data.temperature.toFixed(1) + '°C';
                document.getElementById('initTemp').textContent = data.temperature.toFixed(1);
                document.getElementById('breakTemp').textContent = data.temperature.toFixed(1);
            }
            if (data.humidity !== undefined) {
                document.getElementById('humidityStatus').textContent = data.humidity.toFixed(1) + '%';
                document.getElementById('initHum').textContent = data.humidity.toFixed(1);
                document.getElementById('breakHum').textContent = data.humidity.toFixed(1);
            }
            if (data.motion !== undefined) {
                var indicator = document.getElementById('motionIndicator');
                var text = document.getElementById('motionText');
                if (data.motion) {
                    indicator.classList.add('active');
                    text.textContent = '检测到';
                } else {
                    indicator.classList.remove('active');
                    text.textContent = '无';
                }
            }
        }
        
        function triggerAlert() {
            var overlay = document.getElementById('alertOverlay');
            overlay.classList.add('active');
            setTimeout(function() { overlay.classList.remove('active'); }, 500);
        }
        
        var hardwareState = {};
        
        function updateHardwareStatus(state) {
            hardwareState = state;
            var ledEl = document.getElementById('ledStatus');
            var sysEl = document.getElementById('systemStatus');
            var wifiEl = document.getElementById('wifiSignal');
            
            if (state.ledState !== undefined) {
                ledEl.textContent = state.ledState ? '工作中' : '关闭';
                ledEl.className = 'status-value' + (state.ledState ? '' : ' warning');
            }
            if (state.systemState !== undefined) {
                var stateMap = {0:'空闲', 1:'演示', 2:'专注', 3:'专注警告', 4:'休息', 5:'休息警告', 6:'闪烁'};
                sysEl.textContent = stateMap[state.systemState] || '未知';
            }
            if (state.wifiRssi !== undefined) {
                var rssi = state.wifiRssi;
                var quality = rssi > -50 ? '强' : rssi > -70 ? '中' : '弱';
                wifiEl.textContent = quality + ' (' + rssi + 'dBm)';
                wifiEl.className = 'status-value' + (rssi > -70 ? '' : ' warning');
            }
        }
        
        function requestStatus() {
            var xhr = new XMLHttpRequest();
            xhr.open('GET', '/api/status', true);
            xhr.onload = function() {
                if (xhr.status === 200) {
                    try {
                        var data = JSON.parse(xhr.responseText);
                        var mins = Math.floor(data.remaining / 60000);
                        var secs = Math.floor((data.remaining % 60000) / 1000);
                        updateTimer(String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0'));
                        document.getElementById('status').textContent = data.stateText;
                        if (!pollTimer) {
                            syncUIWithState(data.state, data.isBreakPhase);
                        }
                        if (data.isBreakPhase && isFocusing) {
                            showBreak();
                        }
                        updateSensorData(data);
                        updateFocusCount(data.focusCount || 0);
                    } catch(e) {
                        console.error('Parse error:', e);
                    }
                }
            };
            xhr.send();
            
            var cmdXhr = new XMLHttpRequest();
            cmdXhr.open('GET', '/api/command?cmd=status', true);
            cmdXhr.onload = function() {
                if (cmdXhr.status === 200 && cmdXhr.responseText.startsWith('state:')) {
                    try {
                        var stateStr = cmdXhr.responseText.substring(6);
                        var state = JSON.parse(stateStr);
                        updateHardwareStatus(state);
                    } catch(e) {}
                }
            };
            cmdXhr.send();
        }
        
        function initApp() {
            document.getElementById('connectionStatus').textContent = '已连接';
            document.getElementById('connectionStatus').style.color = '#00b894';
            requestStatus();
            setInterval(requestStatus, 2000);
        }
        
        function syncUIWithState(state, isBreakPhase) {
            if (state === 0 || state === 1) {
                document.getElementById('initContainer').style.display = 'flex';
                document.getElementById('focusContainer').style.display = 'none';
                document.getElementById('breakContainer').style.display = 'none';
                stopPolling();
            } else if (isBreakPhase) {
                document.getElementById('initContainer').style.display = 'none';
                document.getElementById('focusContainer').style.display = 'none';
                document.getElementById('breakContainer').style.display = 'flex';
                isFocusing = false;
            } else {
                document.getElementById('initContainer').style.display = 'none';
                document.getElementById('focusContainer').style.display = 'block';
                document.getElementById('breakContainer').style.display = 'none';
                isFocusing = true;
                startPolling();
            }
        }
        
        window.onload = function() { initApp(); };
    </script>
</body>
</html>
)rawliteral";

    const char* configPage = R"rawliteral(
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>系统设置 - TomatoLight</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            background: #1a1a2e;
            color: #eee;
            padding: 20px;
            max-width: 700px;
            margin: 0 auto;
        }
        h1 { text-align: center; margin-bottom: 20px; color: #74b9ff; font-size: 1.8em; }
        h2 {
            margin: 25px 0 12px;
            color: #00b894;
            border-bottom: 1px solid #333;
            padding-bottom: 8px;
            font-size: 1.2em;
        }
        .card {
            background: #16213e;
            border-radius: 12px;
            padding: 20px;
            margin-bottom: 18px;
        }
        .form-group { margin-bottom: 14px; }
        label {
            display: block;
            margin-bottom: 6px;
            color: #aaa;
            font-size: 0.95em;
        }
        input[type="text"], input[type="password"], input[type="number"] {
            width: 100%;
            padding: 10px 12px;
            border: none;
            border-radius: 8px;
            background: #0f3460;
            color: #fff;
            font-size: 15px;
        }
        input[type="color"] {
            width: 50px;
            height: 38px;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            vertical-align: middle;
        }
        .color-row { display: flex; gap: 12px; align-items: center; }
        .color-item { flex: 1; }
        .color-item label { font-size: 0.85em; margin-top: 4px; text-align: center; }
        .checkbox-group { display: flex; align-items: center; gap: 10px; }
        .checkbox-group input[type="checkbox"] { width: 18px; height: 18px; }
        .btn {
            padding: 12px 28px;
            border: none;
            border-radius: 25px;
            font-size: 15px;
            cursor: pointer;
            margin: 5px;
        }
        .btn-save { background: linear-gradient(135deg, #00b894, #1dd1a1); color: white; }
        .btn-back { background: #636e72; color: white; }
        .btn-reset { background: linear-gradient(135deg, #e17055, #fd79a8); color: white; }
        .btn-group { text-align: center; margin-top: 22px; }
        .toast {
            position: fixed;
            top: 18px;
            left: 50%;
            transform: translateX(-50%);
            background: #00b894;
            color: white;
            padding: 12px 28px;
            border-radius: 10px;
            display: none;
            z-index: 1000;
            font-size: 0.95em;
        }
        .info { font-size: 0.8em; color: #888; margin-top: 4px; }
        .gpio-table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        .gpio-table th, .gpio-table td {
            padding: 8px;
            text-align: left;
            border-bottom: 1px solid #333;
        }
        .gpio-table th { color: #74b9ff; font-size: 0.9em; }
        .gpio-table td { color: #ccc; font-size: 0.85em; font-family: monospace; }
        .sensor-status {
            background: linear-gradient(135deg, #16213e, #1a1a2e);
            border-radius: 12px;
            padding: 15px 20px;
            margin-bottom: 18px;
            text-align: center;
        }
        .sensor-status span { margin: 0 20px; font-size: 1.1em; }
    </style>
</head>
<body>
    <h1>⚙️ 系统设置</h1>
    <div class="toast" id="toast"></div>

    <div class="sensor-status">
        <span>🌡️ <span id="configTemp">--</span>°C</span>
        <span>💧 <span id="configHum">--</span>%</span>
    </div>

    <div class="card">
        <h2>📶 WiFi 设置</h2>
        <div class="form-group">
            <label>WiFi 名称 (SSID)</label>
            <input type="text" id="ssid" placeholder="输入WiFi名称">
        </div>
        <div class="form-group">
            <label>WiFi 密码</label>
            <input type="password" id="password" placeholder="输入WiFi密码">
            <div class="info">修改WiFi后需要重启设备才能生效</div>
        </div>
    </div>

    <div class="card">
        <h2>💡 LED 灯带设置</h2>
        <div class="form-group checkbox-group">
            <input type="checkbox" id="ledEnabled" checked>
            <label>启用 LED 灯效</label>
        </div>
        <div class="form-group">
            <label>LED 灯珠数量</label>
            <input type="number" id="ledCount" min="1" max="255" value="30">
        </div>
        <div class="form-group">
            <label>LED 引脚 (GPIO)</label>
            <input type="number" id="ledPin" min="0" max="48" value="8">
        </div>
        <div class="form-group">
            <label>专注模式颜色</label>
            <div class="color-row">
                <div class="color-item">
                    <input type="color" id="focusColor" value="#00ff00">
                    <label>选择颜色</label>
                </div>
            </div>
        </div>
        <div class="form-group">
            <label>休息模式颜色</label>
            <div class="color-row">
                <div class="color-item">
                    <input type="color" id="breakColor" value="#ffff00">
                    <label>选择颜色</label>
                </div>
            </div>
        </div>
    </div>

    <div class="card">
        <h2>🔔 蜂鸣器设置</h2>
        <div class="form-group checkbox-group">
            <input type="checkbox" id="buzzerEnabled" checked>
            <label>启用蜂鸣器音效</label>
        </div>
        <div class="form-group">
            <label>蜂鸣器引脚 (GPIO)</label>
            <input type="number" id="buzzerPin" min="0" max="48" value="19">
        </div>
    </div>

    <div class="card">
        <h2>🌡️ 传感器设置</h2>
        <div class="form-group">
            <label>DHT11 温湿度传感器引脚 (GPIO)</label>
            <input type="number" id="dht11Pin" min="0" max="48" value="10">
        </div>
        <div class="form-group">
            <label>PIR 人体感应引脚 (GPIO)</label>
            <input type="number" id="pirPin" min="0" max="48" value="11">
        </div>
        <div class="form-group">
            <label>PIR 防抖时间 (毫秒) - 值越大越不灵敏</label>
            <input type="number" id="pirDebounce" min="100" max="5000" value="500">
            <div class="info">建议: 100-1000ms, 默认500ms</div>
        </div>
    </div>

    <div class="card">
        <h2>🔘 按键设置</h2>
        <div class="form-group">
            <label>按键引脚 (GPIO)</label>
            <input type="number" id="buttonPin" min="0" max="48" value="9">
            <div class="info">长按3秒重置WiFi配置，长按7秒软复位</div>
        </div>
    </div>

    <div class="card">
        <h2>📋 当前 GPIO 配置</h2>
        <table class="gpio-table">
            <tr><th>外设</th><th>GPIO</th></tr>
            <tr><td>LED 灯带</td><td id="curLedPin">8</td></tr>
            <tr><td>按键</td><td id="curButtonPin">9</td></tr>
            <tr><td>DHT11</td><td id="curDht11Pin">10</td></tr>
            <tr><td>PIR</td><td id="curPirPin">11</td></tr>
            <tr><td>蜂鸣器</td><td id="curBuzzerPin">19</td></tr>
        </table>
    </div>

    <div class="btn-group">
        <button class="btn btn-save" onclick="saveConfig()">💾 保存设置</button>
        <a href="/"><button class="btn btn-back">← 返回主页</button></a>
        <button class="btn btn-reset" onclick="resetConfig()">🗑️ 重置所有</button>
    </div>
    <br><br>

    <script>
        function hexToRgb(hex) {
            var r = parseInt(hex.slice(1,3), 16);
            var g = parseInt(hex.slice(3,5), 16);
            var b = parseInt(hex.slice(5,7), 16);
            return {r: r, g: g, b: b};
        }
        function rgbToHex(r, g, b) {
            return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
        }
        function showToast(msg) {
            var t = document.getElementById('toast');
            t.textContent = msg;
            t.style.display = 'block';
            setTimeout(() => t.style.display = 'none', 2500);
        }
        function loadConfig() {
            fetch('/api/config')
            .then(r => r.json())
            .then(d => {
                document.getElementById('ssid').value = d.ssid || '';
                document.getElementById('password').value = d.password || '';
                document.getElementById('ledEnabled').checked = d.ledEnabled !== false;
                document.getElementById('ledCount').value = d.ledCount || 30;
                document.getElementById('ledPin').value = d.ledPin || 8;
                document.getElementById('buzzerEnabled').checked = d.buzzerEnabled !== false;
                document.getElementById('buzzerPin').value = d.buzzerPin || 19;
                document.getElementById('dht11Pin').value = d.dht11Pin || 10;
                document.getElementById('pirPin').value = d.pirPin || 11;
                document.getElementById('buttonPin').value = d.buttonPin || 9;
                document.getElementById('pirDebounce').value = d.pirDebounce || 500;
                if (d.focusR !== undefined && d.focusG !== undefined && d.focusB !== undefined) {
                    document.getElementById('focusColor').value = rgbToHex(d.focusR, d.focusG, d.focusB);
                }
                if (d.breakR !== undefined && d.breakG !== undefined && d.breakB !== undefined) {
                    document.getElementById('breakColor').value = rgbToHex(d.breakR, d.breakG, d.breakB);
                }
                document.getElementById('curLedPin').textContent = d.ledPin || 8;
                document.getElementById('curButtonPin').textContent = d.buttonPin || 9;
                document.getElementById('curDht11Pin').textContent = d.dht11Pin || 10;
                document.getElementById('curPirPin').textContent = d.pirPin || 11;
                document.getElementById('curBuzzerPin').textContent = d.buzzerPin || 19;
            });
            
            fetch('/api/status')
            .then(r => r.json())
            .then(d => {
                document.getElementById('configTemp').textContent = d.temperature.toFixed(1);
                document.getElementById('configHum').textContent = d.humidity.toFixed(1);
            });
        }
        function saveConfig() {
            var focusRgb = hexToRgb(document.getElementById('focusColor').value);
            var breakRgb = hexToRgb(document.getElementById('breakColor').value);
            var data = {
                ssid: document.getElementById('ssid').value,
                password: document.getElementById('password').value,
                ledEnabled: document.getElementById('ledEnabled').checked,
                ledCount: parseInt(document.getElementById('ledCount').value) || 30,
                ledPin: parseInt(document.getElementById('ledPin').value) || 8,
                buzzerEnabled: document.getElementById('buzzerEnabled').checked,
                buzzerPin: parseInt(document.getElementById('buzzerPin').value) || 19,
                dht11Pin: parseInt(document.getElementById('dht11Pin').value) || 10,
                pirPin: parseInt(document.getElementById('pirPin').value) || 11,
                buttonPin: parseInt(document.getElementById('buttonPin').value) || 9,
                pirDebounce: parseInt(document.getElementById('pirDebounce').value) || 500,
                focusR: focusRgb.r,
                focusG: focusRgb.g,
                focusB: focusRgb.b,
                breakR: breakRgb.r,
                breakG: breakRgb.g,
                breakB: breakRgb.b
            };
            fetch('/api/config', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(data)
            })
            .then(r => r.json())
            .then(d => {
                if (d.success) {
                    showToast('设置已保存！');
                    if (d.reboot) {
                        showToast('设备正在重启...');
                        setTimeout(() => window.location.href = '/', 3000);
                    }
                } else {
                    showToast('保存失败');
                }
            });
        }
        function resetConfig() {
            if (confirm('确定要重置所有配置吗？设备将重启')) {
                fetch('/api/config/reset', {method: 'POST'})
                .then(r => r.json())
                .then(d => {
                    showToast('配置已重置');
                    setTimeout(() => window.location.href = '/', 2000);
                });
            }
        }
        loadConfig();
        setInterval(function() {
            fetch('/api/status')
            .then(r => r.json())
            .then(d => {
                document.getElementById('configTemp').textContent = d.temperature.toFixed(1);
                document.getElementById('configHum').textContent = d.humidity.toFixed(1);
            });
        }, 5000);
    </script>
</body>
</html>
)rawliteral";
}
