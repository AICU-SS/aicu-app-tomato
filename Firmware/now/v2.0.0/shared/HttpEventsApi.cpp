// HttpEventsApi.cpp — HTTP 对账接口实现

#include "HttpEventsApi.h"
#include <ArduinoJson.h>  // 需 platformio 或 Arduino IDE 安装 ArduinoJson@^7

namespace AICU {

static constexpr uint16_t RECONCILE_BUF_SIZE = 64;  // 每次对账最多 64 条

HttpEventsApi::HttpEventsApi(EventSeal& seal, ConfigManager& config)
    : _server(HTTP_PORT)
    , _seal(seal)
    , _config(config) {}

void HttpEventsApi::_serializeEvent(const aicu_evt_record_t& evt, String& out) {
    // {"event":16,"source":3,"intensity":0.85,"device_ts":12345678,"sealed":true,"hash":"..."}
    char hash_hex[65];
    for (int i = 0; i < 32; i++) sprintf(hash_hex + i*2, "%02x", evt.hash[i]);
    hash_hex[64] = 0;

    out += "{";
    out += "\"event\":" + String((int)evt.event) + ",";
    out += "\"source\":" + String((int)evt.source) + ",";
    out += "\"intensity\":" + String(evt.intensity, 3) + ",";
    out += "\"device_ts\":" + String((unsigned long)evt.device_ts) + ",";
    out += "\"sealed\":" + String(evt.sealed ? "true" : "false") + ",";
    out += "\"hash\":\"" + String(hash_hex) + "\"";
    out += "}";
}

void HttpEventsApi::begin() {
    // 路由注册
    _server.on("/api/aicu/events",   HTTP_GET,  [this](){ _handleGetEvents(); });
    _server.on("/api/aicu/cmd",      HTTP_POST, [this](){ _handlePostCmd(); });
    _server.on("/ping",              HTTP_GET,  [this](){ _handlePing(); });
    _server.onNotFound([this](){ _handleNotFound(); });

    _server.begin();
    Serial.printf("[HttpEventsApi] server started on port %d\n", HTTP_PORT);
    Serial.println("[HttpEventsApi] routes: /api/aicu/events [GET], /api/aicu/cmd [POST], /ping [GET]");
}

void HttpEventsApi::loop() {
    _server.handleClient();
}

void HttpEventsApi::_handleGetEvents() {
    uint32_t since_ts = 0;
    if (_server.hasArg("since")) {
        since_ts = (uint32_t)_server.arg("since").toInt();
    }

    aicu_evt_record_t buf[RECONCILE_BUF_SIZE];
    uint16_t count = _seal.reconcile(since_ts, buf, RECONCILE_BUF_SIZE);

    // 序列化 JSON
    String json = "{\"events\":[";
    for (uint16_t i = 0; i < count; i++) {
        if (i > 0) json += ",";
        _serializeEvent(buf[i], json);
    }
    json += "],";
    json += "\"sealed_count\":" + String((unsigned long)_seal.sealedCount()) + ",";
    json += "\"device_ts\":" + String((unsigned long)_seal.latestDeviceTs());
    json += "}";

    _server.send(200, "application/json", json);
}

bool HttpEventsApi::_parseCmd(const String& body, aicu_cmd_t& cmd, String& err) {
    // 简化：先用字符串匹配做指令路由，避免 JSON 库引入的解析成本
    // 生产环境可以用 ArduinoJson，但先跑通流程

    if (body.length() < 2) { err = "empty body"; return false; }

    // 提取 cmd 类型
    if (body.indexOf("SET_MODE") >= 0 || body.indexOf("0x01") >= 0 || body.indexOf("\"cmd\":1") >= 0) {
        cmd = CMD_SET_MODE; return true;
    }
    if (body.indexOf("SET_THRESHOLD") >= 0 || body.indexOf("0x02") >= 0 || body.indexOf("\"cmd\":2") >= 0) {
        cmd = CMD_SET_THRESHOLD; return true;
    }
    if (body.indexOf("ARM") >= 0 || body.indexOf("0x03") >= 0 || body.indexOf("\"cmd\":3") >= 0) {
        cmd = CMD_ARM; return true;
    }
    if (body.indexOf("DISARM") >= 0 || body.indexOf("0x04") >= 0 || body.indexOf("\"cmd\":4") >= 0) {
        cmd = CMD_DISARM; return true;
    }
    if (body.indexOf("PING") >= 0 || body.indexOf("0x05") >= 0 || body.indexOf("\"cmd\":5") >= 0) {
        cmd = CMD_PING; return true;
    }

    err = "unknown cmd";
    return false;
}

void HttpEventsApi::_handlePostCmd() {
    if (!_server.hasArg("plain")) {
        _server.send(400, "application/json", "{\"error\":\"no body\"}");
        return;
    }

    String body = _server.arg("plain");
    aicu_cmd_t cmd;
    String err;

    if (!_parseCmd(body, cmd, err)) {
        _server.send(400, "application/json", "{\"error\":\"" + err + "\"}");
        return;
    }

    // 执行指令（调用 ConfigManager）
    // 简化：先做字符串解析
    switch (cmd) {
        case CMD_SET_MODE: {
            // 解析: {"cmd":1, "mode":1, "duration_sec":1500, "threshold":0.8}
            int mode = 0, dur = 0; float thresh = 0.8f;
            sscanf(body.c_str(), "%*[^0-9]%d%*[^0-9]%d", &mode, &dur);
            sscanf(body.c_str(), "%*[^0-9.]%*d[^.]%.2f", &thresh);
            _config.setMode(mode, dur, thresh);
            break;
        }
        case CMD_SET_THRESHOLD: {
            int src = 0; float thresh = 0.8f;
            sscanf(body.c_str(), "%*[^0-9]%d%*[^0-9.]%.2f", &src, &thresh);
            _config.setThreshold((aicu_source_t)src, thresh);
            break;
        }
        case CMD_ARM:    _config.arm(); break;
        case CMD_DISARM: _config.disarm(); break;
        case CMD_PING: /* 后面 DeviceClock 要暴露 device_ts */ break;
    }

    // 回包（简化：直接返回 cmd ack）
    String ack = "{\"ok\":true,\"cmd\":" + String((int)cmd) +
                 ",\"device_ts\":" + String((unsigned long)_seal.latestDeviceTs()) + "}";
    _server.send(200, "application/json", ack);
}

void HttpEventsApi::_handlePing() {
    String resp = "{\"device_ts\":" + String((unsigned long)_seal.latestDeviceTs()) + "}";
    _server.send(200, "application/json", resp);
}

void HttpEventsApi::_handleNotFound() {
    _server.send(404, "text/plain", "AICU-SS Firmware v2.0.0 (Level 1 C6). "
                                    "API: /api/aicu/events [GET], /api/aicu/cmd [POST], /ping [GET]");
}

} // namespace AICU
