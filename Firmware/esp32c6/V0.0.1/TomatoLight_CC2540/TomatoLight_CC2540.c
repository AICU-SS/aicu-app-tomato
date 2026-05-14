/*
 * TomatoLight_CC2540_SSD1306.c
 *
 * Pomodoro Timer for CC2540 with SSD1306 OLED and NeoPixel LEDs
 * 
 * Hardware: CC2540 + SSD1306 OLED (128x64 I2C) + 4x NeoPixel LED + Passive Buzzer
 * Development: IAR Embedded Workbench for 8051
 * Debug: UART0 @ 57600 baud
 *
 * Copyright (c) 2026 悦和美物 (YinHarmonoy, chider)
 * Licensed under Apache License 2.0
 */

#include <ioCC2540.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

#define DEBUG_ENABLE

#ifdef DEBUG_ENABLE
#define DEBUG_INIT()       UART0_Init()
#define DEBUG_PRINT(str)   UART0_SendString(str)
#define DEBUG_PRINT_INT(n) UART0_SendInt(n)
#define DEBUG_NEWLINE()    UART0_SendByte('\n')
#else
#define DEBUG_INIT()
#define DEBUG_PRINT(str)
#define DEBUG_PRINT_INT(n)
#define DEBUG_NEWLINE()
#endif

#define FOCUS_DURATION_MS   (25 * 60 * 1000)
#define BREAK_DURATION_MS   (5 * 60 * 1000)

typedef enum {
    STATE_IDLE,
    STATE_FOCUS,
    STATE_BREAK,
    STATE_COMPLETED
} TimerState;

TimerState currentState = STATE_IDLE;
unsigned long startTime = 0;
unsigned char timerLocked = 0;

#define NUM_LEDS 4
unsigned char breathBrightness = 0;
unsigned char breathDirection = 1;
#define BREATH_STEP 3
#define BREATH_INTERVAL_MS 30
unsigned long lastBreathUpdate = 0;

#define BUTTON_PIN      P0_4
#define BUZZER_PIN      P1_0
#define LED_PIN         P1_5
#define SSD1306_SDA     P1_6
#define SSD1306_SCL     P1_7

#define DEBOUNCE_DELAY_MS   200
unsigned char buttonPressed = 0;
unsigned long lastButtonTime = 0;

#define I2C_SLAVE_ADDR_SSD1306   0x3C

unsigned char displayBuffer[1024];
unsigned long systemTimeMs = 0;

void Delay_ms(unsigned int ms);
void Delay_us(unsigned int us);
void UART0_Init(void);
void UART0_SendByte(unsigned char byte);
void UART0_SendString(char *str);
void UART0_SendInt(int val);
void I2C_Init(void);
void I2C_Start(void);
void I2C_Stop(void);
void I2C_WriteByte(unsigned char byte);
void SSD1306_WriteCommand(unsigned char cmd);
void SSD1306_WriteData(unsigned char data);
void SSD1306_Init(void);
void SSD1306_Clear(void);
void SSD1306_UpdateScreen(void);
void SSD1306_DrawChar(unsigned char x, unsigned char y, char c);
void SSD1306_DrawString(unsigned char x, unsigned char y, char *str);
void SSD1306_DrawLine(unsigned char x1, unsigned char y1, unsigned char x2, unsigned char y2);
void SSD1306_FillRect(unsigned char x, unsigned char y, unsigned char w, unsigned char h);
void NeoPixel_Init(void);
void NeoPixel_SetPixelColor(unsigned char index, unsigned char r, unsigned char g, unsigned char b);
void NeoPixel_Clear(void);
void NeoPixel_Show(void);
void NeoPixel_SetBrightness(unsigned char brightness);
void buzzerTone(unsigned int freq, unsigned int durationMs);
void buzzerOff(void);
void playCoinSound(void);
void playMarioVictory(void);
void playMarioPipeSound(void);
void coinLightEffect(void);
void updateBreathEffect(void);
void updateDisplay(void);
void startTimer(void);
void resetTimer(void);
unsigned long getTimeRemaining(void);
void Timer1_Init(void);
unsigned long getSystemTimeMs(void);

