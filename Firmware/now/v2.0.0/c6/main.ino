// main.ino — AICU-SS v2.0.0 通用物理事件服务器
// 硬件：ESP32-C6 单核（Level 1）
// 架构：FreeRTOS 双任务（快系统 HIGH / 慢系统 LOW），时间片 + 优先级隔离
//
// 📦 模块依赖：
//   shared/ConfigManager.h    — NVS 配置（SET_MODE/SET_THRESHOLD/ARM）
//   shared/EventSeal.h        — 事件封印（hash 链式 + NVS）
//   shared/DeviceClock.h      — 固件独立时钟
//   shared/RCIntegrator.h     — RC 膜电位积分 + 阈值检测
//   shared/HttpEventsApi.h    — HTTP 对账接口
//   c6/ButtonManager.*        — 通用按键（已剥离业务交互）
//   c6/BuzzerManager.*        — 蜂鸣器
//   c6/SensorManager.*        — 传感器（暂用占位 mock）
//
// 🔗 协议：aicu-ss/specs/aicu_bus_protocol.h

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>

#include "config.h"
#include "../../../shared/ConfigManager.h"
#include "../../../shared/EventSeal.h"
#include "../../../shared/NVSStorage.h"  // ESP32 C6/S3 的存储后端
#include "../../../shared/DeviceClock.h"
#include "../../../shared/RCIntegrator.h"
#include "../../../shared/HttpEventsApi.h"
#include "ButtonManager.h"
#include "BuzzerManager.h"
// SensorManager: v2.0.0 先做占位，后续接真实传感器

using namespace AICU;

// ==================== 全局模块 ====================
// ⚠️ EventSeal 构造函数需要 IEventStorage* 后端！
//   ESP32 C6/S3 → new NVSStorage()
//   全志 V853   → new FileStorage()（未来 Level 3 实现）
// 三个平台 RAM fast path 完全共用，只有存储后端不同。
static ConfigManager   gConfig;
static NVSStorage       gNvsStorage;   // ESP32 专属存储后端
static EventSeal       gSeal(&gNvsStorage);
static DeviceClock     gClock;
static RCIntegrator    gIntegrator;
static HttpEventsApi   gHttp(gSeal, gConfig);
static ButtonManager   gButton;

// 传感器原始读数（归一化 0.0-1.0），长度 8，下标 = source_id
// 真实硬件：由 SensorManager 填充；当前是占位（固定值）
static float gRawReadings[8] = {0};

// ==================== 任务句柄 ====================
static TaskHandle_t gFastTaskHandle = nullptr;
static TaskHandle_t gSlowTaskHandle = nullptr;

// ==================== 快系统任务 ====================
// 优先级：configMAX_PRIORITIES - 1（最高）
// 周期：1ms
// 职责：RC 积分 + 阈值检测 + 降级检测
static void fastTask(void* param) {
    Serial.println("[FastTask] started (highest priority, 1ms period)");

    TickType_t last_wake = xTaskGetTickCount();

    while (true) {
        // 1. 时钟 tick
        uint32_t ts = gClock.tickMs();

        // 2. RC 积分 + 阈值检测
        gIntegrator.tick(gRawReadings, ts);

        // 3. 降级检测：快系统实际周期 > 2ms → STATE_CHANGE
        if (gClock.isDegraded()) {
            static uint32_t lastDegradeReport = 0;
            if (ts - lastDegradeReport > 5000) {  // 5s 只报一次
                Serial.printf("[FastTask] ⚠️ DEGRADED! actual_interval=%lu us\n",
                              (unsigned long)gClock.actualIntervalUs());
                gSeal.sealStateChange(0, 0xFE, ts);  // 0xFE = 快系统降级状态码
                lastDegradeReport = ts;
            }
        }

        // 4. 任务延时（精确到 1ms）
        vTaskDelayUntil(&last_wake, pdMS_TO_TICKS(1));
    }
}

