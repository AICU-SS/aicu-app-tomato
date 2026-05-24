// SSD1306.cpp - 使用Adafruit_SSD1306官方库（软件SPI模式）
#include "mySSD1306.h"
#include "config.h"

// 创建全局显示对象（软件SPI）
// 构造函数：Adafruit_SSD1306(width, height, mosi, clk, dc, rst, cs)
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, 
                         SSD1306_SDA_PIN,  // MOSI (数据)
                         SSD1306_SCK_PIN,  // CLK (时钟)
                         SSD1306_DC_PIN,   // DC (数据/命令)
                         SSD1306_RST_PIN,  // RST (复位)
                         SSD1306_CS_PIN);  // CS (片选，-1表示不使用)