#pragma vector=T1_VECTOR
__interrupt void Timer1_ISR(void) {
    T1STAT &= ~0x01;
    systemTimeMs++;
}

void main(void) {
    SLEEP &= ~0x04;
    CLKCONCMD |= 0x80;
    while(CLKCONCMD & 0x40);
    SLEEP |= 0x04;

    DEBUG_INIT();
    DEBUG_PRINT("[TOMATO] System starting...\r\n");

    P0DIR = 0xFF;
    P1DIR = 0xFF;
    P2DIR = 0xFF;
    P0SEL |= 0x0C;
    P1SEL |= 0xC0;

    P0INP |= 0x10;
    P0 |= 0x10;

    buzzerOff();
    NeoPixel_Init();
    NeoPixel_Clear();
    NeoPixel_Show();

    I2C_Init();
    SSD1306_Init();
    SSD1306_Clear();
    SSD1306_UpdateScreen();

    Timer1_Init();

    DEBUG_PRINT("[TOMATO] Hardware initialized\r\n");

    resetTimer();

    while(1) {
        unsigned char buttonState = BUTTON_PIN;
        unsigned long now = getSystemTimeMs();

        if(buttonState == 0 && !buttonPressed && (now - lastButtonTime) > DEBOUNCE_DELAY_MS) {
            buttonPressed = 1;
            lastButtonTime = now;
            if(!timerLocked) {
                DEBUG_PRINT("[TOMATO] Button pressed\r\n");
                startTimer();
            }
        }
        if(buttonState == 1 && buttonPressed) {
            buttonPressed = 0;
        }

        if(currentState == STATE_FOCUS) {
            if(getTimeRemaining() <= 0) {
                DEBUG_PRINT("[TOMATO] Focus complete, switching to break\r\n");
                currentState = STATE_BREAK;
                startTime = getSystemTimeMs();
                updateDisplay();
            }
        } else if(currentState == STATE_BREAK) {
            if(getTimeRemaining() <= 0) {
                DEBUG_PRINT("[TOMATO] Break complete, cycle finished\r\n");
                currentState = STATE_COMPLETED;
                timerLocked = 0;
                playMarioVictory();
                Delay_ms(500);
                playMarioPipeSound();
                NeoPixel_Clear();
                NeoPixel_Show();
                updateDisplay();
            }
        }

        static unsigned long lastDisplayUpdate = 0;
        if(now - lastDisplayUpdate > 1000) {
            lastDisplayUpdate = now;
            if(currentState != STATE_IDLE) {
                updateDisplay();
            }
            char timeStr[8];
            unsigned long remaining = getTimeRemaining();
            sprintf(timeStr, "%02lu:%02lu", remaining / 60000, (remaining % 60000) / 1000);
            DEBUG_PRINT("[TOMATO] Time: ");
            DEBUG_PRINT(timeStr);
            DEBUG_NEWLINE();
        }

        updateBreathEffect();
    }
}

void Timer1_Init(void) {
    T1CTL = 0x00;
    T1CCTL0 |= 0x04;
    T1CC0L = 0xC7;
    T1CC0H = 0x00;
    T1CCTL0 &= ~0x03;
    T1CCTL0 |= 0x01;
    T1CTL |= 0x02;
    T1IE = 1;
    EA = 1;
}

unsigned long getSystemTimeMs(void) {
    unsigned long time;
    unsigned char irqState = EA;
    EA = 0;
    time = systemTimeMs;
    EA = irqState;
    return time;
}

void UART0_Init(void) {
    U0CSR = 0x00;
    U0GCR = 11;
    U0BAUD = 59;
    U0CSR |= 0x40;
    P0SEL |= 0x0C;
}

void UART0_SendByte(unsigned char byte) {
    while(U0CSR & 0x01);
    U0DBUF = byte;
}

