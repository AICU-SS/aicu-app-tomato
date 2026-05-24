#include "SSD1306.h"
#include "DHT11.h"
#include "font.h"

// 显示缓冲区 (128x64 = 1024 bytes)
static uint8_t buffer[1024];

/*********************************************************************
 * @fn      SSD1306_SPI_Write
 *
 * @brief   SPI软件模拟写一个字节
 */
static void SSD1306_SPI_Write(uint8_t data)
{
    uint8_t i;
    
    for(i = 0; i < 8; i++)
    {
        CLR_BIT(OLED_SCK_PORT, OLED_SCK_PIN);
        
        if(data & 0x80)
            SET_BIT(OLED_MOSI_PORT, OLED_MOSI_PIN);
        else
            CLR_BIT(OLED_MOSI_PORT, OLED_MOSI_PIN);
            
        SET_BIT(OLED_SCK_PORT, OLED_SCK_PIN);
        data <<= 1;
    }
}

/*********************************************************************
 * @fn      SSD1306_WriteCmd
 *
 * @brief   写命令
 */
static void SSD1306_WriteCmd(uint8_t cmd)
{
    if(OLED_CS_PIN != 0xFF) CLR_BIT(OLED_CS_PORT, OLED_CS_PIN);
    CLR_BIT(OLED_DC_PORT, OLED_DC_PIN);  // 命令模式
    SSD1306_SPI_Write(cmd);
    if(OLED_CS_PIN != 0xFF) SET_BIT(OLED_CS_PORT, OLED_CS_PIN);
}

/*********************************************************************
 * @fn      SSD1306_WriteData
 *
 * @brief   写数据
 */
static void SSD1306_WriteData(uint8_t data)
{
    if(OLED_CS_PIN != 0xFF) CLR_BIT(OLED_CS_PORT, OLED_CS_PIN);
    SET_BIT(OLED_DC_PORT, OLED_DC_PIN);  // 数据模式
    SSD1306_SPI_Write(data);
    if(OLED_CS_PIN != 0xFF) SET_BIT(OLED_CS_PORT, OLED_CS_PIN);
}

/*********************************************************************
 * @fn      SSD1306_Init
 */
void SSD1306_Init(void)
{
    // GPIO初始化
    SET_BIT(OLED_SCK_DIR, OLED_SCK_PIN);
    SET_BIT(OLED_MOSI_DIR, OLED_MOSI_PIN);
    SET_BIT(OLED_DC_DIR, OLED_DC_PIN);
    SET_BIT(OLED_RST_DIR, OLED_RST_PIN);
    if(OLED_CS_PIN != 0xFF) SET_BIT(OLED_CS_DIR, OLED_CS_PIN);
    
    // 硬件复位
    CLR_BIT(OLED_RST_PORT, OLED_RST_PIN);
    halDelayMs(10);
    SET_BIT(OLED_RST_PORT, OLED_RST_PIN);
    halDelayMs(10);
    
    // 初始化命令序列
    SSD1306_WriteCmd(0xAE);  // 关闭显示
    SSD1306_WriteCmd(0xD5);  // 设置时钟分频因子,震荡频率
    SSD1306_WriteCmd(0x80);  // [3:0],分频因子;[7:4],震荡频率
    SSD1306_WriteCmd(0xA8);  // 设置驱动路数
    SSD1306_WriteCmd(0x3F);  // 默认0x3F(1/64)
    SSD1306_WriteCmd(0xD3);  // 设置显示偏移
    SSD1306_WriteCmd(0x00);  // 无偏移
    SSD1306_WriteCmd(0x40);  // 设置显示开始行 [5:0],行数
    SSD1306_WriteCmd(0x8D);  // 电荷泵设置
    SSD1306_WriteCmd(0x14);  // 开启电荷泵
    SSD1306_WriteCmd(0x20);  // 设置内存地址模式
    SSD1306_WriteCmd(0x02);  // 页地址模式
    SSD1306_WriteCmd(0xA1);  // 段重定义设置,bit0:0,0->0;1,127->0
    SSD1306_WriteCmd(0xC8);  // COM扫描方向;bit3:0,普通模式;1,重定义模式
    SSD1306_WriteCmd(0xDA);  // 设置COM硬件引脚配置
    SSD1306_WriteCmd(0x12);
    SSD1306_WriteCmd(0x81);  // 对比度设置
    SSD1306_WriteCmd(0xCF);
    SSD1306_WriteCmd(0xD9);  // 设置预充电周期
    SSD1306_WriteCmd(0xF1);
    SSD1306_WriteCmd(0xDB);  // 设置VCOMH取消选择级别
    SSD1306_WriteCmd(0x30);
    SSD1306_WriteCmd(0xA4);  // 全局显示开启;bit0:1,开启;0,关闭
    SSD1306_WriteCmd(0xA6);  // 设置显示方式;bit0:1,反相显示;0,正常
    SSD1306_WriteCmd(0xAF);  // 开启显示
    
    SSD1306_Clear();
    SSD1306_Display();
}

/*********************************************************************
 * @fn      SSD1306_Clear
 */
