# 🍅 番茄专注灯 CC2540 版本 | Tomato Light CC2540 Version

---

## 📅 最近更新 (5/22)

- ✅ **软复位功能**：长按按键可触发软复位，设备卡死时可快速恢复

---

## 项目简介 | Project Overview

基于 **CC2540 BLE SoC** 的番茄工作法计时器，适配低功耗蓝牙设备。支持 **SSD1306 OLED** 显示屏、**4颗 NeoPixel LED** 和**无源蜂鸣器**。

Designed for CC2540 with limited resources (256KB Flash, 8KB RAM), using SSD1306 OLED display and NeoPixel LEDs.

---

## 硬件能力分析 | Hardware Capability Analysis

### CC2540 资源 | CC2540 Resources

| Resource | Specification | Assessment |
|----------|---------------|------------|
| MCU | 8051 @ 32MHz | ✅ Sufficient |
| Flash | 256KB | ✅ Good for BLE + App |
| RAM | 8KB | ⚠️ Tight for GC9A01A, ✅ OK for SSD1306 |
| BLE | 4.0 BLE | ✅ Main feature |
| Timers | 4 (T1,T2,T3,T4) | ✅ Enough for LED + Timer |
| I2C | 1 | ✅ SSD1306 compatible |
| GPIO | 21 | ✅ Enough |

### 显示屏兼容性 | Display Compatibility

| Display | Feasibility | Reason |
|---------|-------------|--------|
| **GC9A01A (240x240 SPI)** | ⚠️ Difficult | Requires 115KB RAM for frame buffer (exceeds 8KB) |
| **SSD1306 (128x64 I2C)** | ✅ Recommended | Only needs 1KB RAM, I2C interface |

### LED 与显示屏同时驱动 | Simultaneous LED + Display

| Configuration | Status | Notes |
|--------------|--------|-------|
| SSD1306 + 4 NeoPixel | ✅ **Fully Supported** | Timer 1 for NeoPixel, I2C for SSD1306 |
| GC9A01A + 4 NeoPixel | ⚠️ Challenging | Memory constrained |

**结论**: 使用 **SSD1306 + 4颗 NeoPixel LED** 是 CC2540 的最佳组合。

---

## 硬件连接 | Hardware Connection

### GPIO 引脚分配 | GPIO Pin Mapping

| CC2540 Pin | Function | Component | Notes |
|------------|----------|-----------|-------|
| P0.2 | UART TXD | Debug Serial | 57600 baud |
| P0.3 | UART RXD | Debug Serial | |
| P0.4 | BUTTON_PIN | Tactile Button | Internal pull-up |
| P1.0 | BUZZER_PIN | Passive Buzzer | PWM output |
| P1.5 | LED_PIN | NeoPixel Data | Timer 1 PWM |
| P1.6 | SSD1306_SDA | I2C Data | |
| P1.7 | SSD1306_SCL | I2C Clock | |
| P2.0 | SSD1306_RST | Display Reset | |

### 接线图 | Wiring Diagram

```
CC2540              SSD1306 OLED          NeoPixel LED
─────────────────────────────────────────────────────────
P1.6    ──────────── SDA (Pin 1)
P1.7    ──────────── SCL (Pin 2)
P2.0    ──────────── RST (Pin 3)
3.3V    ──────────── VCC (Pin 4)          LED VCC (Red)
GND     ──────────── GND (Pin 5)          LED GND (Black)
                                        P1.5  ──→ DIN

CC2540              Passive Buzzer       Tactile Button
─────────────────────────────────────────────────────────
P1.0    ──────────── Buzzer +            Button ──┬─ GND
GND     ──────────── Buzzer -
```

---

## 开发环境 | Development Environment

### IAR Embedded Workbench

| Item | Version |
|------|---------|
| IDE | IAR Embedded Workbench for 8051 |
| Compiler | IAR C/C++ Compiler for 8051 |
| Debugger | TI CC Debugger or SmartRF Flash Programmer |
| Flash Tool | SmartRF Flash Programmer 2 |

### 烧录方式 | Programming Method

1. **IAR IDE 直接烧录**
   - Project → Download and Debug (Ctrl+D)
   - 使用 CC Debugger 连接

2. **独立烧录工具**
   - SmartRF Flash Programmer 2
   - 选择 hex/elf 文件烧录

### 调试串口 | Debug UART

| Setting | Value |
|---------|-------|
| Baud Rate | 57600 |
| Data Bits | 8 |
| Stop Bits | 1 |
| Parity | None |

### 调试信息示例 | Debug Message Example

```
[TOMATO] System starting...
[TOMATO] Hardware initialized
[TOMATO] Timer reset - IDLE mode
[TOMATO] Button pressed - starting timer
[TOMATO] Timer started - FOCUS mode
[TOMATO] Time: 24:55
[TOMATO] Focus complete - switching to break
[TOMATO] Time: 04:55
[TOMATO] Break complete - cycle finished
```

