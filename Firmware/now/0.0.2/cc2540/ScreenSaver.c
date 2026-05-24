#include "ScreenSaver.h"
#include "SSD1306.h"

// 流星雨粒子
typedef struct {
    uint8_t x;
    uint8_t y;
    uint8_t speed;
    uint8_t active;
} Meteor;

#define METEOR_COUNT 8
static Meteor meteors[METEOR_COUNT];
static uint16_t frameCounter = 0;

/*********************************************************************
 * @fn      ScreenSaver_Init
 */
void ScreenSaver_Init(void)
{
    uint8_t i;
    for(i = 0; i < METEOR_COUNT; i++)
    {
        meteors[i].active = 0;
    }
}

/*********************************************************************
 * @fn      ScreenSaver_SpawnMeteor
 *
 * @brief   生成新流星
 */
static void ScreenSaver_SpawnMeteor(void)
{
    uint8_t i;
    for(i = 0; i < METEOR_COUNT; i++)
    {
        if(!meteors[i].active)
        {
            meteors[i].x = rand() % 128;
            meteors[i].y = 0;
            meteors[i].speed = 1 + (rand() % 3);
            meteors[i].active = 1;
            break;
        }
    }
}

/*********************************************************************
 * @fn      ScreenSaver_UpdateMeteors
 *
 * @brief   更新流星位置
 */
static void ScreenSaver_UpdateMeteors(void)
{
    uint8_t i;
    
    for(i = 0; i < METEOR_COUNT; i++)
    {
        if(meteors[i].active)
        {
            // 清除旧位置
            SSD1306_DrawPixel(meteors[i].x, meteors[i].y, 0);
            SSD1306_DrawPixel(meteors[i].x - 1, meteors[i].y - 1, 0);
            
            // 更新位置
            meteors[i].y += meteors[i].speed;
            meteors[i].x -= 1; // 倾斜下落
            
            // 边界检查
            if(meteors[i].y >= 64 || meteors[i].x >= 128)
            {
                meteors[i].active = 0;
            }
            else
            {
                // 绘制新位置和拖尾
                SSD1306_DrawPixel(meteors[i].x, meteors[i].y, 1);
                SSD1306_DrawPixel(meteors[i].x - 1, meteors[i].y - 1, 1);
            }
        }
    }
}

/*********************************************************************
 * @fn      ScreenSaver_DrawRain
 *
 * @brief   绘制下雨效果
 */
static void ScreenSaver_DrawRain(void)
{
    static uint8_t rainDrops[32] = {0};
    uint8_t i;
    
    for(i = 0; i < 32; i++)
    {
        if(rainDrops[i])
        {
            SSD1306_DrawPixel(i * 4, rainDrops[i] + 10, 0);
            rainDrops[i]++;
            if(rainDrops[i] >= 54) rainDrops[i] = 0;
        }
        
        if((rand() % 10) == 0 && !rainDrops[i])
        {
            rainDrops[i] = 10;
        }
        
        if(rainDrops[i])
        {
            SSD1306_DrawPixel(i * 4, rainDrops[i] + 10, 1);
        }
    }
}

/*********************************************************************
 * @fn      ScreenSaver_Run
 */
void ScreenSaver_Run(void)
{
    frameCounter++;
    
    if(frameCounter % 5 == 0)
    {
        // 随机生成流星
        if((rand() % 5) == 0)
        {
            ScreenSaver_SpawnMeteor();
        }
        
        ScreenSaver_UpdateMeteors();
        ScreenSaver_DrawRain();
        SSD1306_Display();
    }
}

/*********************************************************************
 * @fn      ScreenSaver_Tick
 */
void ScreenSaver_Tick(void)
{
    // 计时
}