#ifndef BUTTON_H
#define BUTTON_H

#include "config.h"

// 按键事件
typedef enum {
    BUTTON_NONE,
    BUTTON_SHORT_PRESS,
    BUTTON_LONG_PRESS_3S,
    BUTTON_LONG_PRESS_7S
} ButtonEvent;

// 函数声明
void Button_Init(void);
void Button_Scan(void);
void Button_Tick(void);
ButtonEvent Button_GetEvent(void);
uint32_t Button_GetLastActivityTime(void);

#endif // BUTTON_H