---

## 功能特性 | Features

| Feature | Status | Description |
|---------|--------|-------------|
| 25分钟专注计时 | ✅ | Green breathing LED |
| 5分钟休息计时 | ✅ | Yellow solid LED |
| 超级玛丽音效 | ✅ | Victory + Pipe sound |
| 投币音效 | ✅ | Start sound |
| 显示屏 | ✅ | SSD1306 128x64 |
| 呼吸灯效果 | ✅ | Smooth brightness transition |
| 按钮控制 | ✅ | Start timer |
| 串口调试 | ✅ | Real-time status monitoring |
| BLE 广播 | ⚠️ | Reserved for future |

---

## 番茄钟流程 | Tomato Flow

```
┌─────────────┐
│   IDLE      │  ← 按下按钮
└──────┬──────┘
       │
       ▼
┌─────────────┐
│   FOCUS     │  ← 25分钟 绿色呼吸灯
│   25:00     │
└──────┬──────┘
       │  (时间到)
       ▼
┌─────────────┐
│   BREAK     │  ← 5分钟 黄色常亮
│   05:00     │
└──────┬──────┘
       │  (时间到)
       ▼
┌─────────────┐
│ COMPLETED   │  ← 播放音效 + LED熄灭
│   DONE!     │
└─────────────┘
```

---

## 代码结构 | Code Structure

```
TomatoLight_CC2540/
├── TomatoLight_CC2540.c    # Main firmware (IAR project)
├── README.md               # This file
└── hardware_analysis.md    # Detailed hardware analysis
```

### 核心模块 | Core Modules

| Module | Function |
|--------|----------|
| `main()` | 主循环，状态机 |
| `Timer1_Init()` | 系统时钟 (1ms tick) |
| `UART0_Init()` | 串口调试 (57600 baud) |
| `I2C_Init()` | I2C 总线初始化 |
| `SSD1306_Init()` | OLED 显示屏初始化 |
| `NeoPixel_*()` | LED 灯带控制 |
| `buzzerTone()` | 蜂鸣器音效 |
| `play*Sound()` | 音效播放函数 |

---

## 旧 OLED 显示屏确认 | Old OLED Display Confirmation

根据您描述的引脚 **GND、VCC、D0、D1、RST、DC**，这很可能是：

### 可能的型号 | Possible Models

| Model | Interface | Resolution | Color |
|-------|-----------|------------|-------|
| **SSD1306** | SPI/I2C | 128x64 | Monochrome |
| **SH1106** | I2C | 128x64 | Monochrome |
| **SSD1322** | SPI | 256x64 | Grayscale |

### 确认方法 | Confirmation

1. **测量电压**: VCC 通常是 3.3V
2. **检查 IC 封装**: 芯片上的丝印
3. **D0 = SCK, D1 = MOSI**: 这表明是 **SPI 接口**

如果您的屏幕是 **SSD1306 SPI 版本**，代码中的 `I2C_Init()` 需要替换为 `SPI_Init()`。

---

## 内存优化 | Memory Optimization

### RAM 使用 | RAM Usage

| Component | Size | Notes |
|-----------|------|-------|
| BLE Stack | ~4KB | If enabled |
| SSD1306 Buffer | 1KB | 128x64/8 |
| State Machine | 128B | |
| Timer/Variables | 64B | |
| Stack | ~1KB | |
| **Total** | ~6.2KB | 8KB available |

### Flash 使用 | Flash Usage

| Component | Size | Notes |
|-----------|------|-------|
| Bootloader | ~4KB | |
| App Code | ~40KB | |
| Font Table | ~1KB | 96 chars × 8 bytes |
| **Total** | ~45KB | 256KB available |

---

## 已知限制 | Known Limitations

1. **无硬件 PWM**: 蜂鸣器使用软件延时
2. **无硬件乘法**: 8051 软件模拟
3. **BLE 功能预留**: 当前版本未启用
4. **GC9A01A 不推荐**: RAM 不足

---

## 许可证 | License

Apache License 2.0

Copyright (c) 2026 悦和美物 (YinHarmonoy, chider)

---

## 参考资料 | References

- [TI CC2540 Datasheet](http://www.ti.com/lit/ds/symlink/cc2540.pdf)
- [SSD1306 Datasheet](https://cdn-shop.adafruit.com/datasheets/SSD1306.pdf)
- [IAR Embedded Workbench](https://www.iar.com/products/architectures/arm/iar-arm-embedded-workbench/)
- [SmartRF Flash Programmer](https://www.ti.com/tool/FLASH-PROGRAMMER)
