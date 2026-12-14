// main.ino — AICU-SS v2.0.0 通用物理事件服务器
// 硬件：ESP32-C6 单核（Level 1）
// 架构：FreeRTOS 双任务（快系统 HIGH / 慢系统 LOW），时间片 + 优先级隔离
//
// 📦 模块依赖（跨平台抽象 → C6 专属实现）：
//   shared/ConfigManager.h    — NVS 配置（SET_MODE/SET_THRESHOLD/ARM）
//   shared/EventSeal.h        — 事件封印（hash 链式 + NVS）
//   shared/DeviceClock.h      — 固件独立时钟
//   shared/RCIntegrator.h     — RC 膜电位积分（读 ISensor*[] 数组）
//   shared/ISensor.h          — 传感器抽象基类 + 分级索引表
//   shared/PirSensor.h        — S-PIR-D-01 人体红外（数字 GPIO）
//   shared/ButtonSensor.h     — S-BTN-D-01 按键（数字 GPIO）
//   shared/WS2812LED.h        — A-LED-W-01 WS2812B RGB（数字串行）
//   shared/Buzzer.h           — A-BZR-D-01 PWM 无源蜂鸣器
//   shared/HttpEventsApi.h    — HTTP 对账接口
//   c6/NVSStorage.*            — IEventStorage 的 C6 实现
//   c6/PirSensor.cpp          — PirSensor 的 C6 实现
//   c6/ButtonSensor.cpp       — ButtonSensor 的 C6 实现
//   c6/WS2812LED.cpp          — WS2812LED 的 C6 实现
//   c6/Buzzer.cpp             — Buzzer 的 C6 实现
//
// 🔗 协议：aicu-ss/specs/aicu_bus_protocol.h
// 🔗 分级编号：shared/ISensor.h 的 kSourceTable[]
// 🔗 公版 vs 专属：tomato-fw README · 🧬 蜕皮模型

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>

#include "config.h"
#include "../../../shared/ConfigManager.h"
#include "NVSConfigStorage.h"
#include "../../../shared/EventSeal.h"
#include "NVSStorage.h"
#include "../../../shared/DeviceClock.h"
#include "ArduinoTimeProvider.h"
#include "../../../shared/RCIntegrator.h"
#include "../../../shared/HttpEventsApi.h"
#include "../../../shared/PirSensor.h"
#include "../../../shared/ButtonSensor.h"
#include "../../../shared/WS2812LED.h"
#include "../../../shared/Buzzer.h"

using namespace AICU;

// ==================== 全局模块 ====================
//
// 🔑 公版 vs 专属：
//   shared/ 层（IConfigStorage / ITimeProvider / ISensor / EventSeal / RCIntegrator）= 公版契约
//   c6/ 层（NVSConfigStorage / ArduinoTimeProvider / PirSensor.cpp / NVSStorage）= 专属实现

// 平台专属后端实现（c6/ 层）
static NVSConfigStorage     gCfgStorage;    // IConfigStorage 的 C6 实现
static ArduinoTimeProvider gTime(2);      // ITimeProvider 的 C6 实现（degradation=2ms）
static NVSStorage           gNvsStorage;    // IEventStorage 的 C6 实现

// 核心逻辑（公版契约，跨平台共用——构造时注入平台后端）
static ConfigManager       gConfig(&gCfgStorage);   // 🔑 依赖注入
static EventSeal           gSeal(&gNvsStorage);     // 🔑 依赖注入
static DeviceClock         gClock(&gTime);         // 🔑 依赖注入
static RCIntegrator        gIntegrator;
static WebServer           gHttpServer(HTTP_PORT);

// 传感器数组（公版接口 ISensor*，专属实现是 C6 的 .cpp）
static PirSensor       gPir(PIR_PIN);        // S-PIR-D-01
static ButtonSensor    gButton(BUTTON_PIN);   // S-BTN-D-01
static ISensor*        gSensors[] = { &gPir, &gButton };
static constexpr uint16_t gSensorCount = sizeof(gSensors) / sizeof(gSensors[0]);

