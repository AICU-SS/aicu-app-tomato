#include <Arduino.h>  // 必须包含这个！

#pragma once

// 硬件引脚
#define LED_PIN         48
#define BUTTON_PIN      0
#define NUM_LEDS        30

// 时间配置
#define FOCUS_DURATION      (25UL * 60 * 1000)
#define BREAK_DURATION      (5UL * 60 * 1000)
#define WARNING_DURATION    (15UL * 1000)
#define FLASH_DURATION      (10UL * 1000)

