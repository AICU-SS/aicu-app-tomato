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
)rawliteral";

    const char* initContainer = R"rawliteral(
    <div id="initContainer">
        <div class="init-content">
            <h1>🍅 沉浸式番茄专注</h1>
            <div class="subtitle">全屏沉浸式工作体验，屏蔽一切干扰，专注25分钟</div>
            <div class="feature-list">
                <div class="feature-item">25分钟专注 + 5分钟休息</div>
                <div class="feature-item">实时灯光同步效果</div>
                <div class="feature-item">倒计时结束提醒</div>
                <div class="feature-item">专注次数记录</div>
            </div>
            <button class="btn primary" onclick="startFocus()">开始专注</button>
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
            <div class="status-item">
                <span class="status-label">温度</span>
                <span class="status-value" id="tempStatus">-</span>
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
        </div>
    </div>
)rawliteral";

    const char* htmlFooter = R"rawliteral(
    <div class="info-panel">
        <p>🍅 Tomato Light v1.0.0</p>
        <p>状态: <span id="connectionStatus">已连接</span></p>
        <p><a href="/config" style="color: var(--focus-color); text-decoration: none;">⚙️ WiFi配置</a></p>
    </div>
    <script>
        var focusCount = 0;
        var isFocusing = false;
        var pollTimer = null;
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
            var tempEl = document.getElementById('tempStatus');
            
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
            if (state.temperature !== undefined) {
                tempEl.textContent = state.temperature.toFixed(1) + '°C';
                if (state.temperature > 50) tempEl.className = 'status-value error';
                else if (state.temperature > 40) tempEl.className = 'status-value warning';
                else tempEl.className = 'status-value';
            }
        }
        function requestStatus() {
            var xhr = new XMLHttpRequest();
            xhr.open('GET', '/api/status', true);
            xhr.onload = function() {
                if (xhr.status === 200) {
                    try {
                        var data = JSON.parse(xhr.responseText);
                        // Update timer display
                        var mins = Math.floor(data.remaining / 60000);
                        var secs = Math.floor((data.remaining % 60000) / 1000);
                        updateTimer(String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0'));
                        // Update status text
                        document.getElementById('status').textContent = data.stateText;
                        // Sync UI with hardware state (only on first load)
                        if (!pollTimer) {
                            syncUIWithState(data.state, data.isBreakPhase);
                        }
                        // Check for state transitions
                        if (data.isBreakPhase && isFocusing) {
                            showBreak();
                        }
                        // Update focus count display
                        updateFocusCount(data.focusCount || 0);
                    } catch(e) {
                        console.error('Parse error:', e);
                    }
                }
            };
            xhr.send();
            
            // Also request hardware status via command endpoint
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
        }
        // State: IDLE=0, DEMO=1, FOCUS=2, WARN=3, BREAK=4, BRK_WARN=5, FLASH=6
        function syncUIWithState(state, isBreakPhase) {
            if (state === 0 || state === 1) {  // IDLE or DEMO
                document.getElementById('initContainer').style.display = 'flex';
                document.getElementById('focusContainer').style.display = 'none';
                document.getElementById('breakContainer').style.display = 'none';
                stopPolling();
            } else if (isBreakPhase) {  // BREAK, BREAK_WARN, FLASH
                document.getElementById('initContainer').style.display = 'none';
                document.getElementById('focusContainer').style.display = 'none';
                document.getElementById('breakContainer').style.display = 'flex';
                isFocusing = false;
            } else {  // FOCUS, WARN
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
    <title>WiFi配置</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%); min-height: 100vh; padding: 20px; }
        .container { max-width: 400px; margin: 0 auto; background: rgba(255,255,255,0.1); border-radius: 20px; padding: 30px; color: white; }
        h1 { text-align: center; margin-bottom: 30px; font-size: 1.8em; }
        .form-group { margin-bottom: 20px; }
        label { display: block; margin-bottom: 8px; font-weight: 600; }
        input { width: 100%; padding: 12px 15px; border: none; border-radius: 10px; background: rgba(255,255,255,0.1); color: white; font-size: 1em; outline: none; transition: background 0.3s; }
        input:focus { background: rgba(255,255,255,0.2); }
        input::placeholder { color: rgba(255,255,255,0.5); }
        button { width: 100%; padding: 15px; border: none; border-radius: 10px; background: linear-gradient(135deg, #00b894, #1dd1a1); color: white; font-size: 1.1em; font-weight: 700; cursor: pointer; transition: transform 0.3s, box-shadow 0.3s; }
        button:hover { transform: translateY(-2px); box-shadow: 0 10px 30px rgba(0, 184, 148, 0.3); }
        .status { margin-top: 20px; padding: 15px; border-radius: 10px; text-align: center; }
        .status.success { background: rgba(0, 184, 148, 0.2); color: #00b894; }
        .status.error { background: rgba(225, 112, 85, 0.2); color: #e17055; }
        .btn-reset { background: linear-gradient(135deg, #e17055, #fd79a8); margin-top: 10px; }
    </style>
</head>
<body>
    <div class="container">
        <h1>⚙️ WiFi配置</h1>
        <div id="statusDisplay" class="status"></div>
        <div class="form-group"><label>WiFi名称 (SSID)</label><input type="text" id="ssid" placeholder="输入WiFi名称"></div>
        <div class="form-group"><label>WiFi密码</label><input type="password" id="password" placeholder="输入WiFi密码"></div>
        <button onclick="saveConfig()">保存配置</button>
        <button class="btn-reset" onclick="resetConfig()">重置WiFi配置</button>
    </div>
    <script>
        function saveConfig() {
            var ssid = document.getElementById('ssid').value;
            var password = document.getElementById('password').value;
            if (!ssid) { showStatus('请输入WiFi名称', 'error'); return; }
            var xhr = new XMLHttpRequest();
            xhr.open('POST', '/config');
            xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
            xhr.onload = function() {
                if (xhr.status === 200) { showStatus('配置已保存，设备将重启', 'success'); setTimeout(() => window.location.reload(), 2000); }
                else showStatus('保存失败', 'error');
            };
            xhr.send('ssid=' + encodeURIComponent(ssid) + '&password=' + encodeURIComponent(password));
        }
        function resetConfig() {
            if (confirm('确定要重置WiFi配置吗？')) {
                var xhr = new XMLHttpRequest();
                xhr.open('POST', '/reset');
                xhr.onload = function() { showStatus('配置已重置', 'success'); };
                xhr.send();
            }
        }
        function showStatus(msg, type) {
            var el = document.getElementById('statusDisplay');
            el.textContent = msg;
            el.className = 'status ' + type;
        }
    </script>
</body>
</html>
)rawliteral";
}
