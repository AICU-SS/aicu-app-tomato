# FocusGuard: The Tomato Light | 番茄专注灯

## 项目简介 | Project Overview

**English:**  
This is the first practical implementation of the AICU-SS architecture: a physical guardian for deep work in open offices. A Pomodoro timer with immersive focus mode, breathing LED effects, and game-like sound feedback.

**中文：**  
这是 AICU-SS 架构的第一个实际实现：开放式办公室中深度工作的物理守护者。一个带有沉浸式专注模式、呼吸灯效果和游戏化音效反馈的番茄钟计时器。

---

## 📋 日期日志 | Date Log

- **2026/5/13** - ESP32-C6 V0.0.1 Web Interface Sync: TomatoLight_GC7789固件的Web界面完全对齐HTML demo效果，实现沉浸式专注模式、呼吸灯效果、干扰检测、Apache License 2.0协议弹窗等完整功能
- **2026/5/6** - V1.0.2 Update: Dynamic LED control (30→25→20→15→10), breathing frequency gradually slows, Web breathing synchronization, Apache License 2.0 modal, independent hardware LED module
- **2026/5/5** - V1.0.2 Release: Enhanced API status endpoint, improved frontend synchronization, added state polling mechanism, fixed hardware state query functionality
- **2026/4/27** - The HTML demo is ready.push to show.
- **2026/4/26** - Hardware Migration Decision: Switched primary development platform from CC2540 to ESP32-S3 for better LED strip control and development convenience. CC2540 remains the target for future mass production due to its ultra-low power and cost.
- **2026/4/20** - Project Start (Day 1)

---

## 🎯 项目目标 | Purpose

**English:**  
To create a non-intrusive, privacy-respecting device that uses physical sensing (sound/presence) to protect individual focus time and visually communicate availability to colleagues.

**中文：**  
创建一个非侵入式、尊重隐私的设备，使用物理感知（声音/存在）来保护个人专注时间，并向同事直观地传达可用性状态。

---

## 🔧 硬件实现 | Hardware Implementation

### 硬件组件 | Hardware Components

| Component | English Name | Chinese Name | Quantity |
|-----------|-------------|-------------|----------|
| MCU | ESP32-C6 | ESP32-C6 主控 | 1 |
| Display | 1.54" GC9A01A 240x240 Round Screen | 1.54英寸 GC9A01A 240×240 圆形屏幕 | 1 |
| LED | NeoPixel LED Strip (4 LEDs) | NeoPixel LED 灯带（4颗） | 1 |
| Buzzer | Passive Buzzer | 无源蜂鸣器 | 1 |
| Button | Tactile Push Button | 轻触按键 | 1 |

### GPIO 引脚分配 | GPIO Pin Mapping

| ESP32-C6 GPIO | Function | English Description | Chinese Description |
|---------------|----------|--------------------|-------------------|
| GPIO9 | BUTTON_PIN | Tactile Button (INPUT_PULLUP) | 按键开关（内部上拉） |
| GPIO15 | TFT_CS | TFT Chip Select | 屏幕片选 |
| GPIO18 | LED_PIN | NeoPixel LED Data | LED 灯带数据 |
| GPIO19 | BUZZER_PIN | Passive Buzzer (PWM) | 无源蜂鸣器（PWM 控制） |
| GPIO20 | TFT_DC | TFT Data/Command Select | 数据/命令选择 |
| GPIO21 | TFT_RES | TFT Reset | 屏幕复位 |
| GPIO22 | TFT_SCK | SPI Clock | SPI 时钟 |
| GPIO23 | TFT_SDA | SPI Data (MOSI) | SPI 数据 |

### 硬件连接图 | Wiring Diagram

```
ESP32-C6              1.54" GC9A01A Screen / Other Components
─────────────────────────────────────────────────────────────────
GPIO9    ──────────── 按键开关 ───────────┬─ 按键另一端 ──── GND
GPIO15   ──────────── CS (Pin 2)
GPIO18   ──────────── LED Strip DIN
GPIO19   ──────────── Passive Buzzer +
3.3V     ──────────── VCC (Pin 7) ──────── 屏幕电源
GND      ──────────── GND (Pin 8) ──────── 屏幕接地
GPIO20   ──────────── DC (Pin 3)
GPIO21   ──────────── RES (Pin 4)
GPIO22   ──────────── SCL (Pin 6)
GPIO23   ──────────── SDA (Pin 5)
(3.3V or floating) ── BLK (Pin 1) ──────── Backlight Control
```

