// config.h — AICU-SS 通用物理事件服务器（Level 1: ESP32-C6 单核）
// 定位：只定义硬件引脚，不含任何业务常量（番茄钟/会议勿扰/...）
// 业务常量 → HTML 侧 business-*.js 决定，固件不解释
//
// 🔗 协议：aicu-ss/specs/aicu_bus_protocol.h
// 🔗 文档：aicu-ss/doc/bus-protocol.md
// 🔗 归档：_archive/fw-v1.0.1-tomato-clock-2026-12-14/（旧固件，写死番茄钟业务）

#pragma once

// ==================== 版本信息 ====================
#define FIRMWARE_VERSION "v2.0.0"
#define FIRMWARE_LEVEL   1          // 硬件能力等级：1=C6 单核，2=S3 双核，3=全志

// ==================== 开发板（C6 Level 1 起步）====================
#define BOARD_ESP32C6
#define HARDWARE_VERSION "ESP32-C6 (Level 1)"

// ==================== GPIO 引脚（从 v1.0.1 归档搬来，硬件层不变）====================

// WS2812B LED 灯带
#define LED_PIN         8
#define NUM_LEDS        30

// 按键
#define BUTTON_PIN      9
#define POWER_BUTTON_PIN 13

// 蜂鸣器
#define BUZZER_PIN      19
#define BUZZER_FREQ     5000

// DHT11 温湿度
#define DHT11_PIN       7

// PIR 人体感应
#define PIR_PIN         11

// ==================== WiFi ====================
#define DEFAULT_SSID     "Hi_juice"
#define DEFAULT_PASSWORD "aa555888"
#define AP_SSID         "AICU-Server"
#define AP_PASSWORD     "12345678"
#define WIFI_CONNECT_TIMEOUT 10000

// ==================== 按键硬件行为（长按 = 硬件级复位，不是业务行为）====================
#define RESET_WIFI_HOLD_TIME 3000   // 长按3秒：重置WiFi
#define SOFT_RESET_TIME     7000   // 长按7秒：软复位

// ==================== 传感器采样间隔 ====================
#define DHT11_SAMPLE_INTERVAL    300000UL   // 5 分钟（传感器级，不是业务计时）

// ==================== 快系统参数（通用，不绑定业务）====================
#define FAST_TASK_PERIOD_MS     1       // RC 积分周期 1ms
#define DEGRADATION_THRESHOLD_MS 2      // 快系统实际周期 > 2ms → 降级
#define HEARTBEAT_INTERVAL_SEC  1       // HEARTBEAT 频率 1Hz

// ==================== NVS 命名空间 ====================
#define NVS_CONFIG_NS    "aicucfg"     // 配置存储（mode/duration/threshold/armed）
#define NVS_EVENTS_NS    "aicuevt"     // 事件封印存储（DISTURBANCE 等）

// ==================== HTTP 端口 ====================
#define HTTP_PORT        80
