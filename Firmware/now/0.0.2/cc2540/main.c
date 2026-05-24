#include "config.h"
#include "StateMachine.h"
#include "WS2812.h"
#include "Button.h"
#include "Buzzer.h"
#include "SSD1306.h"
#include "DHT11.h"
#include "ScreenSaver.h"
#include "PowerManager.h"

// 全局变量
static uint16_t sysTick = 0;
static uint32_t idleTime = 0;

// 函数声明
void initSystem(void);
void initGPIO(void);
void initTimer(void);
void halDelayMs(uint16_t ms);

/*********************************************************************
 * @fn      main
 *
 * @brief   主程序入口
 *
 * @return  none
 */
void main(void)
{
    // 系统初始化
    initSystem();
    
    // 各模块初始化
    StateMachine_Init();
    WS2812_Init();
    Button_Init();
    Buzzer_Init();
    SSD1306_Init();
    DHT11_Init();
    ScreenSaver_Init();
    PowerManager_Init();
    
    // 开机音效和动画
    Buzzer_PlayMarioPipeSound();
    SSD1306_DrawWelcome();
    WS2812_BreatheEffect(COLOR_GREEN, 3);
    
    // 主循环
    while(1)
    {
        // 按键扫描
        Button_Scan();
        
        // 状态机更新
        StateMachine_Update();
        
        // LED效果更新
        WS2812_Update();
        
        // 显示更新
        SSD1306_Update();
        
        // 屏保检测
        if(Button_GetLastActivityTime() > SCREENSAVER_TIME * 100)
        {
            ScreenSaver_Run();
        }
        
        // 低功耗处理
        PowerManager_EnterSleep();
    }
}

/*********************************************************************
 * @fn      initSystem
 *
 * @brief   系统时钟和基础外设初始化
 *
 * @return  none
 */
void initSystem(void)
{
    // 设置系统时钟为32MHz (外部晶振)
    CLKCONCMD = 0x80;        // 32MHz XOSC
    while(CLKCONSTA & 0x40); // 等待时钟稳定
    
    // 初始化GPIO
    initGPIO();
    
    // 初始化定时器
    initTimer();
    
    // 使能全局中断
    EA = 1;
}

/*********************************************************************
 * @fn      initGPIO
 *
 * @brief   GPIO方向初始化
 *
 * @return  none
 */
void initGPIO(void)
{
    // P0口配置
    P0DIR = 0xFA;  // 11111010: P0_0(入), P0_1(出), P0_2(入), P0_3-P0_7(出)
    P0INP = 0x05;  // P0_0, P0_2 上拉
    
    // P1口配置
    P1DIR = 0x03;  // P1_0, P1_1 输出
    P1INP = 0x00;
    
    // P2口配置 (调试接口保持默认)
    P2DIR = 0x00;
}

/*********************************************************************
 * @fn      initTimer
 *
 * @brief   定时器1初始化 - 10ms系统滴答
 *
 * @return  none
 */
void initTimer(void)
{
    // 定时器1: 16位定时器，自由运行模式
    T1CTL = 0x00;          // 停止定时器
    T1CCTL0 = 0x44;        // 比较模式，中断使能
    T1CC0L = 0x40;         // 32MHz / 128 = 250kHz, 2500计数 = 10ms
    T1CC0H = 0x09;
    T1CTL = 0x0C;          // 128分频，启动定时器
    
    T1IE = 1;              // 使能定时器1中断
}

/*********************************************************************
 * @fn      halDelayMs
 *
 * @brief   毫秒级延时函数
 *
 * @param   ms - 延时毫秒数
 *
 * @return  none
 */
void halDelayMs(uint16_t ms)
{
    uint16_t i, j;
    for(i = 0; i < ms; i++)
        for(j = 0; j < 2100; j++); // 32MHz下约1ms
}

/*********************************************************************
 * @fn      Timer1_ISR
 *
 * @brief   定时器1中断服务程序 - 10ms滴答
 *
 * @return  none
 */
#pragma vector = T1_VECTOR
__interrupt void Timer1_ISR(void)
{
    T1STAT &= ~0x01;       // 清除中断标志
    
    sysTick++;
    idleTime++;
    
    // 更新各模块计时
    Button_Tick();
    StateMachine_Tick();
    Buzzer_Tick();
    ScreenSaver_Tick();
}