### 屏幕引脚顺序 | Screen Pinout

```
1.BLK  2.CS  3.DC  4.RES  5.SDA  6.SCL  7.VCC  8.GND
│      │     │     │      │      │      │      │
└──────┴──────┴──────┴──────┴──────┴──────┴──────┘
        (Left to right, component side up)
        (从左到右，元件面朝上)
```

---

## 💻 代码部署 | Code Deployment

### 固件位置 | Firmware Location

```
Firmware/esp32c6/V0.0.1/TomatoLight_GC7789/
├── TomatoLight_GC7789.ino    # Main firmware | 主固件
└── README.md                 # Module documentation | 模块文档
```

### 库依赖 | Library Dependencies

| Library Name | Installation | Purpose |
|--------------|--------------|---------|
| Adafruit NeoPixel | Library Manager | LED strip control |
| Adafruit ST7789 | Library Manager | Display driver |
| Adafruit GFX | Library Manager | Graphics library |
| WiFi | Built-in | WiFi connectivity |
| WebServer | Built-in | Web server |
| WiFiUdp | Built-in | UDP for NTP |
| NTPClient | Library Manager | Network time sync |

### WiFi 配置 | WiFi Configuration

Modify in `TomatoLight_GC7789.ino`:
```cpp
const char* ssid = "Your_WiFi_Name";
const char* password = "Your_WiFi_Password";
```

### Web 界面 | Web Interface

After connecting to WiFi, access the device at its IP address (shown in Serial Monitor):

| Endpoint | Method | Function |
|----------|--------|----------|
| `/` | GET | Main interface |
| `/status` | GET | Get timer state (JSON) |
| `/start` | GET | Start focus timer |
| `/reset` | GET | Reset timer to idle |

### Web 功能 | Web Features

- 🎨 **Immersive Focus Mode | 沉浸式专注模式**: Fullscreen experience with breathing background
- 🍅 **Pomodoro Timer | 番茄计时器**: 25-minute focus + 5-minute break
- ⚠️ **Disturbance Detection | 干扰检测**: Touch detection with warning overlay
- 📜 **Apache License 2.0 Modal | 许可证弹窗**: License agreement display

---

## 🚦 状态逻辑与社交契约 | State Logic & Social Contract

### 状态定义 | State Definition

| State | English | Chinese | LED Effect | Display Color |
|-------|---------|---------|------------|---------------|
| IDLE | Idle / Standby | 待机 | Off | White (breathing) |
| FOCUS | Deep Work | 专注 | Green Breathing | Green |
| BREAK | Break/Rest | 休息 | Yellow Solid | Yellow |
| COMPLETED | Completed | 完成 | Off | Orange |

### 社交契约 | Social Contract

The RGB LED implements a "traffic light" protocol for workplace etiquette:

| State | LED | Meaning | Social Rule |
|-------|-----|---------|-------------|
| **IDLE** | Off / White | Normal operation | Available for interaction |
| **FOCUS** | 🟢 Green (Breathing) | 25-min focus session | **Constitution-level protection** (Do Not Disturb) |
| **BREAK** | 🟡 Yellow (Slow Blink) | 5-min rest period | Avoid unless urgent (Cognitive reboot) |
| **COMPLETED** | 🔴 Red (Solid/Pulse) | Interrupted / Task done | Open for discussion & handover |

---

## 🎮 番茄钟流程 | Pomodoro Flow

### 完整流程 | Complete Flow

