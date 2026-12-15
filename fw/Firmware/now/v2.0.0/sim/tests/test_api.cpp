// test_api.cpp — sim 层断言测试：补 6 场景未覆盖的运行缺口
//
// 覆盖：
//   A. SHA-256 KAT v1 全 12 向量（含 55/56/63/64/65/119/120 分块边界）
//   B. HttpEventsApi 四个 handler 实际调用（GET/POST/PING/404）
//   C. ConfigManager 下行指令（SET_MODE / SET_THRESHOLD / ARM / DISARM）
//   D. DISTURBANCE 自然触发链（MockSensor MANUAL 持续 HIGH → RC 积分越阈 → 封印）
//
// 原则：只测 shared/ 公版逻辑 + sim 平台实现，零硬件零 ESP32 工具链。
// 编译/运行：见 sim/Makefile 的 `make test-api` 目标。

#include <cstdio>
#include <cstring>
#include <cstdlib>
#include <string>

#include "../shared/ISensor.h"
#include "../shared/EventSeal.h"
#include "../shared/ConfigManager.h"
#include "../shared/DeviceClock.h"
#include "../shared/RCIntegrator.h"
#include "../shared/HttpEventsApi.h"
#include "../stub_sha256.h"
#include "../MockStorage.h"
#include "../MockConfigStorage.h"
#include "../MockSensor.h"

using namespace AICU;

static int g_pass = 0, g_fail = 0;
#define CHECK(cond, msg) do { \
    if (cond) { g_pass++; } \
    else { printf("  FAIL: %s (line %d)\n", msg, __LINE__); g_fail++; } \
} while (0)

