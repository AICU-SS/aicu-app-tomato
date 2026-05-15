#include "tomato_web.h"
#include "esp_log.h"
#include "esp_http_server.h"
#include "tomato_state.h"
#include "tomato_light.h"

static const char *TAG = "tomato_web";

static httpd_handle_t server = NULL;

const char MAIN_PAGE[] = 
"<!DOCTYPE html>\n"
"<html lang=\"zh-CN\">\n"
"<head>\n"
"<meta charset=\"utf-8\">\n"
"<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no\">\n"
"<title>🍅 沉浸式番茄专注</title>\n"
"<style>\n"
"* { margin: 0; padding: 0; box-sizing: border-box; -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; }\n"
":root { --focus-color: #00b894; --break-color: #fdcb6e; --alert-color: #e17055; --idle-color: #0a0e14; --text-color: #ffffff; }\n"
"body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', sans-serif; height: 100vh; width: 100vw; overflow: hidden; position: relative; background-color: var(--idle-color); color: var(--text-color); transition: background-color 1s cubic-bezier(0.4, 0, 0.2, 1); }\n"
".init-container { position: absolute; top: 0; left: 0; width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: 100; background: rgba(10, 14, 20, 0.95); }\n"
".init-content { text-align: center; padding: 40px; max-width: 600px; }\n"
"h1 { font-size: 3.5em; font-weight: 800; margin-bottom: 20px; background: linear-gradient(135deg, var(--focus-color), #3498db); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }\n"
".subtitle { font-size: 1.2em; color: #a0aec0; margin-bottom: 40px; line-height: 1.6; }\n"
".feature-list { text-align: left; margin: 30px 0; padding: 20px; background: rgba(255,255,255,0.05); border-radius: 15px; }\n"
".feature-item { margin: 15px 0; color: #cbd5e0; display: flex; align-items: center; }\n"
".feature-item::before { content: \"✓\"; color: var(--focus-color); margin-right: 10px; font-weight: bold; }\n"
".btn { border: none; border-radius: 20px; padding: 25px 50px; font-size: 1.5em; font-weight: 700; cursor: pointer; transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); text-align: center; position: relative; overflow: hidden; min-width: 300px; margin: 20px 0; }\n"
".btn.primary { background: linear-gradient(135deg, var(--focus-color), #1dd1a1); color: white; box-shadow: 0 20px 40px rgba(0,184,148,0.3); }\n"
".btn.primary:hover { transform: translateY(-5px); box-shadow: 0 25px 50px rgba(0,184,148,0.4); }\n"
".focus-container { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 50; display: none; }\n"
".focus-canvas { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 1; }\n"
".timer-overlay { position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%); z-index: 2; text-align: center; }\n"
".timer-display { font-size: 6em; font-weight: 900; font-family: 'JetBrains Mono', 'Cascadia Code', 'Courier New', monospace; letter-spacing: 4px; text-shadow: 0 0 40px rgba(255,255,255,0.3); margin-bottom: 20px; }\n"
".status-text { font-size: 2.5em; font-weight: 700; letter-spacing: 2px; }\n"
".alert-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background-color: var(--alert-color); z-index: 1000; opacity: 0; pointer-events: none; transition: opacity 0.3s ease; }\n"
".alert-overlay.active { opacity: 0.8; }\n"
".disturb-count { position: absolute; top: 40px; right: 40px; font-size: 1.2em; color: rgba(255,255,255,0.8); z-index: 3; }\n"
".break-container { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background-color: var(--break-color); z-index: 40; display: none; flex-direction: column; align-items: center; justify-content: center; }\n"
".break-content { text-align: center; padding: 40px; }\n"
".break-timer { font-size: 5em; font-weight: 900; font-family: 'JetBrains Mono', 'Cascadia Code', 'Courier New', monospace; letter-spacing: 4px; margin: 30px 0; color: rgba(0,0,0,0.8); }\n"
".break-message { font-size: 2em; color: rgba(0,0,0,0.7); max-width: 600px; line-height: 1.5; }\n"
"@media (max-width: 768px) { h1 { font-size: 2.5em; } .btn { padding: 20px 40px; font-size: 1.3em; min-width: 250px; } .timer-display { font-size: 4.5em; } .status-text { font-size: 2em; } .break-timer { font-size: 4em; } .break-message { font-size: 1.5em; } }\n"
"@media (max-width: 480px) { h1 { font-size: 2em; } .btn { padding: 18px 35px; font-size: 1.2em; min-width: 220px; } .timer-display { font-size: 3.5em; } .status-text { font-size: 1.8em; } .break-timer { font-size: 3.5em; } .break-message { font-size: 1.3em; } }\n"
"</style>\n"
"</head>\n"
"<body>\n"
"<div class=\"init-container\" id=\"initContainer\">\n"
"<div class=\"init-content\">\n"
"<h1>🍅 沉浸式番茄专注</h1>\n"
"<div class=\"subtitle\">全屏沉浸式工作体验，屏蔽一切干扰，专注25分钟</div>\n"
"<div class=\"feature-list\">\n"
"<div class=\"feature-item\">启动后隐藏所有界面元素，只保留纯色背景</div>\n"
"<div class=\"feature-item\">背景呼吸灯效果，营造专注氛围</div>\n"
"<div class=\"feature-item\">触摸屏幕视为干扰，短暂显示警告</div>\n"
"<div class=\"feature-item\">25分钟专注 + 5分钟休整的完整周期</div>\n"
"<div class=\"feature-item\">休整期自动切换为舒缓的黄色背景</div>\n"
"</div>\n"
"<button class=\"btn primary\" id=\"startBtn\">开始专注 (25+5分钟)</button>\n"
"</div>\n"
"</div>\n"
"<div class=\"focus-container\" id=\"focusContainer\">\n"
"<canvas class=\"focus-canvas\" id=\"focusCanvas\"></canvas>\n"
"<div class=\"timer-overlay\">\n"
"<div class=\"timer-display\" id=\"focusTimer\">25:00</div>\n"
"<div class=\"status-text\" id=\"focusStatus\">专注中</div>\n"
"</div>\n"
"<div class=\"disturb-count\" id=\"disturbCount\">干扰: 0次</div>\n"
"<div class=\"alert-overlay\" id=\"alertOverlay\"></div>\n"
"</div>\n"
"<div class=\"break-container\" id=\"breakContainer\">\n"
"<div class=\"break-content\">\n"
"<h2 style=\"color: rgba(0,0,0,0.8); font-size: 3em;\">🔄 休息时间</h2>\n"
"<div class=\"break-timer\" id=\"breakTimer\">5:00</div>\n"
"<div class=\"break-message\">专注25分钟已完成！请放松5分钟<br>起身走走、喝点水、看看远方</div>\n"
"</div>\n"
"</div>\n"
"<script>\n"
"const STATE={IDLE:0,DEMO:1,FOCUS:2,WARNING_FOCUS:3,BREAK:4,WARNING_BREAK:5,FLASHING:6};\n"
"let localState=STATE.IDLE;let disturbCount=0;let timerInterval=null;let canvas=null;let ctx=null;let animationId=null;let lastTouchTime=0;const TOUCH_COOLDOWN=2000;const POLL_INTERVAL=1000;\n"
"const initContainer=document.getElementById('initContainer');const focusContainer=document.getElementById('focusContainer');const breakContainer=document.getElementById('breakContainer');\n"
"const focusTimer=document.getElementById('focusTimer');const breakTimer=document.getElementById('breakTimer');const focusStatus=document.getElementById('focusStatus');\n"
"const disturbCountEl=document.getElementById('disturbCount');const alertOverlay=document.getElementById('alertOverlay');const startBtn=document.getElementById('startBtn');\n"
"function initCanvas(){canvas=document.getElementById('focusCanvas');ctx=canvas.getContext('2d');const dpr=window.devicePixelRatio||1;const rect=canvas.getBoundingClientRect();canvas.width=rect.width*dpr;canvas.height=rect.height*dpr;canvas.style.width=rect.width+'px';canvas.style.height=rect.height+'px';ctx.scale(dpr,dpr);}\n"
"function createBreathingEffect(){if(canvas===null)return;const width=canvas.width/(window.devicePixelRatio||1);const height=canvas.height/(window.devicePixelRatio||1);const centerX=width/2;const centerY=height/2;const maxRadius=Math.sqrt(centerX*centerX+centerY*centerY);let time=0;function animate(){if(localState!==STATE.FOCUS&&localState!==STATE.WARNING_FOCUS)return;ctx.clearRect(0,0,width,height);const breathingSpeed=0.002;const pulse=0.3+0.7*(0.5+0.5*Math.sin(time*breathingSpeed));const gradient=ctx.createRadialGradient(centerX,centerY,0,centerX,centerY,maxRadius*pulse);const colorStart='rgba(0, 184, 148, 0.9)';const colorEnd='rgba(0, 184, 148, 0)';gradient.addColorStop(0,colorStart);gradient.addColorStop(1,colorEnd);ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);time+=16;animationId=requestAnimationFrame(animate);}animate();}\n"
"function showNotification(message,duration=3000){const notification=document.createElement('div');notification.textContent=message;notification.style.cssText='position:fixed;top:20px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.9);color:white;padding:15px 30px;border-radius:10px;font-size:1.1em;z-index:2000;opacity:0;transition:opacity 0.3s ease;';document.body.appendChild(notification);setTimeout(()=>{notification.style.opacity='1';},10);setTimeout(()=>{notification.style.opacity='0';setTimeout(()=>{document.body.removeChild(notification);},300);},duration);}\n"
"function syncUIFromHardware(data){const hwState=data.state;const remaining=data.remaining;const isFocusPhase=data.isFocusPhase;const isBreakPhase=data.isBreakPhase;const minutes=Math.floor(remaining/60000);const seconds=Math.floor((remaining%60000)/1000);const timeStr=minutes.toString().padStart(2,'0')+':'+seconds.toString().padStart(2,'0');if(hwState!==localState){localState=hwState;if(isFocusPhase){focusTimer.textContent=timeStr;focusStatus.textContent=data.stateText;initContainer.style.display='none';focusContainer.style.display='block';breakContainer.style.display='none';initCanvas();createBreathingEffect();}else if(isBreakPhase){breakTimer.textContent=timeStr;initContainer.style.display='none';focusContainer.style.display='none';breakContainer.style.display='flex';document.body.style.backgroundColor='var(--break-color)';if(animationId)cancelAnimationFrame(animationId);}else{initContainer.style.display='flex';focusContainer.style.display='none';breakContainer.style.display='none';document.body.style.backgroundColor='var(--idle-color)';if(animationId)cancelAnimationFrame(animationId);}}else{if(isFocusPhase){focusTimer.textContent=timeStr;focusStatus.textContent=data.stateText;}else if(isBreakPhase){breakTimer.textContent=timeStr;}}}\n"
"async function syncStatus(){try{const res=await fetch('/api/status');if(!res.ok){console.error('Status fetch failed:',res.status);return;}const data=await res.json();syncUIFromHardware(data);}catch(e){console.error('Sync error:',e);}}\n"
"function startPolling(){if(timerInterval)clearInterval(timerInterval);timerInterval=setInterval(syncStatus,POLL_INTERVAL);}\n"
"async function startFocus(){try{const res=await fetch('/api/set?state=FOCUS',{method:'POST'});if(res.status===403){showNotification('⚠️ 番茄钟已在运行中');return;}await syncStatus();}catch(e){console.error('Start focus error:',e);}}\n"
"function handleDisturbance(){if(localState!==STATE.FOCUS&&localState!==STATE.WARNING_FOCUS)return;const now=Date.now();if(now-lastTouchTime<TOUCH_COOLDOWN)return;lastTouchTime=now;disturbCount++;alertOverlay.classList.add('active');setTimeout(()=>{alertOverlay.classList.remove('active');},1000);disturbCountEl.textContent='干扰: '+disturbCount+'次';fetch('/api/set?state=ALERT',{method:'POST'});showNotification('⚠️ 检测到干扰 ('+disturbCount+'次)');}\n"
"startBtn.addEventListener('click',startFocus);\n"
"document.addEventListener('touchstart',(e)=>{if(localState===STATE.FOCUS||localState===STATE.WARNING_FOCUS){handleDisturbance();e.preventDefault();}});\n"
"document.addEventListener('click',(e)=>{if((localState===STATE.FOCUS||localState===STATE.WARNING_FOCUS)&&e.target===document.body){handleDisturbance();}});\n"
"document.addEventListener('touchmove',(e)=>{if(localState===STATE.FOCUS||localState===STATE.WARNING_FOCUS){e.preventDefault();}},{passive:false});\n"
"document.addEventListener('contextmenu',(e)=>{if(localState===STATE.FOCUS||localState===STATE.WARNING_FOCUS){e.preventDefault();}});\n"
"window.addEventListener('resize',()=>{if(localState===STATE.FOCUS||localState===STATE.WARNING_FOCUS){initCanvas();}});\n"
"window.onload=async()=>{await syncStatus();startPolling();showNotification('点击\"开始专注\"按钮进入沉浸式工作模式');};\n"
"</script>\n"
"</body>\n"
"</html>";

