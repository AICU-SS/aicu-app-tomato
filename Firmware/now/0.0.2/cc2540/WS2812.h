#ifndef WS2812_H
#define WS2812_H

#include "config.h"

// 函数声明
void WS2812_Init(void);
void WS2812_SetColor(uint32_t color);
void WS2812_SetRGB(uint8_t r, uint8_t g, uint8_t b);
void WS2812_Update(void);
void WS2812_BreatheEffect(uint32_t color, uint8_t cycles);
void WS2812_FlashEffect(uint32_t color, uint8_t speed);
void WS2812_CoinEffect(void);

#endif // WS2812_H