🔵 CONTROL · 物理层：改此文件 = 必须同步改 fw

| 本文件章节 | 对应 fw 文件 | 改动需同步 |
|---|---|---|
| GPIO 引脚分配 | Firmware/now/v2.0.0/c6/config.h + c6/*.cpp | ✅ |

---

# 硬件引脚分配与分级编号查表

> **固件版本**：v2.0.0 · **硬件等级**：Level 1 (ESP32-C6 单核) · **文档版本**：v2.0.0  
> **最后更新**：2026-12-14 · **对应代码**：`Firmware/now/v2.0.0/c6/config.h`  
> **约束来源**：`CONSTRAINTS.md §三` · 分级编号：`shared/ISensor.h` · 公版 vs 专属：`tomato-fw/README · 🧬`

---

## ⚠️ 版本管理纪律

每次**硬件改版**或**换开发板**，必须做三件事：

1. **config.h 加版本号**：`#define HARDWARE_VERSION "ESP32-C6 rev A"`
2. **本文档加新节**：`## ESP32-C6 rev A (v2.0.0)` — 新引脚分配表 + 变更 diff
3. **旧版本保留不删**：版本历史永远保留（`## v1.0.1 → v2.0.0 diff`）

**不要**覆盖旧版本引脚表。改了什么就记什么。

---

## 🧠 ESP32-C6 (Level 1, rev A, v2.0.0)

### 引脚分配总览

| GPIO | 硬件功能 | 分级编号 | 协议 source | 材质/接口 | 功耗 | 方向 |
|---|---|---|---|---|---|---|
| 7 | DHT11 温湿度 | S-DHT-D-01 | GPIO_N=0x10 | 单总线 | LOW | IN |
| 8 | WS2812B LED 灯带（4颗）| A-LED-W-01 | — | 数字串行 800kHz | MEDIUM | OUT |
| 9 | 按键（INPUT_PULLUP）| S-BTN-D-01 | BUTTON=0x04 | 数字 GPIO | NANOWATT | IN |
| 11 | PIR 人体红外 | S-PIR-D-01 | PIR=0x03 | 数字 GPIO | LOW | IN |
| 13 | 电源按键 / 硬件复位 | —（预留）| — | 数字 GPIO | NANOWATT | IN |
| 19 | PWM 无源蜂鸣器 | A-BZR-D-01 | — | PWM 5kHz | LOW | OUT |
| — | 预留 ADC 通道 | S-MIC-A-01 / S-ADC-A-01 | MIC=0x02 / GPIO_N=0x10 | 模拟 ADC | MEDIUM | IN |
| — | 预留 I²C（SDA/SCL）| D-OLED-I-01 | — | I²C | LOW | IN/OUT |
| — | 预留 SPI（MOSI/SCK/CS）| D-EPD-S-01 | — | SPI | LOW | IN/OUT |

### ⚠️ rev A 的已知冲突（2026-12-15 校验器实跑判出，未改线）

| GPIO | rev A 用途 | 冲突性质 |
|---|---|---|
| 8 | WS2812B 灯带 | **strapping**（启动模式位），且开发板此脚上焊了**板载 RGB LED** |
| 9 | 按键（INPUT_PULLUP） | **strapping**（启动模式位）＝开发板 BOOT 键：按住上电进下载模式 |
| 13 | 电源按键 / 预留 | **USB_D+**：占用即丢 USB-JTAG 调试/下载通道 |
| 7 | DHT11 | 引脚 JTAG（MTDO），可回收，仅调试期冲突 |

本表是**已落地固件（v2.0.0）的真实接线**，不改——改线必须同步改 `c6/config.h`。
**规划中的 rev B**（避开全部 strapping / USB / flash）落在 `pinout-C6.json`，可用 `check_l2.py` 校验；rev B 落地时再按上面"版本管理纪律"加新节。

### 与 v1.0.1 的 diff

| 变更 | v1.0.1 | v2.0.0 | 原因 |
|---|---|---|---|
| FIRMWARE_LEVEL | 无 | 新增 `#define FIRMWARE_LEVEL 1` | 硬件等级标记 |
| DHT11_ENABLE | `#define DHT11_SAMPLE_INTERVAL 300000UL`（启用）| 相同 | — |
| SSD1306 显示屏 | **有**（软件 SPI，GPIO 2/3/4/5）| **已删除** | v2.0.0 剥离显示到 HTML |
| 番茄钟业务常量 | **有**（FOCUS_DURATION/BREAK_DURATION/...）| **已删除** | 固件不实现业务逻辑 |
| 默认 AP SSID | `"TomatoLight"` | `"AICU-Server"` | 通用物理事件服务器，不绑定番茄钟 |

### 硬件物理参数

| 参数 | 值 | 备注 |
|---|---|---|
| MCU | ESP32-C6 | Xtensa LX7 单核，160MHz |
| Flash | 4MB | QSPI NOR，分区表 default.csv |
| NVS 分区 | 24KB（0x6000 hex）| 事件封印区 `NVS_EVENTS_NS = "aicuevt"` |
| FreeRTOS 优先级 | 快系统 HIGH / 慢系统 LOW | 单核时间片隔离，钉核留给 S3 |
| 快系统周期 | 1ms（FAST_TASK_PERIOD_MS）| RCIntegrator.tick() |
| 降级阈值 | 实际 tick > 2ms | 触发 STATE_CHANGE 上报 |

### 引脚参考图

> ⚠️ 这里应该放**本地图片文件**（`_assets/pinout-c6-revA.png`），但需要实物绘制后补上。
> ESP32-C6 DevKitC 官方引脚图 → 参考 Espressif 官方文档链接（待补）。

**建议格式**：一张图片，每个 GPIO 标注"分级编号 / 功能 / 连接模块"。

---

## 🧠 ESP32-S3 (Level 2, 预留)

### 与 C6 rev A 的差异（钉核隔离）

| 维度 | C6 (Level 1) | S3 (Level 2) |
|---|---|---|
| 架构 | Xtensa LX7 单核 160MHz | Xtensa LX7 双核 240MHz |
| 快系统隔离 | 时间片 + 优先级 | **钉核 Core 1 独占** |
| NVS 写入 | 慢系统批量 flush，WiFi 重传时可能延迟 | 钉核隔离后 flush 稳定 |
| 降级检测 | 需要（单核抖动）| 可选（钉核后 1µs 稳定）|
| 引脚分配 | config.h (C6) | config.h (S3 rev B) — **新文件** |

S3 固件不直接用 C6 的 config.h——**每个硬件等级有自己的 config.h**。

---

## 🖥️ 全志 V853 (Level 3, 预留)

| 维度 | C6/S3 (FreeRTOS) | V853 (Tina Linux 5.0) |
|---|---|---|
| 操作系统 | FreeRTOS（裸机）| Linux 5.4 |
| 存储 | NVS（键值对）| ext4（标准文件系统）|
| 时间接口 | `esp_timer_get_time()` | `clock_gettime(CLOCK_MONOTONIC)` |
| GPIO 接口 | Arduino `digitalRead()` | `/dev/gpiochip0` sysfs |
| 进程隔离 | FreeRTOS 任务 | **进程**（aicud-fast / aicud-slow）|
| NVS_EVENTS_NS | `"aicuevt"` | `/var/lib/aicu/events.bin`（FileStorage 后端）|

全志 Linux 固件**不能 include `<Preferences.h>` 或 `<Arduino.h>`**——EventSeal 核心代码（shared/ 层）直接搬过去，只写一个 `FileStorage` 后端 + 平台专属驱动。

---

## 🔗 分级编号索引（完整）

| 编号 | 名称 | 材质/接口 | 功耗 | 协议 source | 位置 |
|---|---|---|---|---|---|
| S-PIR-D-01 | 人体红外 | DIGITAL_GPIO | LOW | PIR=0x03 | ✅ c6/PirSensor.cpp |
| S-BTN-D-01 | 按键 | DIGITAL_GPIO | NANOWATT | BUTTON=0x04 | ✅ c6/ButtonSensor.cpp |
| S-TOUCH-C-01 | 电容触摸 | CAPACITIVE | LOW | TOUCH=0x01 | 预留 ISensor.h |
| S-MIC-A-01 | 模拟麦克风 | ANALOG_ADC | MEDIUM | MIC=0x02 | 预留 ISensor.h |
| S-DHT-D-01 | 温湿度 | ONE_WIRE | LOW | GPIO_N=0x10 | 预留 ISensor.h |
| S-ADC-A-01 | 通用模拟输入 | ANALOG_ADC | MEDIUM | GPIO_N=0x10 | 预留 ISensor.h |
| A-LED-W-01 | WS2812B RGB | WS2812 串行 | MEDIUM | — | ✅ c6/WS2812LED.cpp |
| A-BZR-D-01 | PWM 蜂鸣器 | PWM | LOW | — | ✅ c6/Buzzer.cpp |
| A-REL-D-01 | 继电器 | DIGITAL_OUT | HIGH | — | 预留 ISensor.h |
| D-OLED-I-01 | OLED 显示屏 | I²C | LOW | — | 预留 ISensor.h |
| D-EPD-S-01 | 电子墨水屏 | SPI | LOW | — | 预留 ISensor.h |
| D-TFT-S-01 | TFT 液晶 | SPI | MEDIUM | — | 预留 ISensor.h |

🔗 完整索引表（代码常量）：`shared/ISensor.h` → `kSourceTable[]`

---

## 🧩 可组合 IO 参考

以下是**同一块开发板上多个模块共存**的 IO 分配参考。每一行是一套"番茄灯 + 扩展"的组合：

### 组合 A：基础番茄灯（C6 rev A 默认）

| 模块 | 编号 | GPIO | 材质/接口 |
|---|---|---|---|
| 按键 | S-BTN-D-01 | 9 | DIGITAL_GPIO |
| PIR 人体 | S-PIR-D-01 | 11 | DIGITAL_GPIO |
| WS2812B (4颗) | A-LED-W-01 | 8 | WS2812 |
| PWM 蜂鸣器 | A-BZR-D-01 | 19 | PWM |
| DHT11 温湿度 | S-DHT-D-01 | 7 | ONE_WIRE |

### 组合 B：基础 + OLED 显示屏

在组合 A 基础上添加：

| 模块 | 编号 | GPIO | 材质/接口 | 占用 |
|---|---|---|---|---|
| SSD1306 OLED (128×64) | D-OLED-I-01 | SDA=?, SCL=? | I²C | 2 根 GPIO（找 C6 rev A 空闲 GPIO）|

### 组合 C：基础 + 毫米波雷达 + 麦克风

| 模块 | 编号 | GPIO | 材质/接口 | 功耗 |
|---|---|---|---|---|
| 组合 A 不变 | | | | |
| LD2410 雷达 | —（新编号 S-RAD-U-01）| UART TX/RX | UART | MEDIUM |
| INMP441 麦克风 | S-MIC-A-01 | I²S DIN/DOUT | I²S | MEDIUM |

### 组合 D：Level 3 全志 Linux（需要外部 ADC 扩展）

全志 V853 跑 Linux，没有 ESP32 的 ADC 多路复用——模拟输入需要外部 ADS1115（I²C）或 PCF8591：

| 模块 | 编号 | 接口 | 材质 | 说明 |
|---|---|---|---|---|
| PIR | S-PIR-D-01 | /dev/gpiochip0 | DIGITAL | poll() 轮询 |
| WS2812B | A-LED-W-01 | SPI MOSI | WS2812 | LPD8806 兼容位序 |
| 麦克风 | S-MIC-A-01 | PCF8591 AIN | ANALOG (I²C) | Linux iio-sysfs |
| OLED | D-OLED-I-01 | /dev/i2c-0 | I²C | 标准 Linux I²C 驱动 |

---

## 📊 功耗等级定义（通用化，跨平台一致）

| 等级 | 静态电流 | 设计约束 | 典型模块 |
|---|---|---|---|
| NANOWATT | < 1µA | 可以永远开 | INPUT_PULLUP 按键 |
| LOW | < 100µA | 可以常亮 | PIR / 电容触摸 / 无源蜂鸣器 |
| MEDIUM | 1-50mA | 要控制占空比 | WS2812B / 麦克风 / OLED |
| HIGH | > 50mA | 需外部电源或继电器 | 继电器 / 马达 / 大 LED 阵列 |

---

## 🔍 自检清单

写完固件后**必须跑这 3 条命令**确保抽象纪律没被破坏：

```bash
# 1. shared/ 里有没有平台专属 include？（零匹配才对）
grep -rn "Preferences\|Arduino\|WebServer\|esp32\|SdFat\|Wire.h\|SPI.h" Firmware/now/v2.0.0/shared/

# 2. 所有硬件模块有没有登记分级编号？
# 对比 c6/ 里 .cpp 文件 vs ISensor.h 的 kSourceTable[] 是否都有

# 3. RCIntegrator 有没有 include c6/config.h？
grep -rn "config.h" Firmware/now/v2.0.0/shared/
```

> 完整自检说明 → `04-自检清单规约.md`（编号 00 = 入口文件）

---

**文档版本**：v2.0.0  
**对应固件版本**：Firmware/now/v2.0.0  
**对应硬件**：ESP32-C6 (Level 1, rev A)  
**分级编号**：shared/ISensor.h · kSourceTable[]  
**固件目录模板**：tomato-fw/README · 📂  
**公版 vs 专属**：tomato-fw/README · 🧬  
**硬约束**：CONSTRAINTS.md §三