// 执行器（公版接口 IActuator*）
static WS2812LED       gLed(LED_PIN, NUM_LEDS, 200.0f);  // A-LED-W-01
static Buzzer          gBuzzer(BUZZER_PIN, BUZZER_FREQ);   // A-BZR-D-01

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

        // 2. RC 积分 + 阈值检测（自动遍历 gSensors[] → sensor->read()）
        gIntegrator.tick(ts);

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
            gHttpServer.begin();
        }

        // 2. HTTP 请求处理（WebServer 是平台专属，路由在 setup() 里注册）
        gHttpServer.loop();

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

        // 4. 执行器状态更新（慢系统低频率，不影响快系统）
        //    传感器自动读：RCIntegrator.tick() 会遍历 gSensors[] → sensor->read()
        //    ISensor 实现里的消抖/硬件 IRQ 都在各自 begin() 里配置好了

        // 5. 按键 ARM/DISARM（slowTask 跟踪按下→松开）
        //    ButtonSensor.read() 是硬件级消抖后的稳定值，slowTask 10ms 周期足够
        static float lastButtonState = 0.0f;
        static uint32_t pressStartMs = 0;
        float buttonState = gButton.read();
        if (buttonState > 0.5f && lastButtonState <= 0.5f) {
            // 按下
            pressStartMs = device_ts;
        } else if (buttonState <= 0.5f && lastButtonState > 0.5f) {
            // 松开
            uint32_t hold_ms = device_ts - pressStartMs;
            if (hold_ms >= 3000) {
                // 长按 3s → 硬件级复位 WiFi（config.h 定义 RESET_WIFI_HOLD_TIME）
                Serial.printf("[Button] Long press %lums → reset WiFi\n", (unsigned long)hold_ms);
                WiFi.disconnect(true, true);
            } else if (hold_ms < 500 && hold_ms > 20) {
                // 短按 → ARM/DISARM 切换（固件只触发指令，业务层自己处理）
                if (gConfig.get().armed) {
                    gConfig.disarm();
                    Serial.printf("[Button] Short press (%lums) → DISARM\n", (unsigned long)hold_ms);
                    gSeal.sealStateChange(1, 0, device_ts);
                } else {
                    gConfig.arm();
                    Serial.printf("[Button] Short press (%lums) → ARM\n", (unsigned long)hold_ms);
                    gSeal.sealStateChange(0, 1, device_ts);
                }
            }
        }
        lastButtonState = buttonState;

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

    // 1. 传感器 begin()（各传感器自己配置 GPIO / ADC / I²C）
    gPir.begin();         // S-PIR-D-01 人体红外：数字 GPIO + IRQ
    gButton.begin();      // S-BTN-D-01 按键：INPUT_PULLUP + 消抖
    Serial.println("[setup] Sensors begun");

    // 2. 执行器 begin()（各执行器自己配置 PWM / RMT / 串行）
    gLed.begin();         // A-LED-W-01 WS2812B
    gBuzzer.begin();      // A-BZR-D-01 无源蜂鸣器
    Serial.println("[setup] Actuators begun");

    // 3. 模块初始化（配置 → 封印 → 时钟 → 积分器 → HTTP）
    gConfig.begin();
    gSeal.begin();
    gClock.begin(gConfig.get().device_ts_anchor);

    // RCIntegrator：先注册传感器数组，再 bind ConfigManager + EventSeal
    // 🔑 公版契约：RCIntegrator 只依赖 ISensor*[] 抽象，不直接读 GPIO
    gIntegrator.registerSensors(gSensors, gSensorCount);
    gIntegrator.begin(gConfig, gSeal);

    // 4. 按键 ARM/DISARM（移到 slowTask 里——ButtonSensor 只有 read()，没有回调）
    //    slowTask 里读 gButton.read() 跟踪按下→松开→短按/长按

    // 5. 打印分级编号（调试用）
    for (uint16_t i = 0; i < gSensorCount; i++) {
        auto* s = gSensors[i];
        Serial.printf("[setup] sensor[%u] = %s (%s) source=%u\n",
                      i, s->getMeta().display_name,
                      s->getMeta().generic_id, s->sourceId());
    }

    // 3.5 HTTP 路由注册（平台专属——WebServer 是 ESP32 Arduino 库）
    // 🔑 HttpEventsApi 现在只输出纯 handler 函数（公版），路由注册留在 c6/
    gHttpServer.on("/api/aicu/events", HTTP_GET, [](){
        char buf[4096];
        uint32_t since = 0;
        if (gHttpServer.hasArg("since")) since = gHttpServer.arg("since").toInt();
        int len = HttpEventsApi::handleGetEvents(&gSeal, &gConfig, since, buf, sizeof(buf));
        gHttpServer.send(200, "application/json", buf, len);
    });
    gHttpServer.on("/api/aicu/cmd", HTTP_POST, [](){
        char buf[1024];
        int len = HttpEventsApi::handlePostCmd(&gSeal, &gConfig,
            gHttpServer.arg("plain").c_str(), gHttpServer.arg("plain").length(),
            buf, sizeof(buf));
        gHttpServer.send(200, "application/json", buf, len);
    });
    gHttpServer.on("/ping", HTTP_GET, [](){
        char buf[256];
        int len = HttpEventsApi::handlePing(&gSeal, &gConfig, buf, sizeof(buf));
        gHttpServer.send(200, "application/json", buf, len);
    });
    gHttpServer.onNotFound([](){
        char buf[512];
        int len = HttpEventsApi::handleNotFound(buf, sizeof(buf));
        gHttpServer.send(404, "text/plain", buf, len);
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
