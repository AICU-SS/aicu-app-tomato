#ifndef CONFIG_H
#define CONFIG_H

#include "ioCC2540.h"

// ==========================================
// 系统配置
// ==========================================
#define SYS_CLK_FREQ        32000000UL   // 系统时钟32MHz
#define TICK_PER_SECOND     100          // 系统滴答10ms

// ==========================================
// 引脚定义
// ==========================================
// DHT11 温湿度传感器
#define DHT11_PORT          P0
#define DHT11_PIN           BIT0
#define DHT11_DIR           P0DIR

// WS2812B LED
#define WS2812_PORT         P0
#define WS2812_PIN          BIT1
#define WS2812_DIR          P0DIR
#define LED_COUNT           4            // LED灯珠数量

// 按键
#define BUTTON_PORT         P0
#define BUTTON_PIN          BIT2
#define BUTTON_DIR          P0DIR

// 蜂鸣器
#define BUZZER_PORT         P0
#define BUZZER_PIN          BIT3
#define BUZZER_DIR          P0DIR

// SSD1306 OLED SPI
#define OLED_SCK_PORT       P1
#define OLED_SCK_PIN        BIT5
#define OLED_SCK_DIR        P1DIR

#define OLED_MOSI_PORT      P1
#define OLED_MOSI_PIN       BIT6
#define OLED_MOSI_DIR       P1DIR

#define OLED_DC_PORT        P1
#define OLED_DC_PIN         BIT2
#define OLED_DC_DIR         P1DIR

#define OLED_RST_PORT       P1
#define OLED_RST_PIN        BIT7
#define OLED_RST_DIR        P1DIR

#define OLED_CS_PORT        P1
#define OLED_CS_PIN         0xFF         // 未使用
#define OLED_CS_DIR         P1DIR

// BLE状态LED
#define BLE_LED_PORT        P1
#define BLE_LED_PIN         BIT1
#define BLE_LED_DIR         P1DIR

// ==========================================
// 番茄工作法配置
// ==========================================
#define FOCUS_DURATION      25           // 专注时间(分钟)
#define BREAK_DURATION      5            // 休息时间(分钟)
#define WARNING_BEFORE_END  15           // 结束前警告(秒)
#define REMIND_INTERVAL     60           // 休息后提醒间隔(秒)
#define REMIND_COUNT        2            // 提醒次数
#define IDLE_REMIND_1       30           // 30分钟无操作提醒
#define IDLE_REMIND_2       60           // 60分钟无操作提示关机

// ==========================================
// 按键配置
// ==========================================
#define DEBOUNCE_MS         20           // 消抖时间(ms)
#define SHORT_PRESS_MAX     3000         // 短按最大(ms)
#define LONG_PRESS_MIN      3000         // 长按最小(ms)
#define LONG_PRESS_MID      7000         // 长按中间阈值(ms)
#define LONG_PRESS_MAX      10000        // 长按最大(ms)

// ==========================================
// 屏保配置
// ==========================================
#define SCREENSAVER_TIME    30           // 30秒无操作触发屏保

// ==========================================
// 颜色定义 (GRB格式 for WS2812B)
// ==========================================
#define COLOR_RED           0x00FF00     // 红色 - 警告
#define COLOR_BLUE          0x0000FF     // 蓝色 - 警告
#define COLOR_GREEN         0xFF0000     // 绿色 - 专注
#define COLOR_YELLOW        0xFFFF00     // 黄色 - 活动提醒
#define COLOR_ORANGE        0xFFA500     // 橙色 - 高温提醒
#define COLOR_OFF           0x000000     // 关闭

// ==========================================
// 温度阈值
// ==========================================
#define HIGH_TEMP_THRESHOLD 35           // 高温提醒阈值(℃)

// ==========================================
// 工具宏
// ==========================================
#define BIT0                0x01
#define BIT1                0x02
#define BIT2                0x04
#define BIT3                0x08
#define BIT4                0x10
#define BIT5                0x20
#define BIT6                0x40
#define BIT7                0x80

#define SET_BIT(port, pin)   (port |= pin)
#define CLR_BIT(port, pin)   (port &= ~pin)
#define GET_BIT(port, pin)   (port & pin)
#define TOG_BIT(port, pin)   (port ^= pin)

#define delay_ms(n)          halDelayMs(n)

#endif // CONFIG_H