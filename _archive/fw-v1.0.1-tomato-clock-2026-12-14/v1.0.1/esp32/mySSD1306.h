#pragma once
#include <Arduino.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// 使用Adafruit_SSD1306官方库（软件SPI模式）
// 软件SPI构造函数：Adafruit_SSD1306(width, height, mosi, clk, dc, rst, cs)

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64

// 创建全局显示对象（软件SPI）
extern Adafruit_SSD1306 display;
