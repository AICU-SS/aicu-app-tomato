#include "WS2812.h"

// 全局变量
static uint32_t currentColor = 0;
static uint8_t breathePhase = 0;
static uint8_t breatheEnabled = 0;
static uint8_t flashCounter = 0;
static uint8_t flashEnabled = 0;
static uint32_t flashColor = 0;

/*********************************************************************
 * @fn      WS2812_Init
 *
 * @brief   WS2812B初始化
 */
void WS2812_Init(void)
{
    SET_BIT(WS2812_DIR, WS2812_PIN);
    CLR_BIT(WS2812_PORT, WS2812_PIN);
    currentColor = COLOR_OFF;
}

/*********************************************************************
 * @fn      WS2812_SendByte
 *
 * @brief   发送一个字节到WS2812B (32MHz 8051)
 *
 * 时序要求:
 *   T0H: 0.4us  (约13个周期)
 *   T0L: 0.85us (约27个周期)
 *   T1H: 0.8us  (约26个周期)
 *   T1L: 0.45us (约14个周期)
 */
static void WS2812_SendByte(uint8_t dat)
{
    uint8_t i = 8;
    uint8_t EA_SAVE = EA;
    
    EA = 0; // 关中断保证时序
    
    while(i--)
    {
        if(dat & 0x80)
        {
            // 发送 '1'
            SET_BIT(WS2812_PORT, WS2812_PIN);
            __asm nop nop nop nop nop nop nop nop __endasm;
            __asm nop nop nop nop nop nop nop nop __endasm;
            __asm nop nop nop nop nop nop nop nop __endasm;
            __asm nop nop __endasm;
            CLR_BIT(WS2812_PORT, WS2812_PIN);
            __asm nop nop nop nop nop __endasm;
        }
        else
        {
            // 发送 '0'
            SET_BIT(WS2812_PORT, WS2812_PIN);
            __asm nop nop nop nop nop nop nop __endasm;
            CLR_BIT(WS2812_PORT, WS2812_PIN);
            __asm nop nop nop nop nop nop nop nop __endasm;
            __asm nop nop nop nop nop nop nop nop __endasm;
            __asm nop nop nop nop nop nop nop __endasm;
        }
        dat <<= 1;
    }
    
    EA = EA_SAVE; // 恢复中断
}

/*********************************************************************
 * @fn      WS2812_SetColor
 *
 * @brief   设置LED颜色 (GRB格式)
 */
void WS2812_SetColor(uint32_t color)
{
    uint8_t i;
    
    currentColor = color;
    
    // 发送复位信号 (>50us低电平)
    CLR_BIT(WS2812_PORT, WS2812_PIN);
    halDelayMs(1);
    
    // 发送GRB数据 (每个LED 24位)
    for(i = 0; i < LED_COUNT; i++)
    {
        WS2812_SendByte((uint8_t)(color >> 16)); // G
        WS2812_SendByte((uint8_t)(color >> 8));  // R
        WS2812_SendByte((uint8_t)color);         // B
    }
}

/*********************************************************************
 * @fn      WS2812_SetRGB
 */
void WS2812_SetRGB(uint8_t r, uint8_t g, uint8_t b)
{
    WS2812_SetColor(((uint32_t)g << 16) | ((uint32_t)r << 8) | b);
}

/*********************************************************************
 * @fn      WS2812_BreatheEffect
 *
 * @brief   呼吸灯效果 (0.3Hz正弦波)
 */
void WS2812_BreatheEffect(uint32_t color, uint8_t cycles)
{
    uint8_t i, j;
    uint8_t brightness;
    
    breatheEnabled = 1;
    
    for(j = 0; j < cycles; j++)
    {
        // 渐亮
        for(i = 0; i < 50; i++)
        {
            brightness = (i * i) / 25; // 抛物线曲线
            uint32_t dimColor = 
                (((((color >> 16) & 0xFF) * brightness) / 255) << 16) |
                (((((color >> 8) & 0xFF) * brightness) / 255) << 8) |
                ((((color) & 0xFF) * brightness) / 255);
            WS2812_SetColor(dimColor);
            halDelayMs(15);
        }
        // 渐暗
        for(i = 50; i > 0; i--)
        {
            brightness = (i * i) / 25;
            uint32_t dimColor = 
                (((((color >> 16) & 0xFF) * brightness) / 255) << 16) |
                (((((color >> 8) & 0xFF) * brightness) / 255) << 8) |
                ((((color) & 0xFF) * brightness) / 255);
            WS2812_SetColor(dimColor);
            halDelayMs(15);
        }
    }
    
    breatheEnabled = 0;
}

/*********************************************************************
 * @fn      WS2812_FlashEffect
 *
 * @brief   闪烁效果
 */
void WS2812_FlashEffect(uint32_t color, uint8_t speed)
{
    static uint8_t flashState = 0;
    
    flashCounter++;
    if(flashCounter >= speed)
    {
        flashCounter = 0;
        flashState = !flashState;
        
        if(flashState)
        {
            WS2812_SetColor(color);
        }
        else
        {
            WS2812_SetColor(currentColor);
        }
    }
}

/*********************************************************************
 * @fn      WS2812_CoinEffect
 *
 * @brief   金币灯效 - 快速闪烁
 */
void WS2812_CoinEffect(void)
{
    uint8_t i;
    
    for(i = 0; i < 3; i++)
    {
        WS2812_SetColor(COLOR_YELLOW);
        halDelayMs(50);
        WS2812_SetColor(COLOR_OFF);
        halDelayMs(50);
    }
}

/*********************************************************************
 * @fn      WS2812_Update
 */
void WS2812_Update(void)
{
    // 持续效果更新
}