// ========== A. SHA-256 KAT v1 ==========
static void _hex(const uint8_t* bytes, size_t n, char* out) {
    static const char* h = "0123456789abcdef";
    for (size_t i = 0; i < n; i++) { out[i*2] = h[bytes[i] >> 4]; out[i*2+1] = h[bytes[i] & 15]; }
    out[n*2] = 0;
}
static void _sha256(const uint8_t* data, size_t len, uint8_t out[32]) {
    mbedtls_sha256_context ctx;
    mbedtls_sha256_init(&ctx);
    mbedtls_sha256_starts(&ctx, 0);
    mbedtls_sha256_update(&ctx, data, len);
    mbedtls_sha256_finish(&ctx, out);
    mbedtls_sha256_free(&ctx);
}
static void test_kat() {
    printf("\n[A] SHA-256 KAT v1（12 向量，含分块边界组）\n");
    struct V { const char* name; const char* input; size_t len; const char* expect; };
    static const V vs[] = {
        { "empty", "", 0, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" },
        { "abc", "abc", 3, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" },
        { "quickbrownfox", "The quick brown fox jumps over the lazy dog", 43,
          "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592" },
        { "aicu-ss", "AICU-SS", 7, "698b433814709e217672ef4a041cee5e498492aa5055a3eb904306b178e1b0b2" },
        { "len55", NULL, 55, "8963cc0afd622cc7574ac2011f93a3059b3d65548a77542a1559e3d202e6ab00" },
        { "len56", NULL, 56, "6ea719cefa4b31862035a7fa606b7cc3602f46231117d135cc7119b3c1412314" },
        { "len63", NULL, 63, "1b58d00f5b1fbd2a1884d666a2be33c2fa7463dff32cd60ef200c0f750a6b70f" },
        { "len64", NULL, 64, "d53eda7a637c99cc7fb566d96e9fa109bf15c478410a3f5eb4d4c4e26cd081f6" },
        { "len65", NULL, 65, "836203944f4c0280461ad73d31457c22ba19d1d99e232dc231000085899e00a2" },
        { "len119", NULL, 119, "17d2f0f7197a6612e311d141781f2b9539c4aef7affd729246c401890e000dde" },
        { "len120", NULL, 120, "a4f4256159ea6fb23b27eb8c5eb9cfb9083475985f355a85c78de8f2fef2b3ac" },
        { "len1000", NULL, 1000, "c2e686823489ced2017f6059b8b239318b6364f6dcd835d0a519105a1eadd6e4" },
    };
    for (const auto& v : vs) {
        std::string input;
        if (v.input) input = v.input;
        else input = std::string(v.len, 'A');
        uint8_t dg[32]; char hex[65];
        _sha256(reinterpret_cast<const uint8_t*>(input.data()), input.size(), dg);
        _hex(dg, 32, hex);
        bool ok = (strcmp(hex, v.expect) == 0);
        CHECK(ok, v.name);
        printf("  %-14s len=%-4zu %s\n", v.name, input.size(), ok ? "OK" : "FAIL");
    }
}

// ========== B + C. HttpEventsApi + ConfigManager ==========
static void test_handlers() {
    printf("\n[B] HttpEventsApi handler 实际调用\n");
    MockStorage store; store.begin();
    MockConfigStorage cfgStore; cfgStore.begin();
    EventSeal seal(&store); seal.begin();
    ConfigManager cfg(&cfgStore); cfg.begin();

    seal.sealHeartbeat(1000);
    seal.sealDisturbance(SRC_PIR, 0.75f, 2000);

    char buf[8192];

    // GET /api/aicu/events
    int n = HttpEventsApi::handleGetEvents(&seal, &cfg, 0, buf, sizeof(buf));
    CHECK(n > 0, "GET handler 返回正数");
    CHECK(strstr(buf, "\"events\":[") != nullptr, "GET 含 events 数组");
    CHECK(strstr(buf, "\"sealed_count\":2") != nullptr, "GET sealed_count=2");
    CHECK(strstr(buf, "\"device_ts\":2000") != nullptr, "GET device_ts=2000");
    CHECK(strstr(buf, "\"event\":18") != nullptr, "GET 含 HEARTBEAT(0x12=18)");
    CHECK(strstr(buf, "\"event\":16") != nullptr, "GET 含 DISTURBANCE(0x10=16)");
    CHECK(strstr(buf, "\"hash\":\"") != nullptr, "GET 含 64-hex hash 字段");
    printf("  GET → %d bytes, sealed_count=2 ✓\n", n);

    // since_ts 过滤
    n = HttpEventsApi::handleGetEvents(&seal, &cfg, 1500, buf, sizeof(buf));
    CHECK(strstr(buf, "\"event\":18") == nullptr, "since=1500 过滤掉 HEARTBEAT");
    CHECK(strstr(buf, "\"event\":16") != nullptr, "since=1500 保留 DISTURBANCE");

    // POST SET_MODE
    const char* setmode = "{\"cmd\":1,\"mode\":2,\"duration_sec\":1500,\"threshold\":0.65}";
    n = HttpEventsApi::handlePostCmd(&seal, &cfg, setmode, strlen(setmode), buf, sizeof(buf));
    CHECK(strstr(buf, "\"ok\":true") != nullptr, "SET_MODE 返回 ok");
    CHECK(cfg.get().mode == 2, "SET_MODE mode=2");
    CHECK(cfg.get().duration_sec == 1500, "SET_MODE duration=1500");
    CHECK(cfg.getThreshold(SRC_PIR) == 0.65f, "SET_MODE 阈值同步到 PIR");

    // POST SET_THRESHOLD
    const char* setthr = "{\"cmd\":2,\"source\":3,\"threshold\":0.42}";
    n = HttpEventsApi::handlePostCmd(&seal, &cfg, setthr, strlen(setthr), buf, sizeof(buf));
    CHECK(strstr(buf, "\"ok\":true") != nullptr, "SET_THRESHOLD 返回 ok");
    CHECK(cfg.getThreshold(SRC_PIR) == 0.42f, "SET_THRESHOLD PIR=0.42");
    CHECK(cfg.getThreshold(SRC_BUTTON) == 0.65f, "SET_THRESHOLD 不影响 BUTTON");

    // POST DISARM / ARM
    const char* disarm = "{\"cmd\":4}";
    HttpEventsApi::handlePostCmd(&seal, &cfg, disarm, strlen(disarm), buf, sizeof(buf));
    CHECK(!cfg.isArmed(), "DISARM 生效");
    const char* arm = "{\"cmd\":3}";
    HttpEventsApi::handlePostCmd(&seal, &cfg, arm, strlen(arm), buf, sizeof(buf));
    CHECK(cfg.isArmed(), "ARM 生效");

    // REGRESSION（2026-12-15）：字符串形式的指令必须精确匹配。
    // "DISARM" 含子串 "ARM"，旧实现把 strstr(body,"ARM") 排在 "DISARM" 之前，
    // 于是停用被解析成启用——物理反射该关反而开。
    // 注意：数字形式 {"cmd":4} 走 "cmd":4 分支，测不出这个缺陷，必须用字符串形式。
    const char* disarm_str = "{\"cmd\":\"DISARM\"}";
    cfg.arm();
    HttpEventsApi::handlePostCmd(&seal, &cfg, disarm_str, strlen(disarm_str), buf, sizeof(buf));
    CHECK(!cfg.isArmed(), "REGRESSION: 字符串 DISARM 解析为 DISARM，绝不落到 ARM");

    const char* arm_str = "{\"cmd\":\"ARM\"}";
    HttpEventsApi::handlePostCmd(&seal, &cfg, arm_str, strlen(arm_str), buf, sizeof(buf));
    CHECK(cfg.isArmed(), "字符串 ARM 解析为 ARM");

    // POST PING + 错误路径
    const char* ping = "{\"cmd\":5}";
    n = HttpEventsApi::handlePostCmd(&seal, &cfg, ping, strlen(ping), buf, sizeof(buf));
    CHECK(strstr(buf, "\"ok\":true") != nullptr, "PING 返回 ok");
    n = HttpEventsApi::handlePostCmd(&seal, &cfg, "garbage", 7, buf, sizeof(buf));
    CHECK(strstr(buf, "\"error\":\"unknown cmd\"") != nullptr, "非法 cmd 返回 error");
    n = HttpEventsApi::handlePostCmd(&seal, &cfg, "", 0, buf, sizeof(buf));
    CHECK(strstr(buf, "\"error\":\"no body\"") != nullptr, "空 body 返回 error");

    // GET /ping + 404
    n = HttpEventsApi::handlePing(&seal, &cfg, buf, sizeof(buf));
    CHECK(strstr(buf, "\"armed\":true") != nullptr, "PING 返回 armed=true");
    CHECK(strstr(buf, "\"device_ts\":2000") != nullptr, "PING 返回 device_ts");
    n = HttpEventsApi::handleNotFound(buf, sizeof(buf));
    CHECK(strstr(buf, "/api/aicu/events") != nullptr, "404 含 API 提示");
    printf("  POST 5 指令 + 2 错误路径 + PING/404 ✓\n");

    printf("\n[C] ConfigManager 持久化（MockConfigStorage 重载）\n");
    ConfigManager reloaded(&cfgStore);
    reloaded.begin();
    CHECK(reloaded.get().mode == 2, "重载后 mode=2 保持");
    CHECK(reloaded.getThreshold(SRC_PIR) == 0.42f, "重载后 PIR 阈值=0.42 保持");
    CHECK(reloaded.isArmed(), "重载后 armed 保持");
}

// ========== D. DISTURBANCE 自然触发链 ==========
static void test_disturbance_chain() {
    printf("\n[D] DISTURBANCE 自然触发链（持续 HIGH → RC 积分 → 封印）\n");
    MockStorage store; store.begin();
    MockConfigStorage cfgStore; cfgStore.begin();
    EventSeal seal(&store); seal.begin();
    ConfigManager cfg(&cfgStore); cfg.begin();

    static SensorMeta meta = {
        "测试 PIR", "S-PIR-D-01", SRC_PIR,
        SensorClass::DIGITAL_GPIO, PowerLevel::LOW, 1.0f, 0.5f, nullptr
    };
    MockSensor sensor(meta, MockSensor::Mode::MANUAL);
    sensor.setValue(0.95f);  // 模拟"人持续站在 PIR 前"

    ISensor* sensors[1] = { &sensor };
    RCIntegrator rc;
    rc.registerSensors(sensors, 1);
    rc.begin(cfg, seal);
    cfg.arm();
    rc.enable(0, true);

    uint32_t before = seal.sealedCount();
    for (uint32_t ts = 1; ts <= 400; ts++) rc.tick(ts);  // 400ms 持续 HIGH
    uint32_t after = seal.sealedCount();
    CHECK(after > before, "持续 HIGH 触发封印");
    CHECK(rc.getV(0) > 0.8f, "RC 膜电位越过阈值");
    printf("  v(400ms)=%.3f sealed %u→%u ✓\n", rc.getV(0), before, after);

    // 冷却验证：紧接 100ms 内不应再触发
    uint32_t mid = seal.sealedCount();
    for (uint32_t ts = 401; ts <= 500; ts++) rc.tick(ts);
    CHECK(seal.sealedCount() == mid, "5s 冷却内不重复触发");

    // DISARM 后不触发
    cfg.disarm();
    uint32_t disarm_count = seal.sealedCount();
    for (uint32_t ts = 6000; ts <= 6400; ts++) rc.tick(ts);
    CHECK(seal.sealedCount() == disarm_count, "DISARM 后积分器暂停");

    // 链式哈希：相邻两条事件 hash 必不同（真 SHA256 生效）
    seal.flushAll();  // RAM → MockStorage 后才能 read()
    aicu_evt_record_t e1 = {}, e2 = {};
    CHECK(store.read(0, &e1) && store.read(1, &e2), "读取两条封印记录");
    bool differ = false;
    for (int i = 0; i < 32; i++) if (e1.hash[i] != e2.hash[i]) { differ = true; break; }
    CHECK(differ, "链式哈希相邻记录不同（非 stub 常量）");
}

int main() {
    printf("=== Tomato-fw sim 断言测试（补 6 场景缺口）===\n");
    test_kat();
    test_handlers();
    test_disturbance_chain();
    printf("\n=================================\n");
    printf("  PASS = %d\n  FAIL = %d\n", g_pass, g_fail);
    printf("=================================\n");
    return g_fail == 0 ? 0 : 1;
}