static esp_err_t root_handler(httpd_req_t *req) {
    httpd_resp_set_type(req, "text/html; charset=utf-8");
    httpd_resp_send(req, MAIN_PAGE, HTTPD_RESP_USE_STRLEN);
    return ESP_OK;
}

static esp_err_t status_handler(httpd_req_t *req) {
    httpd_resp_set_type(req, "application/json");
    
    unsigned long remaining = tomato_state_remaining();
    char response[512];
    
    snprintf(response, sizeof(response), 
             "{\"state\":%d,\"stateText\":\"%s\",\"remaining\":%lu,\"remainingMinutes\":%lu,\"remainingSeconds\":%lu,\"running\":%s,\"isFocusPhase\":%s,\"isBreakPhase\":%s,\"version\":\"%s\"}",
             tomato_state_get(),
             tomato_state_text(tomato_state_get()),
             remaining,
             remaining / 60000,
             (remaining % 60000) / 1000,
             tomato_state_is_running() ? "true" : "false",
             tomato_state_is_focus_phase() ? "true" : "false",
             tomato_state_is_break_phase() ? "true" : "false",
             TOMATO_VERSION);
    
    httpd_resp_send(req, response, HTTPD_RESP_USE_STRLEN);
    return ESP_OK;
}

static esp_err_t set_handler(httpd_req_t *req) {
    char query_str[128] = {0};
    httpd_req_get_url_query_str(req, query_str, sizeof(query_str));
    
    char state_str[32] = {0};
    if (httpd_query_key_value(query_str, "state", state_str, sizeof(state_str)) != ESP_OK) {
        httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "缺少参数");
        return ESP_OK;
    }
    
    if (tomato_state_is_running()) {
        httpd_resp_send_err(req, HTTPD_403_FORBIDDEN, "已在运行中");
        return ESP_OK;
    }
    
    if (strcmp(state_str, "FOCUS") == 0) {
        tomato_light_set_demo_mode(true);
        tomato_state_set(TOMATO_STATE_DEMO_MODE);
    } else if (strcmp(state_str, "IDLE") == 0) {
        tomato_state_set(TOMATO_STATE_IDLE_OFF);
    } else if (strcmp(state_str, "BREAK") == 0) {
        tomato_state_set(TOMATO_STATE_YELLOW_BREAK);
    }
    
    httpd_resp_send(req, "OK", 2);
    return ESP_OK;
}

static const httpd_uri_t root_uri = {
    .uri = "/",
    .method = HTTP_GET,
    .handler = root_handler,
    .user_ctx = NULL
};

static const httpd_uri_t status_uri = {
    .uri = "/api/status",
    .method = HTTP_GET,
    .handler = status_handler,
    .user_ctx = NULL
};

static const httpd_uri_t set_uri = {
    .uri = "/api/set",
    .method = HTTP_POST,
    .handler = set_handler,
    .user_ctx = NULL
};

esp_err_t tomato_web_init(void) {
    httpd_config_t config = HTTPD_DEFAULT_CONFIG();
    config.server_port = TOMATO_WEB_PORT;
    
    if (httpd_start(&server, &config) != ESP_OK) {
        ESP_LOGE(TAG, "启动HTTP服务器失败");
        return ESP_FAIL;
    }
    
    httpd_register_uri_handler(server, &root_uri);
    httpd_register_uri_handler(server, &status_uri);
    httpd_register_uri_handler(server, &set_uri);
    
    ESP_LOGI(TAG, "Web服务器启动成功，端口: %d", TOMATO_WEB_PORT);
    return ESP_OK;
}

void tomato_web_handle_client(void) {
    if (server != NULL) {
        httpd_handle_req(server);
    }
}