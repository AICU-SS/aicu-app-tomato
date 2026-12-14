// HttpEventsApi.h — AICU-SS v2.0.0 HTTP 对账接口
// 定位：提供 GET /api/aicu/events?since=<device_ts> 的只读接口
// 设计：Arduino WebServer 路由，把 EventSeal.reconcile() 的结果序列化成 JSON
// 硬约束：HTTP 是慢系统，不阻塞快系统

#pragma once

#include <Arduino.h>
#include <WebServer.h>
#include "../c6/config.h"
#include "../../../aicu-ss/specs/aicu_bus_protocol.h"
#include "EventSeal.h"
#include "ConfigManager.h"

namespace AICU {

class HttpEventsApi {
public:
    HttpEventsApi(EventSeal& seal, ConfigManager& config);

    // 初始化 WebServer + 路由注册
    void begin();

    // 慢系统 loop() 里调用
    void loop();

private:
    WebServer   _server;
    EventSeal&  _seal;
    ConfigManager& _config;

    // 路由处理
    void _handleGetEvents();   // GET /api/aicu/events?since=<ts>
    void _handlePostCmd();     // POST /api/aicu/cmd  {cmd, payload}
    void _handlePing();        // GET /ping
    void _handleNotFound();

    // JSON 序列化（aicu_evt_record_t → JSON 对象字符串）
    static void _serializeEvent(const aicu_evt_record_t& evt, String& out);

    // JSON payload 解析（下行指令）
    bool _parseCmd(const String& body, aicu_cmd_t& cmd, String& err);
};

} // namespace AICU
