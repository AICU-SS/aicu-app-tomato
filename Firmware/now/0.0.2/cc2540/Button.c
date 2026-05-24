#include "Button.h"
#include "StateMachine.h"
#include "Buzzer.h"

// 按键状态
static uint8_t buttonState = 1;           // 当前状态
static uint8_t lastButtonState = 1;       // 上次状态
static uint16_t debounceCounter = 0;      // 消抖计数器
static uint32_t pressStartTime = 0;       // 按下开始时间
static uint32_t pressDuration = 0;        // 按下持续时间
static uint8_t buttonPressed = 0;         // 是否按下
static ButtonEvent pendingEvent = BUTTON_NONE;
static uint32_t lastActivityTime = 0;

/*********************************************************************
 * @fn      Button_Init
 */
void Button_Init(void)
{
    CLR_BIT(BUTTON_DIR, BUTTON_PIN);  // 输入
    buttonState = 1;
    lastButtonState = 1;
}

/*********************************************************************
 * @fn      Button_Scan
 *
 * @brief   按键扫描 (主循环调用)
 */
void Button_Scan(void)
{
    uint8_t currentState = GET_BIT(BUTTON_PORT, BUTTON_PIN) ? 1 : 0;
    
    // 消抖处理
    if(currentState != lastButtonState)
    {
        debounceCounter = DEBOUNCE_MS / 10;
    }
    
    lastButtonState = currentState;
    
    if(debounceCounter > 0)
    {
        debounceCounter--;
        if(debounceCounter == 0)
        {
            buttonState = currentState;
        }
    }
    
    // 按键按下检测 (低电平有效)
    if(buttonState == 0 && !buttonPressed)
    {
        buttonPressed = 1;
        pressStartTime = 0;
        lastActivityTime = 0;
        StateMachine_ResetIdleTimer();
    }
    
    // 按键释放检测
    if(buttonState == 1 && buttonPressed)
    {
        buttonPressed = 0;
        
        // 判断按键类型
        if(pressDuration < SHORT_PRESS_MAX / 10)
        {
            pendingEvent = BUTTON_SHORT_PRESS;
            StateMachine_StartFocus();
        }
        else if(pressDuration < LONG_PRESS_MID / 10)
        {
            pendingEvent = BUTTON_LONG_PRESS_3S;
            Buzzer_PlayMarioPipeSound();
        }
        else
        {
            pendingEvent = BUTTON_LONG_PRESS_7S;
            Buzzer_PlayAlarmSound();
            // 软复位
            WDCTL = 0xB0; // 触发看门狗复位
        }
        
        pressDuration = 0;
    }
}

/*********************************************************************
 * @fn      Button_Tick
 *
 * @brief   10ms滴答
 */
void Button_Tick(void)
{
    if(buttonPressed)
    {
        pressDuration++;
    }
    lastActivityTime++;
}

/*********************************************************************
 * @fn      Button_GetEvent
 */
ButtonEvent Button_GetEvent(void)
{
    ButtonEvent evt = pendingEvent;
    pendingEvent = BUTTON_NONE;
    return evt;
}

/*********************************************************************
 * @fn      Button_GetLastActivityTime
 */
uint32_t Button_GetLastActivityTime(void)
{
    return lastActivityTime;
}