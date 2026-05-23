#include "WebContent.h"

namespace WebContent {
    const char* htmlHeader = R"rawliteral(
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>Tomato Light v0.2.0</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        :root {
            --focus-color: #00b894;
            --break-color: #fdcb6e;
            --alert-color: #e17055;
            --bg-color: #0a0e14;
            --text-color: #ffffff;
        }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            background-color: var(--bg-color);
            color: var(--text-color);
            min-height: 100vh;
            padding: 20px;
        }
        .container { max-width: 600px; margin: 0 auto; }
        h1 {
            font-size: 2.5em;
            font-weight: 800;
            margin-bottom: 20px;
            background: linear-gradient(135deg, var(--focus-color), #3498db);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }
        .status-panel {
            background: rgba(255,255,255,0.05);
            border-radius: 15px;
            padding: 20px;
            margin-bottom: 20px;
        }
        .status-item {
            display: flex;
            justify-content: space-between;
            padding: 12px 0;
            border-bottom: 1px solid rgba(255,255,255,0.1);
        }
        .status-item:last-child { border-bottom: none; }
        .status-label { color: #a0aec0; }
        .status-value { font-weight: 600; color: var(--focus-color); }
        .status-value.warning { color: var(--break-color); }
        .breathing-circle {
            width: 200px;
            height: 200px;
            border-radius: 50%;
            background: radial-gradient(circle, rgba(0, 184, 148, 0.4) 0%, rgba(0, 184, 148, 0) 70%);
            animation: breathing 3s ease-in-out infinite;
            margin: 30px auto;
        }
        @keyframes breathing {
            0%, 100% { transform: scale(0.8); opacity: 0.4; }
            50% { transform: scale(1.2); opacity: 0.8; }
        }
        .sensor-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 15px;
            margin-top: 20px;
        }
        .sensor-card {
            background: rgba(255,255,255,0.05);
            border-radius: 10px;
            padding: 15px;
            text-align: center;
        }
        .sensor-value { font-size: 1.8em; font-weight: 700; color: var(--focus-color); }
        .sensor-label { font-size: 0.85em; color: #a0aec0; margin-top: 5px; }
        .motion-indicator {
            display: inline-block;
            width: 12px;
            height: 12px;
            border-radius: 50%;
            background: #666;
        }
        .motion-indicator.active { background: var(--focus-color); }
        .config-link {
            display: block;
            text-align: center;
            margin-top: 30px;
            color: var(--focus-color);
            text-decoration: none;
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>Tomato Light v0.2.0</h1>
        <div class="breathing-circle"></div>
        <div class="status-panel">
            <div class="status-item">
                <span class="status-label">IP地址</span>
                <span class="status-value" id="ip">-</span>
            </div>
            <div class="status-item">
                <span class="status-label">WiFi信号</span>
                <span class="status-value" id="rssi">-</span>
            </div>
            <div class="status-item">
                <span class="status-label">运行时间</span>
                <span class="status-value" id="uptime">-</span>
            </div>
        </div>
        <div class="sensor-grid">
            <div class="sensor-card">
                <div class="sensor-value" id="temp">--</div>
                <div class="sensor-label">温度 (C)</div>
            </div>
            <div class="sensor-card">
                <div class="sensor-value" id="humidity">--</div>
                <div class="sensor-label">湿度 (%)</div>
            </div>
            <div class="sensor-card">
                <div class="sensor-value">
                    <span class="motion-indicator" id="motion"></span>
                </div>
                <div class="sensor-label">人体感应</div>
            </div>
        </div>
        <a href="/config" class="config-link">WiFi配置</a>
    </div>
    <script>
        function updateData() {
            fetch('/api/status')
                .then(r => r.json())
                .then(data => {
                    document.getElementById('ip').textContent = data.ip || '-';
                    document.getElementById('rssi').textContent = data.rssi ? data.rssi + ' dBm' : '-';
                    document.getElementById('uptime').textContent = data.uptime || '-';
                    document.getElementById('temp').textContent = data.temperature || '--';
                    document.getElementById('humidity').textContent = data.humidity || '--';
                    document.getElementById('motion').className = 'motion-indicator' + (data.motion ? ' active' : '');
                });
        }
        setInterval(updateData, 2000);
        window.onload = updateData;
    </script>
</body>
</html>
)rawliteral";

    const char* htmlFooter = "";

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
        h1 { text-align: center; margin-bottom: 30px; }
        .form-group { margin-bottom: 20px; }
        label { display: block; margin-bottom: 8px; font-weight: 600; }
        input { width: 100%; padding: 12px 15px; border: none; border-radius: 10px; background: rgba(255,255,255,0.1); color: white; font-size: 1em; outline: none; }
        input:focus { background: rgba(255,255,255,0.2); }
        button { width: 100%; padding: 15px; border: none; border-radius: 10px; background: linear-gradient(135deg, #00b894, #1dd1a1); color: white; font-size: 1.1em; font-weight: 700; cursor: pointer; margin-top: 10px; }
        button:hover { transform: translateY(-2px); }
        .btn-reset { background: linear-gradient(135deg, #e17055, #fd79a8); }
    </style>
</head>
<body>
    <div class="container">
        <h1>WiFi配置</h1>
        <div class="form-group"><label>WiFi名称</label><input type="text" id="ssid" placeholder="输入WiFi名称"></div>
        <div class="form-group"><label>WiFi密码</label><input type="password" id="password" placeholder="输入WiFi密码"></div>
        <button onclick="saveConfig()">保存配置</button>
        <button class="btn-reset" onclick="resetConfig()">重置WiFi</button>
    </div>
    <script>
        function saveConfig() {
            var ssid = document.getElementById('ssid').value;
            var password = document.getElementById('password').value;
            if (!ssid) { alert('请输入WiFi名称'); return; }
            var xhr = new XMLHttpRequest();
            xhr.open('POST', '/config');
            xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
            xhr.onload = function() { alert('配置已保存，设备将重启'); };
            xhr.send('ssid=' + encodeURIComponent(ssid) + '&password=' + encodeURIComponent(password));
        }
        function resetConfig() {
            if (confirm('确定要重置WiFi配置吗？')) {
                var xhr = new XMLHttpRequest();
                xhr.open('POST', '/reset');
                xhr.onload = function() { alert('配置已重置'); };
                xhr.send();
            }
        }
    </script>
</body>
</html>
)rawliteral";
}
