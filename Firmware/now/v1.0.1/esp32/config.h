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
#define POWER_BUTTON_PIN 13  // 软关机按钮

// 蜂鸣器
#define BUZZER_PIN      19
#define BUZZER_FREQ     5000

// DHT11 温湿度传感器
#define DHT11_PIN       7     // 使用GPIO7（安全GPIO，无特殊功能限制）7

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
#define FOCUS_DURATION      (25 * 60 * 1000)      // 专注25分钟
#define BREAK_DURATION      (5 * 60 * 1000)       // 休息5分钟
#define WARNING_DURATION    (15 * 1000)           // 警告时间15秒
#define FLASHING_DURATION   (5 * 1000)            // 闪烁时间5秒
#define DISTURB_ALERT_DURATION (3 * 1000)          // 干扰警告3秒
#define ACTIVITY_CHECK_START (5 * 60 * 1000)      // 5分钟后开始检测活动
#define ACTIVITY_CHECK_INTERVAL (60 * 1000)       // 每分钟检测一次
#define ACTIVITY_CHECK_COUNT 2                     // 检测两次
#define IDLE_TIMEOUT        (60 * 60 * 1000)      // 空闲1小时提醒或软关机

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
// PIR人体感应功能已禁用
// 原因：PIR传感器不够精准，后续考虑使用其他方案：
// - 毫米波雷达传感器（LD2410等）检测人员存在
// - 使用加速度传感器检测椅子/桌面振动
// ============================================================
#define DHT11_SAMPLE_INTERVAL    300000UL   // 5分钟 (300秒)
#define DHT11_TIMEOUT            1000UL     // 1秒超时

// ==================== SSD1306 配置 ====================
// 使用 Adafruit_SSD1306 库 (软件SPI模式)
// 软件SPI构造函数：Adafruit_SSD1306(width, height, mosi, clk, dc, rst, cs)
// 接线说明：
// SSD1306 VCC -> 3.3V
// SSD1306 GND -> GND
// SSD1306 CLK (SCK) -> GPIO2
// SSD1306 MOSI (SDA) -> GPIO3
// SSD1306 DC -> GPIO4
// SSD1306 RST -> GPIO5
// SSD1306 CS -> 不连接（设为-1）
#define SSD1306_ENABLE           // 启用 SSD1306 显示屏
#define SSD1306_SCK_PIN          2   // 软件 SPI 时钟引脚 (CLK)
#define SSD1306_SDA_PIN          3   // 软件 SPI 数据引脚 (MOSI)
#define SSD1306_DC_PIN           4   // 数据/命令引脚 (DC)
#define SSD1306_RST_PIN          5   // 复位引脚 (RST)
#define SSD1306_CS_PIN           -1  // 片选引脚 (CS, -1 = 不使用)
#define SSD1306_WIDTH            128 // 屏幕宽度
#define SSD1306_HEIGHT           64  // 屏幕高度

// ==================== 屏保配置 ====================
#define SCREENSAVER_TIMEOUT      30000UL    // 30秒无操作进入屏保
#define METEOR_COUNT             5          // 流星数量
#define RAINDROP_ROWS            5          // 下雨行数（第2-6行）
