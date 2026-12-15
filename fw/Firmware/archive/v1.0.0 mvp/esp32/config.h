#pragma once

// ==================== 版本信息 ====================
#define FIRMWARE_VERSION "v1.0.0"

// ==================== 开发板选择 ====================
/*#define BOARD_ESP32S3
#define HARDWARE_VERSION "ESP32-S3 MVP"
#define LED_PIN         48
#define BUTTON_PIN      0
*/

#define BOARD_ESP32C6
#define HARDWARE_VERSION "ESP32-C6"
#define LED_PIN         8
#define BUTTON_PIN      9

// ==================== LED 配置 ====================
#define NUM_LEDS        30

// ==================== WiFi 配置 ====================
#define DEFAULT_SSID    "Hi_juice"
#define DEFAULT_PASSWORD "aa555888"
#define AP_SSID         "TomatoLight"
#define AP_PASSWORD     "12345678"
#define WIFI_CONNECT_TIMEOUT 10000

// ==================== 按键配置 ====================
#define RESET_WIFI_HOLD_TIME 3000

// ==================== 番茄钟配置（毫秒）===================
#define FOCUS_DURATION      (25 * 60 * 1000)
#define BREAK_DURATION      (5 * 60 * 1000)
#define WARNING_DURATION    (15 * 1000)
#define FLASHING_DURATION   (10 * 1000)

// ==================== 呼吸灯配置 ====================
#define BREATHE_FREQUENCY   0.3f
#define BREATHE_PERIOD      (1000.0f / BREATHE_FREQUENCY)
#define MAX_BRIGHTNESS      191
