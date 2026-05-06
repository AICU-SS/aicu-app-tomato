#ifndef TOMATO_HARDWARE_H
#define TOMATO_HARDWARE_H

#include <Arduino.h>

// ==================== 额外LED配置 ====================
#define GREEN_LED_PIN    15    // 绿灯控制引脚（用于指示专注状态启动）
#define YELLOW_LED_PIN   16    // 黄灯控制引脚（用于指示休息状态启动）

// ==================== 硬件初始化 ====================
void tomato_hardware_init();

// ==================== 绿灯控制 ====================
void tomato_green_led_on();
void tomato_green_led_off();
void tomato_green_led_toggle();
void tomato_green_led_blink(unsigned long interval);

// ==================== 黄灯控制 ====================
void tomato_yellow_led_on();
void tomato_yellow_led_off();
void tomato_yellow_led_toggle();
void tomato_yellow_led_blink(unsigned long interval);

// ==================== 同步LED状态到系统状态 ====================
void tomato_update_leds_from_state(int systemState);

// ==================== 硬件更新循环（在主循环中调用） ====================
void tomato_hardware_update();

#endif