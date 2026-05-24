#include "Buzzer.h"

// 音效状态
static uint16_t beepCounter = 0;
static uint16_t beepDuration = 0;
static uint8_t beepEnabled = 0;
static uint8_t soundSequence = 0;
static uint8_t soundType = 0;

/*********************************************************************
 * @fn      Buzzer_Init
 */
void Buzzer_Init(void)
{
    SET_BIT(BUZZER_DIR, BUZZER_PIN);
    CLR_BIT(BUZZER_PORT, BUZZER_PIN);
}

/*********************************************************************
 * @fn      Buzzer_Beep
 *
 * @brief   简单蜂鸣
 */
void Buzzer_Beep(uint16_t freq, uint16_t duration)
{
    uint16_t i, j;
    uint16_t period = 500000 / freq; // 半周期(us)
    
    for(i = 0; i < duration; i++)
    {
        SET_BIT(BUZZER_PORT, BUZZER_PIN);
        for(j = 0; j < period * 2; j++);
        CLR_BIT(BUZZER_PORT, BUZZER_PIN);
        for(j = 0; j < period * 2; j++);
    }
}

/*********************************************************************
 * @fn      Buzzer_PlayAlarmSound
 *
 * @brief   报警音 - 急促三连
 */
void Buzzer_PlayAlarmSound(void)
{
    uint8_t i;
    for(i = 0; i < 3; i++)
    {
        Buzzer_Beep(2000, 100);
        halDelayMs(50);
    }
}

/*********************************************************************
 * @fn      Buzzer_PlayWarningSound
 *
 * @brief   警告音 - 单次长鸣
 */
void Buzzer_PlayWarningSound(void)
{
    Buzzer_Beep(1500, 500);
}

/*********************************************************************
 * @fn      Buzzer_PlayNotificationSound
 *
 * @brief   通知音 - 轻快双响
 */
void Buzzer_PlayNotificationSound(void)
{
    Buzzer_Beep(1000, 100);
    halDelayMs(100);
    Buzzer_Beep(1200, 100);
}

/*********************************************************************
 * @fn      Buzzer_PlayCoinSound
 *
 * @brief   金币音效 - 经典游戏音效
 */
void Buzzer_PlayCoinSound(void)
{
    // 上升音阶
    Buzzer_Beep(880, 80);   // A5
    halDelayMs(30);
    Buzzer_Beep(1109, 80);  // C#6
    halDelayMs(30);
    Buzzer_Beep(1319, 150); // E6
}

/*********************************************************************
 * @fn      Buzzer_PlayMarioPipeSound
 *
 * @brief   马里奥管道音效 - 下降音阶
 */
void Buzzer_PlayMarioPipeSound(void)
{
    Buzzer_Beep(659, 100);  // E5
    halDelayMs(50);
    Buzzer_Beep(523, 100);  // C5
    halDelayMs(50);
    Buzzer_Beep(392, 150);  // G4
    halDelayMs(50);
    Buzzer_Beep(330, 200);  // E4
}

/*********************************************************************
 * @fn      Buzzer_Tick
 */
void Buzzer_Tick(void)
{
    // 非阻塞音效处理
}