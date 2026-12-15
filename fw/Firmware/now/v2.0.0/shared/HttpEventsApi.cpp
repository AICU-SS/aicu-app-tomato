// HttpEventsApi.cpp — 纯 HTTP handler 逻辑（不依赖 WebServer）

#include "HttpEventsApi.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace AICU {

int HttpEventsApi::_serializeEvent(const aicu_evt_record_t& evt, char* out, size_t out_size) {
    char hash_hex[65];
    for (int i = 0; i < 32; i++) snprintf(hash_hex + i*2, 3, "%02x", evt.hash[i]);
    hash_hex[64] = 0;
    return snprintf(out, out_size,
        "{\"event\":%u,\"source\":%u,\"intensity\":%.3f,"
        "\"device_ts\":%lu,\"sealed\":%s,\"hash\":\"%s\"}",
        (unsigned)evt.event, (unsigned)evt.source,
        evt.intensity, (unsigned long)evt.device_ts,
        evt.sealed ? "true" : "false", hash_hex);
}

// 精确 token 匹配：命中位置的前后不得紧邻标识符字符。
// 没有这一步，"DISARM" 会同时命中 "ARM"、"ALARM" 会命中 "ARM"，
// 而 "cmd":12 会命中 "cmd":1 —— 停用被解析成启用这类事故都出在这里。
static bool _hasToken(const char* hay, const char* tok) {
    const size_t tl = strlen(tok);
    const char* p = hay;
    while ((p = strstr(p, tok)) != nullptr) {
        const char before = (p == hay) ? '\0' : p[-1];
        const char after  = p[tl];
        const bool okb = !((before >= 'a' && before <= 'z') || (before >= 'A' && before <= 'Z') ||
                           (before >= '0' && before <= '9') || before == '_');
        const bool oka = !((after  >= 'a' && after  <= 'z') || (after  >= 'A' && after  <= 'Z') ||
                           (after  >= '0' && after  <= '9') || after  == '_');
        if (okb && oka) return true;
        p += tl;
    }
    return false;
}

bool HttpEventsApi::_parseCmd(const char* body, size_t body_len, aicu_cmd_t& cmd) {
    if (body_len < 2) return false;
    // 简化字符串匹配（避免 JSON 库开销），但匹配必须无子串歧义：
    //   1) 数字形式最精确，优先解析（"cmd":N 与 0x0N）
    //   2) 字符串名从长到短，且一律走 _hasToken 做 token 边界检查
    // 历史缺陷（2026-12-15 修）：旧版裸用 strstr 且把 "ARM" 排在 "DISARM" 之前，
    // "DISARM" 含子串 "ARM"，于是停用被解析成启用——物理反射该关反而开。
    // 数字形式 {"cmd":4} 不经过 ARM 分支，所以既有测试测不出，回归用例改用字符串形式。
    // 回归：sim/tests/test_api.cpp「REGRESSION: 字符串 DISARM 解析为 DISARM，绝不落到 ARM」。
    const char* b = body;

    // 1) 数字形式（首选，无歧义）
    if (_hasToken(b, "\"cmd\":1") || _hasToken(b, "0x01")) { cmd = CMD_SET_MODE;      return true; }
    if (_hasToken(b, "\"cmd\":2") || _hasToken(b, "0x02")) { cmd = CMD_SET_THRESHOLD; return true; }
    if (_hasToken(b, "\"cmd\":3") || _hasToken(b, "0x03")) { cmd = CMD_ARM;           return true; }
    if (_hasToken(b, "\"cmd\":4") || _hasToken(b, "0x04")) { cmd = CMD_DISARM;        return true; }
    if (_hasToken(b, "\"cmd\":5") || _hasToken(b, "0x05")) { cmd = CMD_PING;          return true; }

    // 2) 字符串名（长名先匹配；靠 _hasToken 保证 "ARM" 不会吃掉 "DISARM"）
    if (_hasToken(b, "SET_THRESHOLD")) { cmd = CMD_SET_THRESHOLD; return true; }
    if (_hasToken(b, "SET_MODE"))      { cmd = CMD_SET_MODE;      return true; }
    if (_hasToken(b, "DISARM"))        { cmd = CMD_DISARM;        return true; }
    if (_hasToken(b, "ARM"))           { cmd = CMD_ARM;           return true; }
    if (_hasToken(b, "PING"))          { cmd = CMD_PING;          return true; }

    return false;
}

