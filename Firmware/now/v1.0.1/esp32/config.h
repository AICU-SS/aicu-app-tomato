#pragma once

// ==================== 版本信息 ====================
#define FIRMWARE_VERSION "v1.0.1"

// ==================== 开发板选择 ====================
/*
#define BOARD_ESP32S3
#define HARDWARE_VERSION "ESP32-S3 MVP"
#define LED_PIN         48
#define BUTTON_PIN      0
*/

#define BOARD_ESP32C6
#define HARDWARE_VERSION "ESP32-C6"

// ==================== GPIO 引脚配置 ====================
// LED 灯带
#define LED_PIN         8
#define NUM_LEDS        30

// 按键
#define BUTTON_PIN      9

// 蜂鸣器
#define BUZZER_PIN      19
#define BUZZER_FREQ     5000

// DHT11 温湿度传感器
#define DHT11_PIN       10

// PIR 人体感应
#define PIR_PIN         11

// ==================== WiFi 配置 ====================
#define DEFAULT_SSID     "Hi_juice"
#define DEFAULT_PASSWORD "aa555888"
#define AP_SSID         "TomatoLight"
#define AP_PASSWORD     "12345678"
#define WIFI_CONNECT_TIMEOUT 10000

// ==================== 按键配置 ====================
#define RESET_WIFI_HOLD_TIME 3000   // 长按3秒：重置WiFi
#define SOFT_RESET_TIME     7000   // 长按7秒：软复位

// ==================== 番茄钟配置（毫秒）===================
#define FOCUS_DURATION      (25 * 60 * 1000)
#define BREAK_DURATION      (5 * 60 * 1000)
#define WARNING_DURATION    (15 * 1000)
#define FLASHING_DURATION   (10 * 1000)

// ==================== 呼吸灯配置 ====================
#define BREATHE_FREQUENCY   0.3f
#define BREATHE_PERIOD      (1000.0f / BREATHE_FREQUENCY)
#define MAX_BRIGHTNESS      191

// ==================== LED 默认颜色 ====================
#define DEFAULT_FOCUS_COLOR_R    0
#define DEFAULT_FOCUS_COLOR_G    255
#define DEFAULT_FOCUS_COLOR_B    0

#define DEFAULT_BREAK_COLOR_R    255
#define DEFAULT_BREAK_COLOR_G    255
#define DEFAULT_BREAK_COLOR_B    0

// ==================== 传感器配置 ====================
#define DHT11_SAMPLE_INTERVAL    3600000UL  // 1小时
#define DHT11_TIMEOUT            1000UL     // 1秒超时
#define PIR_COOLDOWN_MS          2000

// ==================== SSD1306 配置 ====================
#define SSD1306_ENABLE           // 启用 SSD1306 显示屏
#define SSD1306_SCK_PIN          2   // 软件 SPI 时钟引脚
#define SSD1306_SDA_PIN          3   // 软件 SPI 数据引脚
#define SSD1306_DC_PIN           4   // 数据/命令引脚
#define SSD1306_RST_PIN          5   // 复位引脚
#define SSD1306_CS_PIN           6   // 片选引脚
#define SSD1306_WIDTH            128 // 屏幕宽度
#define SSD1306_HEIGHT           64  // 屏幕高度

// ==================== 屏保配置 ====================
#define SCREENSAVER_TIMEOUT      30000UL    // 30秒无操作进入屏保
#define METEOR_COUNT             5          // 流星数量
#define RAINDROP_ROWS            5          // 下雨行数（第2-6行）
