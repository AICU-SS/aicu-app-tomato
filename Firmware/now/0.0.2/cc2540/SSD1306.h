#ifndef SSD1306_H
#define SSD1306_H

#include "config.h"

#define OLED_WIDTH          128
#define OLED_HEIGHT         64

// 函数声明
void SSD1306_Init(void);
void SSD1306_Clear(void);
void SSD1306_Display(void);
void SSD1306_Update(void);
void SSD1306_DrawPixel(uint8_t x, uint8_t y, uint8_t color);
void SSD1306_DrawChar(uint8_t x, uint8_t y, char c, uint8_t size);
void SSD1306_DrawString(uint8_t x, uint8_t y, char *str, uint8_t size);
void SSD1306_ShowIdleMode(void);
void SSD1306_ShowFocusMode(uint32_t timer);
void SSD1306_ShowBreakMode(uint32_t timer);
void SSD1306_ShowTemperature(int8_t temp, uint8_t humi);
void SSD1306_DrawWelcome(void);

#endif // SSD1306_H