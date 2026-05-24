// PowerManager.c
#include "PowerManager.h"
#include "config.h"

void PowerManager_Init(void)
{
    // 配置睡眠模式
    SLEEPCMD = 0x00;
}

void PowerManager_EnterSleep(void)
{
    // 进入空闲模式 (PM0)
    PCON |= 0x01;
    __asm nop __endasm;
}

void PowerManager_SetSleepMode(uint8_t mode)
{
    SLEEPCMD = mode;
}
