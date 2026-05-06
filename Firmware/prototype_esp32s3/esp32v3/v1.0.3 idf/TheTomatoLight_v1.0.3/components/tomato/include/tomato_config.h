#ifndef TOMATO_CONFIG_H
#define TOMATO_CONFIG_H

#include "esp_err.h"

#define TOMATO_VERSION "1.0.3 idf"

// ==================== 硬件配置 ====================
#define TOMATO_LED_PIN     14
#define TOMATO_NUM_LEDS    30
#define TOMATO_ACTIVE_LEDS 25
#define TOMATO_BUTTON_PIN  4
#define TOMATO_DEBOUNCE_DELAY 50

// ==================== 状态枚举 ====================
typedef enum {
    TOMATO_STATE_IDLE_OFF = 0,
    TOMATO_STATE_DEMO_MODE = 1,
    TOMATO_STATE_GREEN_FOCUS = 2,
    TOMATO_STATE_GREEN_WARNING = 3,
    TOMATO_STATE_YELLOW_BREAK = 4,
    TOMATO_STATE_YELLOW_WARNING = 5,
    TOMATO_STATE_YELLOW_FLASHING = 6
} tomato_state_t;

// ==================== 时间常量 ====================
#define TOMATO_FOCUS_DURATION    (25 * 60 * 1000)
#define TOMATO_BREAK_DURATION    (5 * 60 * 1000)
#define TOMATO_WARNING_DURATION  (15 * 1000)
#define TOMATO_FLASHING_DURATION (10 * 1000)

// ==================== 灯光配置 ====================
#define TOMATO_BRIGHTNESS_DEFAULT 100
#define TOMATO_BRIGHTNESS_MAX     255
#define TOMATO_BRIGHTNESS_MIN     50

// ==================== WiFi配置 ====================
#define TOMATO_WIFI_SSID      "Hi_juice"
#define TOMATO_WIFI_PASSWORD  "aa555888"
#define TOMATO_WEB_PORT       80

#endif