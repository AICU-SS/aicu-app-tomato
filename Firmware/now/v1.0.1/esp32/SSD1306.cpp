#include "SSD1306.h"

SSD1306::SSD1306(uint8_t sck, uint8_t sda, uint8_t dc, uint8_t rst, uint8_t cs, uint8_t w, uint8_t h) {
    sckPin = sck;
    sdaPin = sda;
    dcPin = dc;
    rstPin = rst;
    csPin = cs;
    width = w;
    height = h;
    buffer = new uint8_t[(width * height) / 8];
}

SSD1306::~SSD1306() {
    if (buffer) {
        delete[] buffer;
    }
}

void SSD1306::spiWrite(uint8_t data) {
    digitalWrite(csPin, LOW);
    for (int i = 7; i >= 0; i--) {
        digitalWrite(sckPin, LOW);
        digitalWrite(sdaPin, (data >> i) & 1);
        digitalWrite(sckPin, HIGH);
    }
    digitalWrite(csPin, HIGH);
}

void SSD1306::sendCommand(uint8_t cmd) {
    digitalWrite(dcPin, SSD1306_COMMAND);
    spiWrite(cmd);
}

void SSD1306::sendData(uint8_t data) {
    digitalWrite(dcPin, SSD1306_DATA);
    spiWrite(data);
}

void SSD1306::sendDataBuffer(const uint8_t* data, size_t len) {
    digitalWrite(dcPin, SSD1306_DATA);
    digitalWrite(csPin, LOW);
    for (size_t i = 0; i < len; i++) {
        uint8_t byte = data[i];
        for (int j = 7; j >= 0; j--) {
            digitalWrite(sckPin, LOW);
            digitalWrite(sdaPin, (byte >> j) & 1);
            digitalWrite(sckPin, HIGH);
        }
    }
    digitalWrite(csPin, HIGH);
}

bool SSD1306::init() {
    pinMode(sckPin, OUTPUT);
    pinMode(sdaPin, OUTPUT);
    pinMode(dcPin, OUTPUT);
    pinMode(rstPin, OUTPUT);
    pinMode(csPin, OUTPUT);

    digitalWrite(rstPin, LOW);
    delay(10);
    digitalWrite(rstPin, HIGH);
    delay(10);

    sendCommand(SSD1306_DISPLAYOFF);
    sendCommand(SSD1306_SETDISPLAYCLOCKDIV);
    sendCommand(0x80);
    sendCommand(SSD1306_SETMULTIPLEX);
    sendCommand(height - 1);
    sendCommand(SSD1306_SETDISPLAYOFFSET);
    sendCommand(0x00);
    sendCommand(SSD1306_SETSTARTLINE | 0x00);
    sendCommand(SSD1306_CHARGEPUMP);
    sendCommand(0x14);
    sendCommand(SSD1306_MEMORYMODE);
    sendCommand(0x00);
    sendCommand(SSD1306_SEGREMAP | 0x10);
    sendCommand(SSD1306_COMSCANDEC);
    sendCommand(SSD1306_SETCOMPINS);
    sendCommand(0x12);
    sendCommand(SSD1306_SETCONTRAST);
    sendCommand(0xCF);
    sendCommand(SSD1306_SETPRECHARGE);
    sendCommand(0xF1);
    sendCommand(SSD1306_SETVCOMDETECT);
    sendCommand(0x40);
    sendCommand(SSD1306_DISPLAYALLON_RESUME);
    sendCommand(SSD1306_NORMALDISPLAY);
    sendCommand(SSD1306_DISPLAYON);

    clear();
    display();

    return true;
}

void SSD1306::clear() {
    memset(buffer, 0, (width * height) / 8);
}

void SSD1306::display() {
    sendCommand(SSD1306_COLUMNADDR);
    sendCommand(0);
    sendCommand(width - 1);
    sendCommand(SSD1306_PAGEADDR);
    sendCommand(0);
    sendCommand((height / 8) - 1);
    sendDataBuffer(buffer, (width * height) / 8);
}

void SSD1306::setPixel(uint8_t x, uint8_t y, bool on) {
    if (x >= width || y >= height) return;

    uint8_t page = y / 8;
    uint8_t bit = y % 8;

    if (on) {
        buffer[page * width + x] |= (1 << bit);
    } else {
        buffer[page * width + x] &= ~(1 << bit);
    }
}

void SSD1306::drawLine(uint8_t x0, uint8_t y0, uint8_t x1, uint8_t y1, bool on) {
    int16_t dx = abs((int16_t)x1 - (int16_t)x0);
    int16_t dy = abs((int16_t)y1 - (int16_t)y0);
    int16_t sx = (x0 < x1) ? 1 : -1;
    int16_t sy = (y0 < y1) ? 1 : -1;
    int16_t err = dx - dy;

    while (true) {
        setPixel(x0, y0, on);

        if ((x0 == x1) && (y0 == y1)) break;

        int16_t e2 = 2 * err;
        if (e2 > -dy) {
            err -= dy;
            x0 += sx;
        }
        if (e2 < dx) {
            err += dx;
            y0 += sy;
        }
    }
}

void SSD1306::fillRect(uint8_t x, uint8_t y, uint8_t w, uint8_t h, bool on) {
    for (uint8_t yy = y; yy < y + h; yy++) {
        for (uint8_t xx = x; xx < x + w; xx++) {
            setPixel(xx, yy, on);
        }
    }
}

void SSD1306::drawBitmap(uint8_t x, uint8_t y, const uint8_t* bitmap, uint8_t w, uint8_t h) {
    for (uint8_t yy = 0; yy < h; yy++) {
        for (uint8_t xx = 0; xx < w; xx++) {
            uint8_t page = yy / 8;
            uint8_t bit = yy % 8;
            bool pixel = (bitmap[page * w + xx] >> bit) & 1;
            if (pixel) {
                setPixel(x + xx, y + yy, true);
            }
        }
    }
}

void SSD1306::setContrast(uint8_t contrast) {
    sendCommand(SSD1306_SETCONTRAST);
    sendCommand(contrast);
}

void SSD1306::invertDisplay(bool invert) {
    sendCommand(invert ? SSD1306_INVERTDISPLAY : SSD1306_NORMALDISPLAY);
}

void SSD1306::sleep(bool enable) {
    sendCommand(enable ? SSD1306_DISPLAYOFF : SSD1306_DISPLAYON);
}
