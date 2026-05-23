#pragma once
#include <Arduino.h>
#include "config.h"

#define SSD1306_COMMAND          0
#define SSD1306_DATA             1

#define SSD1306_SETCONTRAST      0x81
#define SSD1306_DISPLAYALLON_RESUME 0xA4
#define SSD1306_DISPLAYALLON     0xA5
#define SSD1306_NORMALDISPLAY    0xA6
#define SSD1306_INVERTDISPLAY    0xA7
#define SSD1306_DISPLAYOFF       0xAE
#define SSD1306_DISPLAYON        0xAF

#define SSD1306_SETDISPLAYOFFSET 0xD3
#define SSD1306_SETCOMPINS       0xDA

#define SSD1306_SETVCOMDETECT    0xDB

#define SSD1306_SETDISPLAYCLOCKDIV 0xD5
#define SSD1306_SETPRECHARGE     0xD9

#define SSD1306_SETMULTIPLEX     0xA8

#define SSD1306_SETLOWCOLUMN     0x00
#define SSD1306_SETHIGHCOLUMN    0x10

#define SSD1306_SETSTARTLINE     0x40

#define SSD1306_MEMORYMODE       0x20
#define SSD1306_COLUMNADDR       0x21
#define SSD1306_PAGEADDR         0x22

#define SSD1306_COMSCANINC       0xC0
#define SSD1306_COMSCANDEC       0xC8

#define SSD1306_SEGREMAP         0xA0

#define SSD1306_CHARGEPUMP       0x8D

class SSD1306 {
private:
    uint8_t sckPin;
    uint8_t sdaPin;
    uint8_t dcPin;
    uint8_t rstPin;
    uint8_t csPin;
    uint8_t width;
    uint8_t height;
    uint8_t* buffer;

    void spiWrite(uint8_t data);
    void sendCommand(uint8_t cmd);
    void sendData(uint8_t data);
    void sendDataBuffer(const uint8_t* data, size_t len);

public:
    SSD1306(uint8_t sck, uint8_t sda, uint8_t dc, uint8_t rst, uint8_t cs, 
             uint8_t w = SSD1306_WIDTH, uint8_t h = SSD1306_HEIGHT);
    ~SSD1306();

    bool init();
    void clear();
    void display();
    void setPixel(uint8_t x, uint8_t y, bool on);
    void drawLine(uint8_t x0, uint8_t y0, uint8_t x1, uint8_t y1, bool on);
    void fillRect(uint8_t x, uint8_t y, uint8_t w, uint8_t h, bool on);
    void drawBitmap(uint8_t x, uint8_t y, const uint8_t* bitmap, uint8_t w, uint8_t h);
    void setContrast(uint8_t contrast);
    void invertDisplay(bool invert);
    void sleep(bool enable);
    uint8_t getWidth() { return width; }
    uint8_t getHeight() { return height; }
    uint8_t* getBuffer() { return buffer; }
};
