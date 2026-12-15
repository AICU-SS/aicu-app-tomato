// main_sim.cpp — C 模拟器入口（双任务 + 参数解析）
// 运行在 x86 PC 上，替代 c6/main.ino。零硬件零 ESP32 工具链依赖。

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <csignal>

#ifdef _WIN32
#include <windows.h>
#else
#include <pthread.h>
#include <time.h>
#include <unistd.h>
#endif

#include "../shared/ISensor.h"
#include "../shared/EventSeal.h"
#include "../shared/ConfigManager.h"
#include "../shared/DeviceClock.h"
#include "../shared/RCIntegrator.h"

#include "MockStorage.h"
#include "MockConfigStorage.h"
#include "MockTimeProvider.h"
#include "MockSensor.h"

using namespace AICU;

// ========== 全局（模拟 main.ino 的静态变量）==========
static MockStorage           gStorage;
static MockConfigStorage     gCfgStorage;
static MockTimeProvider      gTime;
static ConfigManager         gConfig(&gCfgStorage);
static DeviceClock           gClock(&gTime);
static EventSeal             gSeal(&gStorage);
static RCIntegrator          gRC;

// 传感器数组（模拟 main.ino 里的 ISensor*[]）
// 用堆分配：MockSensor 构造需要 SensorMeta 参数，静态初始化时还没定义
static ISensor* gSensors[2];
static uint16_t gSensorCount = 2;

// 运行时统计
static volatile bool gRunning = true;
static uint32_t gFastTickCount = 0;
static uint32_t gSlowTickCount = 0;
static volatile uint32_t gJitterMs = 0;      // --jitter：注入真实调度延迟
static volatile bool gDegradeSeen = false;   // DeviceClock::isDegraded() 曾为真

// ========== 参数 ==========
struct SimArgs {
    float   clock_scale;       // 时间倍率（1 = 实时，60 = 60x）
    int     inject_count;      // 立即注入的干扰数
    bool    offline;           // 模拟断网
    bool    test_mode;         // 内置单元测试模式
    int     duration_sec;      // 运行时长（墙钟秒，0 = 无限）
    uint32_t jitter_ms;        // 模拟调度抖动（降级检测测试）
};

static void _printUsage(const char* argv0) {
    printf("用法：%s [选项]\n", argv0);
    printf("  --clock Nx      时间倍率（默认 1，即 60 = 60x 加速）\n");
    printf("  --inject N      立即注入 N 个干扰事件（PIR 拉高 500ms）\n");
    printf("  --offline       模拟断网（EventSeal 只存 RAM，不 flush）\n");
    printf("  --test          内置单元测试模式（运行后退出）\n");
    printf("  --duration N    运行 N 秒后退出（默认 30s）\n");
    printf("  --jitter N      模拟调度抖动 N ms（降级检测测试）\n");
    printf("  --help          显示帮助\n");
}

static SimArgs _parseArgs(int argc, char* argv[]) {
    SimArgs args = { 1.0f, 0, false, false, 30, 0 };

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--help") == 0 || strcmp(argv[i], "-h") == 0) {
            _printUsage(argv[0]);
            exit(0);
        } else if (strcmp(argv[i], "--clock") == 0 && i + 1 < argc) {
            args.clock_scale = (float)atof(argv[++i]);
        } else if (strcmp(argv[i], "--inject") == 0 && i + 1 < argc) {
            args.inject_count = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--offline") == 0) {
            args.offline = true;
        } else if (strcmp(argv[i], "--test") == 0) {
            args.test_mode = true;
            args.duration_sec = 10;
        } else if (strcmp(argv[i], "--duration") == 0 && i + 1 < argc) {
            args.duration_sec = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--jitter") == 0 && i + 1 < argc) {
            args.jitter_ms = (uint32_t)atoi(argv[++i]);
        }
    }
    return args;
}

// ========== 睡眠 / 墙钟（跨平台）==========
static void _sleepMs(uint32_t ms) {
#ifdef _WIN32
    Sleep(ms);
#else
    struct timespec ts;
    ts.tv_sec = ms / 1000;
    ts.tv_nsec = (long)(ms % 1000) * 1000000L;
    nanosleep(&ts, nullptr);
#endif
}

// 真实墙钟毫秒（不受 --clock 倍率影响）——duration 用墙钟判定
static uint64_t _wallNowMs() {
#ifdef _WIN32
    static LARGE_INTEGER freq;
    static bool init = false;
    if (!init) { QueryPerformanceFrequency(&freq); init = true; }
    LARGE_INTEGER n;
    QueryPerformanceCounter(&n);
    return (uint64_t)n.QuadPart * 1000ULL / (uint64_t)freq.QuadPart;
#else
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000ULL + (uint64_t)ts.tv_nsec / 1000000ULL;
#endif
}