void UART0_SendString(char *str) {
    while(*str) {
        UART0_SendByte(*str++);
    }
}

void UART0_SendInt(int val) {
    char buffer[12];
    sprintf(buffer, "%d", val);
    UART0_SendString(buffer);
}

void I2C_Init(void) {
    P1DIR |= 0xC0;
    P1_6 = 1;
    P1_7 = 1;
}

void I2C_Start(void) {
    SSD1306_SDA = 1;
    SSD1306_SCL = 1;
    Delay_us(5);
    SSD1306_SDA = 0;
    Delay_us(5);
    SSD1306_SCL = 0;
}

void I2C_Stop(void) {
    SSD1306_SCL = 0;
    SSD1306_SDA = 0;
    Delay_us(5);
    SSD1306_SCL = 1;
    Delay_us(5);
    SSD1306_SDA = 1;
}

void I2C_WriteByte(unsigned char byte) {
    unsigned char i;
    for(i = 0; i < 8; i++) {
        SSD1306_SDA = (byte & 0x80) ? 1 : 0;
        byte <<= 1;
        Delay_us(5);
        SSD1306_SCL = 1;
        Delay_us(5);
        SSD1306_SCL = 0;
    }
    SSD1306_SDA = 1;
    Delay_us(5);
    SSD1306_SCL = 1;
    Delay_us(5);
    SSD1306_SCL = 0;
}

void SSD1306_WriteCommand(unsigned char cmd) {
    I2C_Start();
    I2C_WriteByte(I2C_SLAVE_ADDR_SSD1306 << 1);
    I2C_WriteByte(0x00);
    I2C_WriteByte(cmd);
    I2C_Stop();
}

void SSD1306_WriteData(unsigned char data) {
    I2C_Start();
    I2C_WriteByte(I2C_SLAVE_ADDR_SSD1306 << 1);
    I2C_WriteByte(0x40);
    I2C_WriteByte(data);
    I2C_Stop();
}

void SSD1306_Init(void) {
    SSD1306_WriteCommand(0xAE);
    SSD1306_WriteCommand(0xD5);
    SSD1306_WriteCommand(0x80);
    SSD1306_WriteCommand(0xA8);
    SSD1306_WriteCommand(0x3F);
    SSD1306_WriteCommand(0xD3);
    SSD1306_WriteCommand(0x00);
    SSD1306_WriteCommand(0x40);
    SSD1306_WriteCommand(0x8D);
    SSD1306_WriteCommand(0x14);
    SSD1306_WriteCommand(0x20);
    SSD1306_WriteCommand(0x02);
    SSD1306_WriteCommand(0xA1);
    SSD1306_WriteCommand(0xC8);
    SSD1306_WriteCommand(0xDA);
    SSD1306_WriteCommand(0x12);
    SSD1306_WriteCommand(0x81);
    SSD1306_WriteCommand(0xCF);
    SSD1306_WriteCommand(0xD9);
    SSD1306_WriteCommand(0xF1);
    SSD1306_WriteCommand(0xDB);
    SSD1306_WriteCommand(0x40);
    SSD1306_WriteCommand(0xA4);
    SSD1306_WriteCommand(0xA6);
    SSD1306_WriteCommand(0xAF);
}

void SSD1306_Clear(void) {
    unsigned int i;
    for(i = 0; i < 1024; i++) {
        displayBuffer[i] = 0;
    }
}

void SSD1306_SetCursor(unsigned char x, unsigned char y) {
    SSD1306_WriteCommand(0xB0 + y);
    SSD1306_WriteCommand((x & 0x0F));
    SSD1306_WriteCommand(0x10 + ((x >> 4) & 0x0F));
}

void SSD1306_UpdateScreen(void) {
    unsigned int i;
    for(i = 0; i < 8; i++) {
        SSD1306_SetCursor(0, i);
        unsigned int j;
        for(j = 0; j < 128; j++) {
            SSD1306_WriteData(displayBuffer[i * 128 + j]);
        }
    }
}

