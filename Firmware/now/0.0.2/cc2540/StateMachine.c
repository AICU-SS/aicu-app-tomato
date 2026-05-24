#include "StateMachine.h"
#include "WS2812.h"
#include "Buzzer.h"
#include "SSD1306.h"
#include "DHT11.h"

// 状态变量
static SystemState currentState = STATE_IDLE;
static uint32_t stateTimer = 0;
static uint32_t idleTimer = 0;
static uint8_t remindCount = 0;
static uint8_t focusMinutes = FOCUS_DURATION;
static uint8_t breakMinutes = BREAK_DURATION;

/*********************************************************************
 * @fn      StateMachine_Init
 *
 * @brief   状态机初始化
 */
void StateMachine_Init(void)
{
    currentState = STATE_IDLE;
    stateTimer = 0;
    idleTimer = 0;
    remindCount = 0;
}

/*********************************************************************
 * @fn      StateMachine_StartFocus
 *
 * @brief   开始专注模式
 */
void StateMachine_StartFocus(void)
{
    currentState = STATE_FOCUS;
    stateTimer = focusMinutes * 60 * 100UL; // 转换为10ms单位
    idleTimer = 0;
    remindCount = 0;
    
    WS2812_SetColor(COLOR_GREEN);
    Buzzer_PlayCoinSound();
    SSD1306_ShowFocusMode(stateTimer);
}

/*********************************************************************
 * @fn      StateMachine_Reset
 *
 * @brief   重置到待机状态
 */
void StateMachine_Reset(void)
{
    currentState = STATE_IDLE;
    stateTimer = 0;
    idleTimer = 0;
    remindCount = 0;
    
    WS2812_SetColor(COLOR_OFF);
    SSD1306_ShowIdleMode();
}

/*********************************************************************
 * @fn      StateMachine_Tick
 *
 * @brief   10ms滴答更新
 */
void StateMachine_Tick(void)
{
    if(stateTimer > 0)
    {
        stateTimer--;
    }
    
    idleTimer++;
    
    // 状态超时处理
    switch(currentState)
    {
        case STATE_FOCUS:
            if(stateTimer == WARNING_BEFORE_END * 100)
            {
                // 结束前15秒警告
                currentState = STATE_FOCUS_WARNING;
                WS2812_FlashEffect(COLOR_RED, 50);
                Buzzer_PlayWarningSound();
            }
            else if(stateTimer == 0)
            {
                // 进入休息模式
                currentState = STATE_BREAK;
                stateTimer = breakMinutes * 60 * 100UL;
                WS2812_SetColor(COLOR_BLUE);
                Buzzer_PlayNotificationSound();
                SSD1306_ShowBreakMode(stateTimer);
            }
            break;
            
        case STATE_FOCUS_WARNING:
            if(stateTimer == 0)
            {
                currentState = STATE_BREAK;
                stateTimer = breakMinutes * 60 * 100UL;
                WS2812_SetColor(COLOR_BLUE);
                SSD1306_ShowBreakMode(stateTimer);
            }
            break;
            
        case STATE_BREAK:
            if(stateTimer == 0)
            {
                currentState = STATE_BREAK_REMIND;
                stateTimer = REMIND_INTERVAL * 100UL;
                remindCount = 0;
            }
            break;
            
        case STATE_BREAK_REMIND:
            if(stateTimer == 0 && remindCount < REMIND_COUNT)
            {
                // 每分钟提醒
                WS2812_FlashEffect(COLOR_YELLOW, 50);
                Buzzer_PlayNotificationSound();
                remindCount++;
                stateTimer = REMIND_INTERVAL * 100UL;
            }
            else if(remindCount >= REMIND_COUNT)
            {
                StateMachine_Reset();
            }
            break;
            
        case STATE_IDLE:
            // 空闲提醒
            if(idleTimer == IDLE_REMIND_1 * 60 * 100UL)
            {
                Buzzer_PlayNotificationSound();
                WS2812_FlashEffect(COLOR_YELLOW, 30);
            }
            else if(idleTimer == IDLE_REMIND_2 * 60 * 100UL)
            {
                // 软关机提示
                Buzzer_PlayAlarmSound();
                WS2812_FlashEffect(COLOR_RED, 100);
            }
            break;
    }
}

/*********************************************************************
 * @fn      StateMachine_Update
 *
 * @brief   主循环更新
 */
void StateMachine_Update(void)
{
    // 更新显示
    if(currentState == STATE_FOCUS || currentState == STATE_FOCUS_WARNING)
    {
        SSD1306_ShowFocusMode(stateTimer);
    }
    else if(currentState == STATE_BREAK || currentState == STATE_BREAK_REMIND)
    {
        SSD1306_ShowBreakMode(stateTimer);
    }
    
    // 温度检测
    if(DHT11_GetTemperature() >= HIGH_TEMP_THRESHOLD)
    {
        WS2812_FlashEffect(COLOR_ORANGE, 20);
    }
}

/*********************************************************************
 * @fn      StateMachine_GetState
 */
SystemState StateMachine_GetState(void)
{
    return currentState;
}

/*********************************************************************
 * @fn      StateMachine_GetRemainingTime
 */
uint16_t StateMachine_GetRemainingTime(void)
{
    return (uint16_t)(stateTimer / 100); // 转换为秒
}

/*********************************************************************
 * @fn      StateMachine_ResetIdleTimer
 */
void StateMachine_ResetIdleTimer(void)
{
    idleTimer = 0;
}