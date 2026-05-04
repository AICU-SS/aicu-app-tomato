#include "web_server.h"
#include <WebServer.h>
#include <ArduinoJson.h>
#include "state_machine.h"
#include <Arduino.h>  // 必须包含这个！


extern WebServer server;

WebServer server(80);

const char MAIN_PAGE[] PROGMEM = R"rawliteral(
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>🍅 番茄灯</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#111;color:#fff;font-family:Arial;padding:20px}
.box{max-width:400px;margin:0 auto;background:#222;padding:25px;border-radius:16px}
h1{text-align:center;margin-bottom:10px}
.status{text-align:center;font-size:20px;margin:10px 0}
.time{text-align:center;font-size:48px;color:#0f0;margin:20px 0}
button{
  width:100%;padding:16px;background:#0a0;color:#fff;
  border:none;border-radius:12px;font-size:18px
}
button:disabled{background:#444}
</style>
</head>
<body>
<div class="box">
  <h1>🍅 番茄灯</h1>
  <div class="status" id="state">待机</div>
  <div class="time" id="timer">25:00</div>
  <button onclick="start()" id="btn">开始专注</button>
</div>
<script>
function sync(){
  fetch("/api/status").then(r=>r.json()).then(d=>{
    let t=d.remaining
    let m=Math.floor(t/60000)
    let s=Math.floor((t%60000)/1000)
    document.getElementById("timer").innerText=
      m.toString().padStart(2,0)+":"+s.toString().padStart(2,0)
    let txt="待机"
    if(d.state==1||d.state==2)txt="专注中"
    if(d.state==3||d.state==4)txt="休息中"
    if(d.state==5)txt="即将结束"
    document.getElementById("state").innerText=txt
    document.getElementById("btn").disabled=d.running
  })
}
function start(){fetch("/api/start").then(sync)}
setInterval(sync,1000)
window.onload=sync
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

void handle_start() {
  if (is_running) {
    server.send(403);
    return;
  }
  state_set(1);
  server.send(200);
}

void web_init() {
  server.on("/", handle_root);
  server.on("/api/status", handle_status);
  server.on("/api/start", handle_start);
  server.begin();
}

void web_handle() {
  server.handleClient();
}