void SSD1306_DrawChar(unsigned char x, unsigned char y, char c) {
    unsigned char col;
    unsigned char bitmap;
    if(c < ' ' || c > '~') return;
    c -= ' ';
    for(col = 0; col < 6; col++) {
        bitmap = font5x7[(unsigned char)c][col];
        if(y < 8 && x + col < 128) {
            displayBuffer[y * 128 + x + col] = bitmap;
        }
    }
}

void SSD1306_DrawString(unsigned char x, unsigned char y, char *str) {
    while(*str) {
        SSD1306_DrawChar(x, y, *str);
        x += 6;
        if(x > 122) {
            x = 0;
            y++;
        }
        str++;
    }
}

void SSD1306_FillRect(unsigned char x, unsigned char y, unsigned char w, unsigned char h) {
    unsigned char page, col;
    for(page = y; page < y + h && page < 8; page++) {
        for(col = x; col < x + w && col < 128; col++) {
            displayBuffer[page * 128 + col] = 0xFF;
        }
    }
}

void SSD1306_DrawRect(unsigned char x, unsigned char y, unsigned char w, unsigned char h) {
    unsigned char page, col;
    for(col = x; col < x + w && col < 128; col++) {
        if(y < 8) displayBuffer[y * 128 + col] = 0xFF;
        if(y + h - 1 < 8) displayBuffer[(y + h - 1) * 128 + col] = 0xFF;
    }
    for(page = y; page < y + h && page < 8; page++) {
        if(x < 128) displayBuffer[page * 128 + x] = 0xFF;
        if(x + w - 1 < 128) displayBuffer[page * 128 + x + w - 1] = 0xFF;
    }
}

void NeoPixel_Init(void) {
    P1DIR |= 0x20;
    LED_PIN = 0;
}

void NeoPixel_SendBit(unsigned char bit) {
    if(bit) {
        LED_PIN = 1;
        asm("nop"); asm("nop"); asm("nop"); asm("nop");
        LED_PIN = 0;
        asm("nop");
    } else {
        LED_PIN = 1;
        asm("nop");
        LED_PIN = 0;
        asm("nop"); asm("nop"); asm("nop"); asm("nop");
    }
}

void NeoPixel_SetPixelColor(unsigned char index, unsigned char r, unsigned char g, unsigned char b) {
    unsigned char i;
    for(i = 0; i < 8; i++) {
        NeoPixel_SendBit((g >> (7 - i)) & 0x01);
    }
    for(i = 0; i < 8; i++) {
        NeoPixel_SendBit((r >> (7 - i)) & 0x01);
    }
    for(i = 0; i < 8; i++) {
        NeoPixel_SendBit((b >> (7 - i)) & 0x01);
    }
}

void NeoPixel_Clear(void) {
    unsigned char i;
    for(i = 0; i < NUM_LEDS; i++) {
        NeoPixel_SetPixelColor(i, 0, 0, 0);
    }
}

void NeoPixel_Show(void) {
    LED_PIN = 0;
    Delay_us(50);
}

void buzzerTone(unsigned int freq, unsigned int durationMs) {
    unsigned long start = getSystemTimeMs();
    while((getSystemTimeMs() - start) < durationMs) {
        BUZZER_PIN = 1;
        Delay_us(500000 / freq);
        BUZZER_PIN = 0;
        Delay_us(500000 / freq);
    }
}

void buzzerOff(void) {
    BUZZER_PIN = 0;
}

void playCoinSound(void) {
    buzzerTone(800, 100);
    Delay_ms(50);
    buzzerTone(1000, 150);
    buzzerOff();
}

