#include "stc8g.h"

void main(void)
{
    // P5.4 推挽输出（唯一能用的LED引脚）
    P5M0 |= 0x10; // bit4
    P5M1 &= ~0x10;

    // 输出低电平 → 点亮LED（真正能拉到0V）
    P5 &= ~0x10;

    while(1);
}