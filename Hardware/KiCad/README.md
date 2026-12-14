# tomato-fw Hardware/KiCad — 物理层占位

> 本目录是 tomato-fw 三层截断里 **🔵 第一级·物理层** 的锚点位置。

## 当前状态：学习临时文件已归档

2026-12-14：原 KiCad 工程（esp32s3 学习模板 + FocusGuard_Tomato_Light 学习稿）已归档到：

`
e:\code\AICU-SS\_archive\tomato-fw-kicad-learning-2026-12-14\
`

归档原因：用户明确标注"学习临时文件"，不是番茄灯正式硬件实现。

## 为什么保留这个目录（占位）

- tomato-fw 在全组织三层截断里承担"番茄灯硬件实现域"定位
- 物理层锚点不能消失——否则三层对齐断裂，新人看到 README 里的物理层位置变成"无"会困惑
- 正式硬件设计待后续立项，本目录为预期回填位置

## 番茄灯硬件的物理层锚点（当前实际在 Firmware/）

| 物理层模块 | 真实位置 |
|---|---|
| ESP32-S3 GPIO 按键驱动 | Firmware/now/v1.0.1/esp32/ButtonManager.cpp |
| ESP32 GPIO 蜂鸣器 | Firmware/now/v1.0.1/esp32/BuzzerManager.cpp |
| PWM LED 呼吸灯 | Firmware/now/v1.0.1/esp32/LEDManager.cpp |
| SSD1306 软件 SPI | Firmware/now/v1.0.1/esp32/DisplayManager.cpp |
| DHT11 + PIR + HC-SR04 | Firmware/now/v1.0.1/esp32/SensorManager.cpp |

> 和 tarski Schematics / sseed firmware / cane-fw hc_sr04.c 同类——都是物理层实现。