void playMarioVictory(void) {
    unsigned int notes[] = {523, 659, 784, 1047, 1319, 1568, 1047, 784, 659, 523,
                             659, 784, 1047, 1319, 1568, 1047, 784, 659, 784, 1047, 1319};
    unsigned int durations[] = {150, 150, 150, 150, 300, 300, 150, 150, 150, 150,
                                150, 150, 150, 150, 300, 150, 150, 150, 150, 150, 300};
    unsigned char i;
    for(i = 0; i < 21; i++) {
        buzzerTone(notes[i], durations[i]);
        Delay_ms(30);
    }
    buzzerOff();
}

void playMarioPipeSound(void) {
    unsigned char i;
    for(i = 0; i < 5; i++) {
        buzzerTone(800 - i * 100, 100);
        Delay_ms(50);
    }
    buzzerTone(1200, 50);
    buzzerTone(1000, 50);
    buzzerTone(800, 100);
    buzzerOff();
}

void coinLightEffect(void) {
    unsigned char i;
    for(i = 0; i < NUM_LEDS; i++) {
        NeoPixel_SetPixelColor(i, 255, 215, 0);
    }
    NeoPixel_Show();
    Delay_ms(80);
    for(i = 0; i < NUM_LEDS; i++) {
        NeoPixel_SetPixelColor(i, 0, 0, 0);
    }
    NeoPixel_Show();
}

void updateBreathEffect(void) {
    unsigned long now = getSystemTimeMs();

    if(currentState != STATE_FOCUS) {
        return;
    }

    if(now - lastBreathUpdate > BREATH_INTERVAL_MS) {
        lastBreathUpdate = now;

        if(breathDirection) {
            breathBrightness += BREATH_STEP;
            if(breathBrightness >= 255) {
                breathBrightness = 255;
                breathDirection = 0;
            }
        } else {
            if(breathBrightness >= BREATH_STEP) {
                breathBrightness -= BREATH_STEP;
            } else {
                breathBrightness = 50;
                breathDirection = 1;
            }
        }
    }

    unsigned char i;
    unsigned char r = 0;
    unsigned char g = breathBrightness;
    unsigned char b = 0;
    for(i = 0; i < NUM_LEDS; i++) {
        NeoPixel_SetPixelColor(i, r, g, b);
    }
    NeoPixel_Show();
}

void updateDisplay() {
    SSD1306_Clear();

    char timeStr[8];
    unsigned long remaining = getTimeRemaining();
    sprintf(timeStr, "%02lu:%02lu", remaining / 60000, (remaining % 60000) / 1000);

    if(currentState == STATE_IDLE) {
        SSD1306_DrawString(30, 1, "TOMATO");
        SSD1306_DrawString(25, 3, "Waiting...");
        SSD1306_DrawString(20, 5, timeStr);
    } else if(currentState == STATE_FOCUS) {
        SSD1306_DrawString(35, 0, "FOCUS");
        unsigned char pct = (unsigned char)(100 - (getTimeRemaining() * 100 / FOCUS_DURATION_MS));
        char pctStr[6];
        sprintf(pctStr, "%d%%", pct);
        SSD1306_DrawString(50, 2, pctStr);
        SSD1306_DrawString(10, 4, timeStr);
        SSD1306_DrawRect(14, 7, 100, 6);
        SSD1306_FillRect(14, 7, 100 - (getTimeRemaining() * 100 / FOCUS_DURATION_MS), 6);
    } else if(currentState == STATE_BREAK) {
        SSD1306_DrawString(30, 0, "BREAK");
        SSD1306_DrawString(10, 4, timeStr);
        SSD1306_DrawRect(14, 7, 100, 6);
        SSD1306_FillRect(14, 7, 100 - (getTimeRemaining() * 100 / BREAK_DURATION_MS), 6);
    } else if(currentState == STATE_COMPLETED) {
        SSD1306_DrawString(20, 2, "COMPLETE!");
        SSD1306_DrawString(25, 5, "DONE!");
    }

    SSD1306_UpdateScreen();
}

void startTimer(void) {
    if(timerLocked) return;
    currentState = STATE_FOCUS;
    startTime = getSystemTimeMs();
    timerLocked = 1;
    breathBrightness = 0;
    breathDirection = 1;
    playCoinSound();
    coinLightEffect();
    DEBUG_PRINT("[TOMATO] Timer started - FOCUS mode\r\n");
}