1. **Press Button | 按下按钮** → Coin sound effect + LED animation | 投币音效 + LED 动画
2. **25-min Focus | 25分钟专注** → Green breathing LED | 绿色呼吸灯
3. **Focus Complete | 专注完成** → Auto-switch to break | 自动切换到休息
4. **5-min Break | 5分钟休息** → Yellow solid LED | 黄色常亮
5. **Cycle Complete | 周期完成** → Mario victory sound + pipe sound + LED off | 超级玛丽过关音效 + 下水道音效 + LED 关闭

### 音效功能 | Sound Effects

| Sound | Effect | Notes |
|-------|--------|-------|
| **Coin Sound** | Two-tone chime | When starting timer |
| **Mario Victory** | Iconic victory melody | When full cycle completes |
| **Pipe Sound** | Descending tone | After victory music |

### 呼吸灯参数 | Breathing LED Parameters

```cpp
const int BREATH_STEP = 3;              // Brightness change step | 亮度变化步长
const unsigned long BREATH_INTERVAL = 30; // Update interval (ms) | 更新间隔（毫秒）
```

---

## ⚡ AICU 通道映射 | AICU Channel Mapping

Each AICU channel is mapped to a specific physical sensor:

| Channel | SS Module | Sensor | Function |
|---------|-----------|--------|----------|
| **CH0** | SS_Sound | Electret Mic | Detects conversation & noise interruptions |
| **CH1** | SS_Presence | PIR / IR Sensor | Monitors user presence (seated/away) |
| **CH2** | SS_UserIO | Tactile Button | User initiation & manual override |
| **CH3** | (Reserved) | — | Future expansion (e.g., thermal) |

---

## 📦 版本信息 | Version Information

| Version | Branch | Description |
|---------|--------|-------------|
| **V0.0.1 GC7789** | ESP32-C6 | GC7789 display version with complete Web interface |
| **v1.0.2 dev** | Arduino | Current main development version, full features |
| **v1.0.3 idf** | ESP-IDF | ESP-IDF native version for learning and sensor expansion |
| **v1.0.1 study** | Arduino | Modular learning version |
| **v1.0.0 mvp** | Arduino | Minimum viable product |

---

## 📁 项目结构 | Project Structure

```
focus-guard_-tomato_-light/
├── Firmware/
│   ├── esp32c6/
│   │   └── V0.0.1/
│   │       ├── TomatoLight_GC7789/     # GC7789 display version
│   │       ├── TomatoLight_SSD1306/    # SSD1306 display version
│   │       └── TheTomotaLightTimer/    # Original version
│   ├── esp8266/
│   │   └── TheTomatoTimer/
│   └── prototype_esp32s3/
│       ├── esp32v3/
│       │   ├── v1.0.0 mvp/
│       │   ├── v1.0.1 study/
│       │   └── v1.0.2 dev/
│       └── v1.0.3 idf/
├── Hardware/
│   ├── BOM/
│   │   └── BOM_FocusGuard.csv
│   └── KiCad/
│       └── FocusGuard_Tomato_Light/
├── Tests/
│   └── html-demo/
│       ├── The tomato light.html
│       └── demo's.md
├── Documents/
│   ├── design_decisions.md
│   ├── how2use.md
│   ├── key.txt
│   └── pinout.md
├── LICENSE
└── README.md
```

---

## 🔧 开发提示 | Development Tips

**English:**  
- Use an ATX breakout board for convenient 5V/3.3V power
- CC2540 remains target for future mass production due to ultra-low power and cost
- Current dev platform: ESP32-S3 / ESP32-C6 for better LED strip control

**中文：**  
- 买个 ATX 转出板，用 5V 和 3.3V 超方便
- CC2540 仍是未来量产目标，因其超低功耗和成本优势
- 当前开发平台：ESP32-S3 / ESP32-C6，便于 LED 灯带控制

---

## 📜 许可证 | License

**Apache License 2.0**

```
Copyright (c) 2026 悦和美物 (YinHarmony, chider)

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

---

## 💡 项目愿景 | Project Vision

**English:**  
A Physical AI companion for deep work, sprouting from the aicu-ss silicon-based seed.

**中文：**  
源自 aicu-ss 硅基种子的物理 AI 伴侣，守护你的深度专注。

---

*Part of the AICU-SS Project by YinHarmony. Licensed under Apache 2.0.*
