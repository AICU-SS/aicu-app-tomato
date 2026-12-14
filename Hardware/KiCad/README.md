# Hardware/KiCad - 番茄灯硬件设计

## 🔵 第一级·物理层

本目录包含 FocusGuard 番茄灯的 KiCad 原理图（.kicad_sch）和 PCB 布局（.kicad_pcb）。
这是 AICU-SS 架构在"传感器节点"形态下的物理层实现。

## 文件清单

| 文件 | 说明 |
|---|---|
| FocusGuard_Tomato_Light.kicad_sch | 主原理图 |
| FocusGuard_Tomato_Light.kicad_pcb | PCB 布局 |
| main.kicad_sch | 主控电路 |
| AICU_Sensing.kicad_sch | 传感子电路（DHT11 + PIR + HC-SR04） |
| RGB_Output.kicad_sch | LED 驱动 |
| Power.kicad_sch | 电源 |
| esp32s3.kicad_sch / .kicad_prl / .kicad_pro | ESP32-S3 模块 |
| CC2540_MCU.kicad_sch | CC2540 备选主控（已弃用） |

## 和 tarski Schematics 的关系

本仓 Hardware/KiCad/ vs aicu-ref-tarski/third_party/Tarski-Schematics/：
- 共同点：都是 🔵 物理层，都是 KiCad 原理图
- 差异：tarski 是 RC 膜电位模拟电路（SS 核），本仓是番茄钟控制电路（传感器+LED+ESP32）
- 对齐：都使用主仓 specs/aicu_hal.h 作为硬件抽象层接口

## BOM

Hardware/BOM/BOM_FocusGuard.csv - 当前生产 BOM