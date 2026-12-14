// HttpEventsApi.h — HTTP 对账接口（重构版，纯 handler 逻辑）
//
// 🔑 公版 vs 专属：HttpEventsApi 只负责"业务逻辑 + JSON 序列化"，
//    不负责 HTTP 服务器注册（WebServer / Linux socket / mock 在 c6/main.ino）
//
//   shared/HttpEventsApi — 纯 handler 函数 + JSON 序列化（公版，跨平台）
//   c6/main.ino          — WebServer 路由注册（平台专属）
//
// 用法（在 WebServer 回调里）：
//   WebServer.on("/api/aicu/events", HTTP_GET, [](){
//       char buf[4096];
//       int len = HttpEventsApi::handleGetEvents(&seal, &config, buf, sizeof(buf));
//       WebServer.send(200, "application/json", buf, len);
//   });

#pragma once

#include <stdint.h>
#include <stddef.h>
#include "../../../aicu-ss/specs/aicu_bus_protocol.h"
#include "EventSeal.h"
#include "ConfigManager.h"

namespace AICU {

class HttpEventsApi {
public:
    // ========== 纯 handler 函数（不依赖任何 HTTP 库）==========
    // 返回写入 buffer 的字节数，buffer 必须足够大（建议 4KB）
    static int handleGetEvents(EventSeal* seal, ConfigManager* config,
                               uint32_t since_ts, char* buf, size_t buf_size);

    // POST /api/aicu/cmd — body_len 为 0 表示空 body
    static int handlePostCmd(EventSeal* seal, ConfigManager* config,
                             const char* body, size_t body_len,
                             char* buf, size_t buf_size);

    // GET /ping — 返回 {"device_ts":...}
    static int handlePing(EventSeal* seal, ConfigManager* config,
                          char* buf, size_t buf_size);

    // 404 提示
    static int handleNotFound(char* buf, size_t buf_size);

private:
    static constexpr uint16_t RECONCILE_BUF_SIZE = 64;

    // aicu_evt_record_t → JSON 对象字符串（写入 out，返回写入字节数）
    static int _serializeEvent(const aicu_evt_record_t& evt, char* out, size_t out_size);

    // body → aicu_cmd_t
    static bool _parseCmd(const char* body, size_t body_len, aicu_cmd_t& cmd);
};

} // namespace AICU
