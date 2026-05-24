#ifndef BUZZER_H
#define BUZZER_H

#include "config.h"

// 函数声明
void Buzzer_Init(void);
void Buzzer_Tick(void);
void Buzzer_Beep(uint16_t freq, uint16_t duration);
void Buzzer_PlayAlarmSound(void);
void Buzzer_PlayWarningSound(void);
void Buzzer_PlayNotificationSound(void);
void Buzzer_PlayCoinSound(void);
void Buzzer_PlayMarioPipeSound(void);

#endif // BUZZER_H