// ==================== 慢系统任务 ====================
// 优先级：1（最低）
// 职责：WiFi + HTTP + HEARTBEAT + 按键
static void slowTask(void* param) {
    Serial.println("[SlowTask] started (low priority)");

    uint32_t lastHeartbeatMs = 0;

    while (true) {
        uint32_t now_us = micros();
        uint32_t device_ts = gClock.nowMs();

        // 1. WiFi 连接（首次启动时）
        if (WiFi.status() != WL_CONNECTED) {
            Serial.printf("[SlowTask] connecting WiFi '%s'...", DEFAULT_SSID);
            WiFi.mode(WIFI_STA);
            WiFi.begin(DEFAULT_SSID, DEFAULT_PASSWORD);
            unsigned long connect_start = millis();
            while (WiFi.status() != WL_CONNECTED &&
                   (millis() - connect_start) < WIFI_CONNECT_TIMEOUT) {
                delay(100);
            }
            if (WiFi.status() == WL_CONNECTED) {
                Serial.printf(" OK, IP=%s\n", WiFi.localIP().toString().c_str());
            } else {
                Serial.println(" TIMEOUT → falling back to AP mode");
                WiFi.mode(WIFI_AP);
                WiFi.softAP(AP_SSID, AP_PASSWORD);
                Serial.printf("[SlowTask] AP mode: SSID='%s' IP=%s\n",
                              AP_SSID, WiFi.softAPIP().toString().c_str());
            }
            gHttp.begin();
        }

        // 2. HTTP 请求处理
        gHttp.loop();

        // 3. HEARTBEAT（每秒 1 次）
        if (device_ts - lastHeartbeatMs > 1000) {
            gSeal.sealHeartbeat(device_ts);
            lastHeartbeatMs = device_ts;
        }

        // 3.5 NVS 批量 flush（EventSeal.flushToStorage — 慢系统专属！）
        //    RAM fast path 几 µs，NVS flush 批量 10 条约 10ms
        //    放在慢系统：WiFi 重传时 flush 可能延迟 → 降级检测兜底
        //    未来 S3 钉核后：flush 稳定在慢系统跑，不被快系统依赖
        //    未来全志 Linux：同样是 flushToStorage()——后端换成 FileStorage
        gSeal.flushToStorage();

        // 4. 按键更新
        gButton.update();

        // 5. 传感器 mock（占位：模拟 PIR 间歇性触发）
        // TODO: 替换为真实 SensorManager
        static uint32_t lastPirTs = 0;
        if (device_ts - lastPirTs > 8000) {  // 每 8s 模拟一次 PIR 有值
            gRawReadings[SRC_PIR] = 0.95f;   // 归一化读数（超过默认 0.8 阈值）
            lastPirTs = device_ts;
            Serial.println("[SlowTask] mock PIR=0.95 → RCIntegrator should fire DISTURBANCE");
        } else {
            gRawReadings[SRC_PIR] = 0.0f;
        }

        // 6. 保存 device_ts 锚点（每 10s）
        static uint32_t lastSaveTs = 0;
        if (device_ts - lastSaveTs > 10000) {
            gConfig.saveDeviceTs(device_ts);
            lastSaveTs = device_ts;
        }

        // 7. 慢系统延时（10ms）
        uint32_t delay_us = micros() - now_us;
        vTaskDelay(pdMS_TO_TICKS(delay_us / 1000 + 10));
    }
}

// ==================== Arduino setup() ====================
void setup() {
    Serial.begin(115200);
    delay(500);
    Serial.println();
    Serial.println("========================================");
    Serial.println(" AICU-SS Firmware v2.0.0 (Level 1 C6)");
    Serial.println(" 通用物理事件服务器 · 硬件不实现业务逻辑");
    Serial.println("========================================");

    // 1. 基础硬件初始化
    pinMode(BUZZER_PIN, OUTPUT);
    pinMode(BUTTON_PIN, INPUT_PULLUP);
    Serial.println("[setup] GPIO initialized");

    // 2. 模块初始化（配置 → 封印 → 时钟 → 积分器 → HTTP）
    gConfig.begin();
    gSeal.begin();
    gClock.begin(gConfig.get().device_ts_anchor);
    gIntegrator.begin(gConfig, gSeal);
    gButton.init(BUTTON_PIN);

    // 3. 按键回调
    gButton.setOnShortPress([]() {
        // 短按 → 切换 ARM/DISARM（固件只触发指令，业务层自己处理）
        if (gConfig.get().armed) {
            gConfig.disarm();
            Serial.println("[ButtonManager] Short press → DISARM");
            gSeal.sealStateChange(1, 0, gClock.nowMs());
        } else {
            gConfig.arm();
            Serial.println("[ButtonManager] Short press → ARM");
            gSeal.sealStateChange(0, 1, gClock.nowMs());
        }
    });

    // 4. 创建 FreeRTOS 任务（C6 单核，时间片 + 优先级隔离 = Level 1）
    xTaskCreatePinnedToCore(
        fastTask, "fast", 2048, nullptr,
        configMAX_PRIORITIES - 1,  // 最高优先级
        &gFastTaskHandle,
        0                          // Core 0（C6 只有一个核）
    );
    Serial.println("[setup] FastTask created (HIGH priority, 1ms tick)");

    xTaskCreatePinnedToCore(
        slowTask, "slow", 4096, nullptr,
        1,                         // 最低优先级
        &gSlowTaskHandle,
        0                          // 同核（C6 单核，时间片抢占）
    );
    Serial.println("[setup] SlowTask created (LOW priority)");

    Serial.println("[setup] ✅ All systems ready");
    Serial.printf("[setup]   mode=%u dur=%lus thresh=%.2f armed=%d\n",
                  gConfig.get().mode, gConfig.get().duration_sec,
                  gConfig.get().threshold_default, gConfig.get().armed);
    Serial.println("[setup] 等 WiFi 连接...");
}

// ==================== Arduino loop() ====================
// 两个 FreeRTOS 任务已经接管了实际工作，loop() 只做心跳兜底
void loop() {
    // 主 loop 优先级最低，基本不会被调度到
    delay(10000);
}