int HttpEventsApi::handleGetEvents(EventSeal* seal, ConfigManager* config,
                                   uint32_t since_ts, char* buf, size_t buf_size) {
    aicu_evt_record_t events[RECONCILE_BUF_SIZE];
    uint16_t count = seal->reconcile(since_ts, events, RECONCILE_BUF_SIZE);

    int written = snprintf(buf, buf_size, "{\"events\":[");
    for (uint16_t i = 0; i < count && written > 0; i++) {
        if (i > 0) written += snprintf(buf + written, buf_size - written, ",");
        written += _serializeEvent(events[i], buf + written, buf_size - written);
    }
    written += snprintf(buf + written, buf_size - written,
        "],\"sealed_count\":%lu,\"device_ts\":%lu}",
        (unsigned long)seal->sealedCount(),
        (unsigned long)seal->latestDeviceTs());
    return written;
}

int HttpEventsApi::handlePostCmd(EventSeal* seal, ConfigManager* config,
                                 const char* body, size_t body_len,
                                 char* buf, size_t buf_size) {
    if (body_len == 0) return snprintf(buf, buf_size, "{\"error\":\"no body\"}");

    aicu_cmd_t cmd;
    if (!_parseCmd(body, body_len, cmd)) {
        return snprintf(buf, buf_size, "{\"error\":\"unknown cmd\"}");
    }

    // 执行指令
    switch (cmd) {
        case CMD_SET_MODE: {
            int mode = 0, dur = 0; float thresh = 0.8f;
            // 简化字符串解析（不是生产级 JSON）
            const char* p;
            if ((p = strstr(body, "\"mode\":")) || (p = strstr(body, "mode="))) {
                mode = atoi(strchr(p, ':') ? strchr(p, ':')+1 : strchr(p, '=')+1);
            }
            if ((p = strstr(body, "\"duration_sec\":")) || (p = strstr(body, "\"duration\":"))) {
                dur  = atoi(strchr(p, ':')+1);
            }
            if ((p = strstr(body, "\"threshold\":")) || (p = strstr(body, "\"thresh\":"))) {
                thresh = atof(strchr(p, ':')+1);
            }
            config->setMode((uint8_t)mode, (uint32_t)dur, thresh);
            break;
        }
        case CMD_SET_THRESHOLD: {
            int src = 0; float thresh = 0.8f;
            const char* p;
            if ((p = strstr(body, "\"source\":")) || (p = strstr(body, "src="))) {
                src = atoi(strchr(p, ':')+1);
            }
            if ((p = strstr(body, "\"threshold\":"))) {
                thresh = atof(strchr(p, ':')+1);
            }
            config->setThreshold((aicu_source_t)src, thresh);
            break;
        }
        case CMD_ARM:    config->arm();    break;
        case CMD_DISARM: config->disarm(); break;
        case CMD_PING:   break;
    }

    return snprintf(buf, buf_size,
        "{\"ok\":true,\"cmd\":%u,\"device_ts\":%lu}",
        (unsigned)cmd, (unsigned long)seal->latestDeviceTs());
}

int HttpEventsApi::handlePing(EventSeal* seal, ConfigManager* config,
                              char* buf, size_t buf_size) {
    return snprintf(buf, buf_size,
        "{\"device_ts\":%lu,\"armed\":%s}",
        (unsigned long)seal->latestDeviceTs(),
        config->isArmed() ? "true" : "false");
}

int HttpEventsApi::handleNotFound(char* buf, size_t buf_size) {
    return snprintf(buf, buf_size,
        "AICU-SS Firmware v2.0.0 (Level 1 C6). "
        "API: /api/aicu/events [GET], /api/aicu/cmd [POST], /ping [GET]");
}

} // namespace AICU