void resetTimer(void) {
    currentState = STATE_IDLE;
    timerLocked = 0;
    breathBrightness = 0;
    breathDirection = 1;
    NeoPixel_Clear();
    NeoPixel_Show();
    buzzerOff();
    SSD1306_Clear();
    SSD1306_UpdateScreen();
    DEBUG_PRINT("[TOMATO] Timer reset - IDLE mode\r\n");
}

unsigned long getTimeRemaining(void) {
    unsigned long elapsed = getSystemTimeMs() - startTime;
    if(currentState == STATE_FOCUS) {
        if(elapsed >= FOCUS_DURATION_MS) return 0;
        return FOCUS_DURATION_MS - elapsed;
    } else if(currentState == STATE_BREAK) {
        if(elapsed >= BREAK_DURATION_MS) return 0;
        return BREAK_DURATION_MS - elapsed;
    }
    return FOCUS_DURATION_MS;
}

void Delay_ms(unsigned int ms) {
    unsigned int i;
    for(i = 0; i < ms; i++) {
        Delay_us(1000);
    }
}

void Delay_us(unsigned int us) {
    unsigned int i;
    for(i = 0; i < us; i++) {
        asm("nop");
        asm("nop");
        asm("nop");
        asm("nop");
        asm("nop");
        asm("nop");
        asm("nop");
        asm("nop");
    }
}