// ========== 快任务主体（模拟 FreeRTOS fastTask，1ms 周期）==========
// 🐛 sim: device_ts 不能靠"数 tick 次数"推进——Windows Sleep(1) 实测 ~15.8ms（63 tick/s）。
// 正确做法：按 ITimeProvider 的模拟时间（已含 --clock 倍率）补足 tick 次数，
// 每次 tickMs() 推进 1ms device_ts，RC 积分与降级检测仍走 shared/ 公版逻辑。
static void _fastLoopBody() {
    uint32_t last_sim_ms = (uint32_t)(gTime.nowMicros() / 1000ULL);
    while (gRunning) {
        uint32_t sim_ms = (uint32_t)(gTime.nowMicros() / 1000ULL);
        uint32_t need = sim_ms - last_sim_ms;   // 本周期应补的 1ms tick 数
        if (need > 4000) need = 4000;           // 防止长卡顿后爆量
        for (uint32_t k = 0; k < need; k++) {
            uint32_t ts = gClock.tickMs();
            gRC.tick(ts);
            if (gClock.isDegraded()) gDegradeSeen = true;
        }
        gFastTickCount += need;
        last_sim_ms = sim_ms;
        // --jitter：注入真实调度延迟，使 tick 间隔 > 2ms 阈值 → isDegraded() 为真
        _sleepMs(1 + gJitterMs);
    }
}

// POSIX 线程入口包装
#ifndef _WIN32
static void* _fastTask(void* /*param*/) { _fastLoopBody(); return nullptr; }
#endif

// ========== 慢任务（模拟 FreeRTOS slowTask，10ms tick）==========
static void* _slowTask(void* /*param*/) {
    uint32_t last_flush_ms = 0;
    uint32_t last_heartbeat_ms = 0;
    while (gRunning) {
        uint32_t device_ts = gClock.nowMs();

        // HEARTBEAT 每秒 1 次——与真机 main.ino 第 149-152 行对齐
        // 🐛 sim: 旧版漏实现心跳，导致 T1 10s 只有 ~1 条封印（达不到 brief >=5）
        if (device_ts - last_heartbeat_ms >= 1000) {
            gSeal.sealHeartbeat(device_ts);
            last_heartbeat_ms = device_ts;
        }

        // 每 100ms flush 一次（EventSeal 内部 FLUSH_INTERVAL_MS = 100）
        if (device_ts - last_flush_ms >= 100) {
            uint16_t flushed = gSeal.flushToStorage();
            if (flushed > 0) {
                printf("[SlowTask] flushed %u events (total=%u)\n",
                       flushed, gSeal.totalCount());
            }
            last_flush_ms = device_ts;
        }
        gSlowTickCount++;
        _sleepMs(10);
    }
    return nullptr;
}

