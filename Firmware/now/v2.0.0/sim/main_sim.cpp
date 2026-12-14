// main_sim.cpp — C 模拟器入口（pthread 双任务 + 参数解析）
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
static MockTimeProvider     gTime;
static ConfigManager        gConfig(&gCfgStorage);
static DeviceClock          gClock(&gTime);
static EventSeal            gSeal(&gStorage);
static RCIntegrator         gRC;

// 传感器数组（模拟 main.ino 里的 ISensor*[]）
// 用堆分配：MockSensor 构造需要 SensorMeta 参数，静态初始化时还没定义
static const SensorMeta* gPirMeta  = nullptr;
static const SensorMeta* gBtnMeta  = nullptr;
static MockSensor*       gPirSensorPtr = nullptr;
static MockSensor*       gBtnSensorPtr = nullptr;
static ISensor* gSensors[2];
static uint16_t gSensorCount = 2;

// 运行时统计
static volatile bool gRunning = true;
static uint32_t gFastTickCount = 0;
static uint32_t gSlowTickCount = 0;

// ========== 参数 ==========
struct SimArgs {
    float   clock_scale;       // 时间倍率（1 = 实时，60 = 60x）
    int     inject_count;      // 立即注入的干扰数
    bool    offline;           // 模拟断网
    bool    test_mode;         // 内置单元测试模式
    int     duration_sec;      // 运行时长（0 = 无限）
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

// ========== 睡眠（跨平台）==========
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

// ========== 快任务（模拟 FreeRTOS fastTask，钉核 Core 1）==========
// 1ms tick：RC 积分 + 阈值检测 + 封印事件
static void* _fastTask(void* /*param*/) {
    while (gRunning) {
        uint32_t device_ts = gClock.nowMs();
        gRC.tick(device_ts);
        gFastTickCount++;

        // 1ms 间隔（模拟快系统 tick 周期）
        _sleepMs(1);
    }
    return nullptr;
}

// ========== 慢任务（模拟 FreeRTOS slowTask，钉核 Core 0）==========
// 10ms tick：flushToStorage + reconcile 对账 + 按键模拟
static void* _slowTask(void* /*param*/) {
    static uint32_t last_flush_ms = 0;
    while (gRunning) {
        uint32_t device_ts = gClock.nowMs();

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
    SimArgs args = _parseArgs(argc, argv);

    printf("=== AICU-SS Tomato FW C 模拟器 ===\n");
    printf("  clock_scale=%.1fx inject=%d offline=%d test=%d duration=%ds\n",
           args.clock_scale, args.inject_count, args.offline, args.test_mode, args.duration_sec);
    printf("=================================\n\n");

    // ---------- 1. 初始化平台实现 ----------
    gStorage.begin();
    gCfgStorage.begin();
    gTime.setScale(args.clock_scale);
    if (args.jitter_ms > 0) gTime.setJitterMs(args.jitter_ms);
    if (args.offline) gStorage.setOffline(true);

    // ---------- 2. 创建传感器（堆分配，避免静态初始化顺序问题）----------
    // PIR 人体红外（默认 RANDOM）
    static SensorMeta pir_meta = {
        "PIR 人体红外", "S-PIR-D-01", SRC_PIR,
        SensorClass::DIGITAL_GPIO, PowerLevel::LOW,
        1.0f, 0.5f, nullptr
    };
    gPirSensorPtr = new MockSensor(pir_meta, MockSensor::Mode::RANDOM);

    // 按键（默认 FIXED_LOW，按下 = HIGH）
    static SensorMeta btn_meta = {
        "按键", "S-BTN-D-01", SRC_BUTTON,
        SensorClass::DIGITAL_GPIO, PowerLevel::NANOWATT,
        100.0f, 0.3f, nullptr
    };
    gBtnSensorPtr = new MockSensor(btn_meta, MockSensor::Mode::FIXED_LOW);

    gSensors[0] = gPirSensorPtr;
    gSensors[1] = gBtnSensorPtr;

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

    // ---------- 4. 立即注入（--inject N）----------
    if (args.inject_count > 0) {
        printf("[Inject] 立即触发 %d 个 PIR 事件...\n", args.inject_count);
        for (int i = 0; i < args.inject_count; i++) {
            gPirSensorPtr->setMode(MockSensor::Mode::FIXED_HIGH);
            _sleepMs(500);  // 保持 500ms 让 RC 积分触发
            gPirSensorPtr->setMode(MockSensor::Mode::FIXED_LOW);
        }
        printf("[Inject] 完成，总 sealed=%u\n\n", gSeal.totalCount());
    }

    // ---------- 5. 启动 pthread 双任务 ----------
#ifdef _WIN32
    // Windows: 用 CreateThread 或 _beginthreadex
    // 为了跨平台简单，这里用简单循环模拟 + std::thread（如果可用）
    // 暂时用 CreateThread
    HANDLE hFast, hSlow;
    hFast = CreateThread(nullptr, 0,
        [](LPVOID) -> DWORD {
            while (gRunning) {
                uint32_t device_ts = gClock.nowMs();
                gRC.tick(device_ts);
                gFastTickCount++;
                _sleepMs(1);
            }
            return 0;
        }, nullptr, 0, nullptr);
    hSlow = CreateThread(nullptr, 0,
        [](LPVOID) -> DWORD {
            static uint32_t last_flush_ms = 0;
            while (gRunning) {
                uint32_t device_ts = gClock.nowMs();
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
            return 0;
        }, nullptr, 0, nullptr);
#else
    pthread_t fast_thread, slow_thread;
    pthread_create(&fast_thread, nullptr, _fastTask, nullptr);
    pthread_create(&slow_thread, nullptr, _slowTask, nullptr);
#endif

    // ---------- 6. 主循环（N 秒后退出）----------
    printf("[Main] 运行中... Ctrl+C 退出（或 --duration %d）\n\n", args.duration_sec);
    uint32_t start_ts = gClock.nowMs();
    uint32_t last_report_ts = 0;

    while (gRunning) {
        uint32_t now = gClock.nowMs();
        uint32_t elapsed_s = (now - start_ts) / 1000;

        // 每 5 秒打一次状态
        if (now - last_report_ts >= 5000) {
            printf("[Status] t=%us fast_ticks=%u slow_ticks=%u sealed=%u pending_flush=%u\n",
                   elapsed_s, gFastTickCount, gSlowTickCount,
                   gSeal.totalCount(), gSeal.pendingFlushCount());
            last_report_ts = now;
        }

        // 超时退出
        if (args.duration_sec > 0 && elapsed_s >= (uint32_t)args.duration_sec) {
            printf("\n[Main] 运行 %u 秒，正常退出\n", elapsed_s);
            gRunning = false;
            break;
        }

        _sleepMs(100);
    }

    // ---------- 7. 等待线程退出 ----------
#ifdef _WIN32
    WaitForSingleObject(hFast, 2000);
    WaitForSingleObject(hSlow, 2000);
#else
    pthread_join(fast_thread, nullptr);
    pthread_join(slow_thread, nullptr);
#endif

    // ---------- 8. 强制 flush + 统计 ----------
    gSeal.flushAll();

    printf("\n=================================\n");
    printf("=== 最终统计 ===\n");
    printf("  fast_ticks       = %u\n", gFastTickCount);
    printf("  slow_ticks       = %u\n", gSlowTickCount);
    printf("  total_sealed     = %u\n", gSeal.totalCount());
    printf("  latest_device_ts = %u\n", gSeal.latestDeviceTs());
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