const unsigned char font5x7[96][6] = {
    {0x00,0x00,0x00,0x00,0x00,0x00},
    {0x00,0x00,0x5F,0x00,0x00,0x00},
    {0x00,0x00,0x07,0x00,0x07,0x00},
    {0x14,0x7F,0x14,0x7F,0x14,0x00},
    {0x24,0x2A,0x7F,0x2A,0x12,0x00},
    {0x46,0x26,0x10,0x26,0x46,0x00},
    {0x36,0x49,0x56,0x20,0x50,0x00},
    {0x00,0x07,0x03,0x00,0x00,0x00},
    {0x00,0x3E,0x41,0x00,0x00,0x00},
    {0x00,0x41,0x3E,0x00,0x00,0x00},
    {0x08,0x3E,0x1C,0x3E,0x08,0x00},
    {0x08,0x08,0x3E,0x08,0x08,0x00},
    {0x00,0x80,0x60,0x00,0x00,0x00},
    {0x08,0x08,0x08,0x08,0x08,0x00},
    {0x00,0x60,0x60,0x00,0x00,0x00},
    {0x20,0x10,0x08,0x04,0x02,0x00},
    {0x3E,0x51,0x49,0x45,0x3E,0x00},
    {0x00,0x42,0x7F,0x40,0x00,0x00},
    {0x62,0x51,0x49,0x49,0x46,0x00},
    {0x22,0x41,0x49,0x49,0x36,0x00},
    {0x18,0x14,0x12,0x7F,0x10,0x00},
    {0x27,0x45,0x45,0x45,0x39,0x00},
    {0x3C,0x4A,0x49,0x49,0x30,0x00},
    {0x01,0x71,0x09,0x05,0x03,0x00},
    {0x36,0x49,0x49,0x49,0x36,0x00},
    {0x06,0x49,0x49,0x29,0x1E,0x00},
    {0x00,0x6C,0x6C,0x00,0x00,0x00},
    {0x00,0xEC,0xEC,0x00,0x00,0x00},
    {0x08,0x18,0x30,0x60,0x40,0x00},
    {0x30,0x18,0x0C,0x06,0x02,0x00},
    {0x00,0x7E,0x7E,0x00,0x00,0x00},
    {0x18,0x18,0x18,0x18,0x18,0x00},
    {0x04,0x06,0x18,0x60,0x40,0x00},
    {0x4E,0x51,0x51,0x51,0x32,0x00},
    {0x7E,0x49,0x49,0x49,0x31,0x00},
    {0x7F,0x49,0x49,0x49,0x36,0x00},
    {0x7F,0x48,0x48,0x48,0x30,0x00},
    {0x7F,0x49,0x49,0x49,0x7F,0x00},
    {0x7F,0x09,0x09,0x09,0x01,0x00},
    {0x3E,0x41,0x49,0x49,0x3A,0x00},
    {0x7F,0x08,0x08,0x08,0x7F,0x00},
    {0x41,0x7F,0x41,0x00,0x00,0x00},
    {0x20,0x40,0x41,0x3F,0x01,0x00},
    {0x7F,0x08,0x14,0x22,0x41,0x00},
    {0x7F,0x40,0x40,0x40,0x40,0x00},
    {0x7F,0x02,0x0C,0x02,0x7F,0x00},
    {0x7F,0x04,0x08,0x10,0x7F,0x00},
    {0x3E,0x41,0x41,0x41,0x3E,0x00},
    {0x7F,0x09,0x09,0x09,0x06,0x00},
    {0x3E,0x41,0x49,0x49,0x7A,0x00},
    {0x7F,0x09,0x19,0x29,0x46,0x00},
    {0x26,0x49,0x49,0x49,0x32,0x00},
    {0x01,0x01,0x7F,0x01,0x01,0x00},
    {0x3F,0x40,0x40,0x40,0x3F,0x00},
    {0x1F,0x20,0x40,0x20,0x1F,0x00},
    {0x3F,0x40,0x38,0x40,0x3F,0x00},
    {0x63,0x14,0x08,0x14,0x63,0x00},
    {0x07,0x08,0x70,0x08,0x07,0x00},
    {0x61,0x51,0x49,0x45,0x43,0x00},
    {0x00,0x7F,0x41,0x41,0x00,0x00},
    {0x55,0x2A,0x55,0x2A,0x55,0x00},
    {0x00,0x41,0x41,0x7F,0x00,0x00},
    {0x04,0x02,0x01,0x02,0x04,0x00},
    {0x80,0x80,0x80,0x80,0x80,0x00},
    {0x00,0x01,0x02,0x04,0x00,0x00},
    {0x20,0x54,0x54,0x54,0x78,0x00},
    {0x7F,0x48,0x48,0x48,0x30,0x00},
    {0x38,0x44,0x44,0x44,0x28,0x00},
    {0x38,0x44,0x44,0x48,0x7F,0x00},
    {0x38,0x54,0x54,0x54,0x18,0x00},
    {0x08,0x7E,0x09,0x01,0x02,0x00},
    {0x18,0xA4,0xA4,0xA4,0x7C,0x00},
    {0x7F,0x08,0x04,0x04,0x78,0x00},
    {0x00,0x44,0x7D,0x40,0x00,0x00},
    {0x40,0x80,0x84,0x7D,0x00,0x00},
    {0x7F,0x10,0x28,0x44,0x00,0x00},
    {0x00,0x41,0x7F,0x40,0x00,0x00},
    {0x7C,0x04,0x18,0x04,0x78,0x00},
    {0x7C,0x04,0x04,0x04,0x78,0x00},
    {0x38,0x44,0x44,0x44,0x38,0x00},
    {0xFC,0x44,0x44,0x44,0x38,0x00},
    {0x78,0x44,0x44,0x44,0xFC,0x00},
    {0x38,0x54,0x54,0x54,0x58,0x00},
    {0x08,0x7E,0x09,0x02,0x00,0x00},
    {0x18,0x24,0xA4,0xA4,0x18,0x00},
    {0xFC,0x24,0x24,0x24,0x18,0x00},
    {0x18,0x24,0x24,0xE4,0x18,0x00},
    {0x00,0xFF,0x00,0x00,0x00,0x00},
    {0x24,0x24,0xFC,0x24,0x24,0x00},
    {0x00,0x48,0x5A,0x44,0x00,0x00}
};
