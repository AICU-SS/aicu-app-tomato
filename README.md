# FocusGuard: The Tomato Light 

### **Status: Development Phase | Hardware: ESP32-S3 | Version: V1.0.2**

**This is the first practical implementation of the AICU-SS architecture: a physical guardian for deep work in open offices.**

***

**Date Log**
- **2026/5/6** - V1.0.2 Update: Dynamic LED control (30→25→20→15→10), breathing frequency gradually slows, Web breathing synchronization, Apache License 2.0 modal, independent hardware LED module
- **2026/5/5** - V1.0.2 Release: Enhanced API status endpoint, improved frontend synchronization, added state polling mechanism, fixed hardware state query functionality
- 2026/4/27 - The HTML demo is ready.push to show.
- 2026/4/26 - Hardware Migration Decision: Switched primary development platform from CC2540 to ESP32-S3 for better LED strip control and development convenience. CC2540 remains the target for future mass production due to its ultra-low power and cost. Current dev tip: Use an ATX breakout board for convenient 5V/3.3V power. Awaiting PCB.
- 2026/4/20 - Project Start (Day 1)

***

## 🎯 Purpose

To create a **non-intrusive, privacy-respecting** device that uses physical sensing (sound/presence) to protect individual focus time and visually communicate availability to colleagues.

## ⚡ Hardware Mapping (AICU Channels)

Each AICU channel is mapped to a specific physical sensor:

| Channel | SS Module    | Sensor          | Function                                   |
| ------- | ------------ | --------------- | ------------------------------------------ |
| **CH0** | SS_Sound    | Electret Mic    | Detects conversation & noise interruptions |
| **CH1** | SS_Presence | PIR / IR Sensor | Monitors user presence (seated/away)       |
| **CH2** | SS_UserIO   | Tactile Button  | User initiation & manual override          |
| **CH3** | (Reserved)   | —               | Future expansion (e.g., thermal)           |

## 🚦 State Logic & Social Contract

The RGB LED strip implements a "traffic light" protocol for workplace etiquette:

| State         | LED                    | Meaning                 | Social Rule                                        |
| ------------- | ---------------------- | ----------------------- | -------------------------------------------------- |
| **Idle**      | Off / White            | Normal operation        | Available for interaction                          |
| **Deep Work** | 🟢 Green (Breathing)   | 25-min focus session    | **Constitution-level protection** (Do Not Disturb) |
| **Rest**      | 🟡 Yellow (Slow Blink) | 5-min rest period       | Avoid unless urgent (Cognitive reboot)             |
| **Available** | 🔴 Red (Solid/Pulse)   | Interrupted / Task done | Open for discussion & handover                     |

## 📦 版本信息

| 版本 | 分支 | 说明 |
|------|------|------|
| **v1.0.2 dev** | Arduino | 当前主力开发版本，功能完整 |
| **v1.0.3 idf** | ESP-IDF | ESP-IDF原生版本，用于学习和扩展传感器 |
| **v1.0.1 study** | Arduino | 模块化学习版本 |
| **v1.0.0 mvp** | Arduino | 最小可行产品 |

<br />

***

add.2026/4/26

A Physical AI companion for deep work, sprouting from the aicu-ss silicon-based seed.
源自 aicu-ss 硅基种子的物理 AI 伴侣，守护你的深度专注。

**中文为主文档，英文翻译仅供参考。作者生活于中国，无法保证英文的绝对地道，仅确保技术术语准确。**

***

### 更改硬件为esp32s3的版本，因为cc2540元老对led编程灯带处理的有些吃力，最后量产再使用它。

两个对比，一个功能强大方便开发。一个超低功耗便宜耐用。

小提示：买个ATX转出板，用5v和3.3v超方便。被cc2540折腾了半宿的心得。等板中。

***

*Part of the AICU-SS Project by YinHarmony. Licensed under Apache 2.0.*

***