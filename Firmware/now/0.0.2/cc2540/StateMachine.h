#ifndef STATEMACHINE_H
#define STATEMACHINE_H

#include "config.h"

// 状态定义
typedef enum {
    STATE_IDLE,            // 待机状态
    STATE_FOCUS,           // 专注状态
    STATE_FOCUS_WARNING,   // 专注结束警告
    STATE_BREAK,           // 休息状态
    STATE_BREAK_REMIND     // 休息后提醒
} SystemState;

// 函数声明
void StateMachine_Init(void);
void StateMachine_Update(void);
void StateMachine_Tick(void);
void StateMachine_StartFocus(void);
void StateMachine_Reset(void);
SystemState StateMachine_GetState(void);
uint16_t StateMachine_GetRemainingTime(void);
void StateMachine_ResetIdleTimer(void);

#endif // STATEMACHINE_H