void SSD1306_Clear(void)
{
    uint16_t i;
    for(i = 0; i < 1024; i++)
        buffer[i] = 0;
}

/*********************************************************************
 * @fn      SSD1306_Display
 */
void SSD1306_Display(void)
{
    uint8_t page, col;
    
    for(page = 0; page < 8; page++)
    {
        SSD1306_WriteCmd(0xB0 + page);
        SSD1306_WriteCmd(0x00);
        SSD1306_WriteCmd(0x10);
        
        for(col = 0; col < 128; col++)
        {
            SSD1306_WriteData(buffer[page * 128 + col]);
        }
    }
}

/*********************************************************************
 * @fn      SSD1306_DrawPixel
 */
void SSD1306_DrawPixel(uint8_t x, uint8_t y, uint8_t color)
{
    if(x >= OLED_WIDTH || y >= OLED_HEIGHT) return;
    
    if(color)
        buffer[x + (y / 8) * 128] |= (1 << (y & 7));
    else
        buffer[x + (y / 8) * 128] &= ~(1 << (y & 7));
}

/*********************************************************************
 * @fn      SSD1306_DrawChar
 */
void SSD1306_DrawChar(uint8_t x, uint8_t y, char c, uint8_t size)
{
    uint8_t i, j;
    c -= ' ';
    
    for(i = 0; i < 6; i++)
    {
        uint8_t line = (size == 1) ? font6x8[c][i] : font12x16[c*2+i/2];
        for(j = 0; j < 8*size; j++)
        {
            if(line & (1 << j))
            {
                SSD1306_DrawPixel(x + i*size, y + j, 1);
                if(size == 2)
                {
                    SSD1306_DrawPixel(x + i*size + 1, y + j, 1);
                    SSD1306_DrawPixel(x + i*size, y + j + 1, 1);
                    SSD1306_DrawPixel(x + i*size + 1, y + j + 1, 1);
                }
            }
        }
    }
}

/*********************************************************************
 * @fn      SSD1306_DrawString
 */
void SSD1306_DrawString(uint8_t x, uint8_t y, char *str, uint8_t size)
{
    while(*str)
    {
        SSD1306_DrawChar(x, y, *str++, size);
        x += 6 * size;
    }
}

/*********************************************************************
 * @fn      SSD1306_ShowIdleMode
 */
void SSD1306_ShowIdleMode(void)
{
    char buf[16];
    
    SSD1306_Clear();
    SSD1306_DrawString(30, 0, "TOMATO", 2);
    SSD1306_DrawString(35, 20, "LIGHT", 2);
    SSD1306_DrawString(20, 40, "按按键开始专注", 1);
    
    SSD1306_ShowTemperature(DHT11_GetTemperature(), DHT11_GetHumidity());
    
    SSD1306_Display();
}

/*********************************************************************
 * @fn      SSD1306_ShowFocusMode
 */
void SSD1306_ShowFocusMode(uint32_t timer)
{
    char buf[16];
    uint16_t minutes = (uint16_t)(timer / 6000);
    uint16_t seconds = (uint16_t)((timer % 6000) / 100);
    
    SSD1306_Clear();
    SSD1306_DrawString(10, 0, "专注模式", 2);
    
    sprintf(buf, "%02d:%02d", minutes, seconds);
    SSD1306_DrawString(30, 25, buf, 2);
    
    SSD1306_ShowTemperature(DHT11_GetTemperature(), DHT11_GetHumidity());
    
    SSD1306_Display();
}

/*********************************************************************
 * @fn      SSD1306_ShowBreakMode
 */
void SSD1306_ShowBreakMode(uint32_t timer)
{
    char buf[16];
    uint16_t minutes = (uint16_t)(timer / 6000);
    uint16_t seconds = (uint16_t)((timer % 6000) / 100);
    
    SSD1306_Clear();
    SSD1306_DrawString(10, 0, "休息模式", 2);
    
    sprintf(buf, "%02d:%02d", minutes, seconds);
    SSD1306_DrawString(30, 25, buf, 2);
    
    SSD1306_ShowTemperature(DHT11_GetTemperature(), DHT11_GetHumidity());
    
    SSD1306_Display();
}

/*********************************************************************
 * @fn      SSD1306_ShowTemperature
 */
void SSD1306_ShowTemperature(int8_t temp, uint8_t humi)
{
    char buf[16];
    sprintf(buf, "%dC %d%%RH", temp, humi);
    SSD1306_DrawString(0, 56, buf, 1);
}

/*********************************************************************
 * @fn      SSD1306_DrawWelcome
 */
void SSD1306_DrawWelcome(void)
{
    SSD1306_Clear();
    SSD1306_DrawString(20, 10, "TomatoLight", 1);
    SSD1306_DrawString(25, 30, "CC2540", 2);
    SSD1306_DrawString(30, 50, "v1.0.0", 1);
    SSD1306_Display();
    halDelayMs(2000);
}

/*********************************************************************
 * @fn      SSD1306_Update
 */
void SSD1306_Update(void)
{
    // 显示刷新
}