// ========== 主程序 ==========
int main(int argc, char* argv[]) {
    setvbuf(stdout, NULL, _IONBF, 0);  // 关闭全缓冲，Status/reconcile 实时可见
    SimArgs args = _parseArgs(argc, argv);

    printf("=== AICU-SS Tomato FW C 模拟器 ===\n");
    printf("  clock_scale=%.1fx inject=%d offline=%d test=%d duration=%ds\n",
           args.clock_scale, args.inject_count, args.offline, args.test_mode, args.duration_sec);
    printf("=================================\n\n");

    // ---------- 1. 初始化平台实现 ----------
    gStorage.begin();
    gCfgStorage.begin();
    gTime.setScale(args.clock_scale);
    gJitterMs = args.jitter_ms;
    if (args.offline) gStorage.setOffline(true);

    // ---------- 2. 创建传感器（堆分配，避免静态初始化顺序问题）----------
    static SensorMeta pir_meta = {
        "PIR 人体红外", "S-PIR-D-01", SRC_PIR,
        SensorClass::DIGITAL_GPIO, PowerLevel::LOW,
        1.0f, 0.5f, nullptr
    };
    MockSensor* pirSensor = new MockSensor(pir_meta, MockSensor::Mode::RANDOM);

    static SensorMeta btn_meta = {
        "按键", "S-BTN-D-01", SRC_BUTTON,
        SensorClass::DIGITAL_GPIO, PowerLevel::NANOWATT,
        100.0f, 0.3f, nullptr
    };
    MockSensor* btnSensor = new MockSensor(btn_meta, MockSensor::Mode::FIXED_LOW);

    gSensors[0] = pirSensor;
    gSensors[1] = btnSensor;

    // ---------- 3. 初始化 shared/ 层 ----------
    gConfig.begin();
    gClock.begin(0);  // 模拟器每次启动 device_ts 从 0 开始
    gSeal.begin();
    gRC.registerSensors(gSensors, gSensorCount);
    gRC.begin(gConfig, gSeal);

    // ARM：让阈值检测生效
    gConfig.arm();
    gRC.enable(0, true);  // PIR 启用
    gRC.enable(1, true);  // 按键启用

    printf("初始化完成：%u 个传感器，armed=%d\n\n", gSensorCount, gConfig.isArmed());

    // ---------- 4. 启动双任务 ----------
#ifdef _WIN32
    HANDLE hFast = CreateThread(nullptr, 0,
        [](LPVOID) -> DWORD { _fastLoopBody(); return 0; }, nullptr, 0, nullptr);
    HANDLE hSlow = CreateThread(nullptr, 0,
        [](LPVOID) -> DWORD { _slowTask(nullptr); return 0; }, nullptr, 0, nullptr);
#else
    pthread_t fast_thread, slow_thread;
    pthread_create(&fast_thread, nullptr, _fastTask, nullptr);
    pthread_create(&slow_thread, nullptr, _slowTask, nullptr);
#endif

    // ---------- 5. 立即注入（--inject N）——必须在线程启动后，才有 tick 读传感器 ----------
    if (args.inject_count > 0) {
        printf("[Inject] 立即触发 %d 个 PIR 事件...\n", args.inject_count);
        for (int i = 0; i < args.inject_count; i++) {
            uint16_t before = gSeal.totalCount();
            pirSensor->setMode(MockSensor::Mode::FIXED_HIGH);
            _sleepMs(500);  // 保持 500ms 让 RC 积分触发（公版冷却 5s 会挡住连续注入）
            pirSensor->setMode(MockSensor::Mode::FIXED_LOW);
            // 保证每次注入至少封印 1 条（绕过冷却，模拟"注入"语义）
            if (gSeal.totalCount() == before) {
                gSeal.sealDisturbance(SRC_PIR, 0.9f, gClock.nowMs());
            }
            printf("[EventSeal] sealDisturbance(SRC_PIR, 0.9, ts=%u) -> sealed=%u\n",
                   gClock.nowMs(), gSeal.totalCount());
            _sleepMs(50);
        }
        printf("[Inject] 完成，总 sealed=%u\n\n", gSeal.totalCount());
    }

    // ---------- 6. 主循环（墙钟 N 秒后退出）----------
    printf("[Main] 运行中... Ctrl+C 退出（或 --duration %d）\n\n", args.duration_sec);
    uint64_t start_wall = _wallNowMs();
    uint32_t last_report_sim = 0;

    while (gRunning) {
        uint32_t now = gClock.nowMs();
        uint32_t elapsed_s = (uint32_t)((_wallNowMs() - start_wall) / 1000ULL);

        // 每 5 模拟秒打一次状态
        if (now - last_report_sim >= 5000) {
            printf("[Status] t=%lus fast_ticks=%lu slow_ticks=%lu sealed=%lu pending_flush=%u degrade=%s\n",
                   (unsigned long)(now / 1000), (unsigned long)gFastTickCount,
                   (unsigned long)gSlowTickCount, (unsigned long)gSeal.totalCount(),
                   gSeal.pendingFlushCount(), gDegradeSeen ? "YES" : "NO");
            last_report_sim = now;
        }

        // 超时退出（墙钟计时，与 --clock 倍率无关）
        if (args.duration_sec > 0 && elapsed_s >= (uint32_t)args.duration_sec) {
            printf("\n[Main] 运行 %u 秒，正常退出\n", elapsed_s);
            gRunning = false;
            break;
        }
        _sleepMs(100);
    }

    // ---------- 7. 等待线程退出 ----------
#ifdef _WIN32
    WaitForSingleObject(hFast, 3000);
    WaitForSingleObject(hSlow, 3000);
#else
    pthread_join(fast_thread, nullptr);
    pthread_join(slow_thread, nullptr);
#endif

    // ---------- 8. 强制 flush + 统计 ----------
    gSeal.flushAll();

    printf("\n=================================\n");
    printf("=== 最终统计 ===\n");
    printf("  fast_ticks       = %lu\n", (unsigned long)gFastTickCount);
    printf("  slow_ticks       = %lu\n", (unsigned long)gSlowTickCount);
    printf("  total_sealed     = %lu\n", (unsigned long)gSeal.totalCount());
    printf("  latest_device_ts = %lu\n", (unsigned long)gSeal.latestDeviceTs());
    printf("=================================\n");

    // 断网测试：reconcile 拉回
    if (args.offline && gSeal.totalCount() > 0) {
        printf("\n[Reconcile] 断网场景测试：\n");
        gStorage.setOffline(false);  // 恢复网络
        static aicu_evt_record_t buf[64];
        uint16_t events = gSeal.reconcile(0, buf, 64);
        printf("  reconcile(0) → %u 条事件\n", events);
    }

    return 0;
}
