# tomato-fw/doc - 设计说明文档

> 本目录内容: 🏷️ 设计参考（不直接约束代码实现）。
> 现行规约 = Firmware/now/v1.0.1/esp32/ 源码本身 + Hardware/KiCad/ 原理图。
> 规约链上游 = 主仓 specs/aicu_hal.h（硬件抽象层接口）。

## 文件清单

| 文件 | 性质 | 说明 |
|---|---|---|
| pinout.md | 🔵 物理层 | GPIO 引脚分配（DHT11=7, PIR, RGB LED, 蜂鸣器...） |
| design_decisions.md | 🏷️ 设计决策 | ESP32 vs CC2540 选型、传感器版本方向 |
| how2use.md | 🏷️ 使用指南 | 烧录步骤、Web 配置、AP 热点 |

## 三层截断对应

| doc 里的内容 | 对应 firmware |
|---|---|
| pinout | Firmware/now/v1.0.1/esp32/config.h + ButtonManager.cpp + BuzzerManager.cpp |
| design_decisions | Hardware/KiCad/FocusGuard_Tomato_Light.kicad_sch |

## 固件内部文档

Firmware/now/v1.0.1/esp32/doc/ 下还有固件运行时产生的内部文档（API 说明、错误分析、更新日志），属于 🏷️ 参考。