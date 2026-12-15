# ESP32-C6 IO 规划：最大并发 + 片选规则 + 注意事项

> 立档：2026-12-15 · 适用：tomato（已用）+ watchdog（待用）· 来源：Espressif ESP32-C6 Datasheet v1.5 + tomato pinout.md v2.0.0 + MAX30102 / LD2410 / SSD1306 外设参数

---

## 0. ESP32-C6 物理事实（先看这个再谈规划）

| 维度 | 值 | 规划含义 |
|---|---|---|
| **封装** | QFN40 官方开发板（我们用这个，不是 QFN32） | QFN32 只有 22 GPIO，QFN40 有 30 |
| **总 GPIO** | 30（QFN40） | — |
| **strapping 管脚** | 5 个（GPIO 2/8/9/18/19） | 上电时决定启动模式/USB/JTAG，**不能硬拉** |
| **封装外 flash** | 6 个（GPIO 29/30/31/32/33/34） | 连内部 flash，**不能用** |
| **USB** | 2 个（GPIO 25/26：D-/D+） | 开发板用了，**不能用** |
| **JTAG** | 3 个（GPIO 20/21/22） | 调试用，**平时可用**但要注意 |
| **实际可用 GPIO** | **≈ 19 个** | 30 - 5 strapping - 6 flash - 2 USB + JTAG 回收 = ~19 |
| **可用外设控制器** | 2×UART、1×通用 SPI、1×I²C、1×I²S、1×MCPWM、1×ADC、1×RMT | 每个控制器**固定几根 GPIO**，复用时需多路复用器 |
| **单核** | Xtensa LX7 160MHz | 不能像 S3 那样钉核，快系统只有时间片隔离 |

> 来源：Espressif ESP32-C6 Datasheet v1.5 §3.3 GPIO 端口 + §6 外设功能映射

---

## 1. 片选规则：ESP32-C6 的外设控制器怎么选 GPIO

ESP32-C6 的每个外设控制器**都有默认 GPIO 分配**，也可以通过 GPIO Matrix 重映射。但重映射有硬约束：

| 外设 | 控制器数 | 默认 GPIO | 重映射范围 | 最大并发外设数 |
|---|---|---|---|---|
| UART | 2 | TX=17 RX=16（UART0）、TX=5 RX=4（UART1） | 任意 GPIO | **2** |
| 通用 SPI | 1 | MOSI=11 SCK=10 | 任意 GPIO | **1 SPI 总线**（但可以**多片选**） |
| I²C | 1 | SDA=18 SCL=17 | 任意 GPIO | **1 I²C 总线**（可以多设备，靠地址区分） |
| I²S | 1 | BCLK=10 WS=11 DOUT=12 | 任意 GPIO | **1** |
| ADC | 12 通道 | GPIO 0/1/2/3/4/5/6/7/8/9/10/11 | 固定 GPIO | **同时最多 1 个**（ADC 是逐通道扫描）|
| MCPWM | 1 单元 3 定时器 | GPIO 8/9/10/11 | 任意 GPIO | 3 路 PWM |
| RMT | 1 | GPIO 8/9/10/11 | 任意 GPIO | WS2812B 专用 |
| BLE/Wi-Fi 共存 | 1 | 内部射频，**不占 GPIO** | — | ✅ |

### 关键洞察：SPI 多片选 = 扩展 I/O

ESP32-C6 **只有 1 个通用 SPI 控制器**，但可以挂**多个 CS（片选）GPIO**：

```
MOSI (GPIO 11) ──→ 所有从设备的 MOSI 引脚（并接）
MISO (GPIO 12) ──→ 所有从设备的 MISO 引脚（并接，或只接一个）
SCK  (GPIO 10) ──→ 所有从设备的 SCK 引脚（并接）
CS0  (GPIO 13) ──→ OLED SSD1306 片选
CS1  (GPIO 14) ──→ 电子墨水屏 片选
CS2  (GPIO 15) ──→ TFT 液晶屏 片选
```

**这就是片选的本质**：SPI 总线只有一组数据线 + 时钟线，靠 CS 选"当前谁在说话"。CS 多一个就多一个 SPI 设备，不额外占控制器资源。

### I²C 比 SPI 更省片选

I²C 靠**地址**区分设备，不需要 CS GPIO：

```
SDA (GPIO 18) ──→ MAX30102（地址 0x57）
                 SSD1306   （地址 0x3C）
                 INMP441   （地址 0x68）
                 ADS1115   （地址 0x48）
SCL (GPIO 17) ──→ 所有设备的 SCL（并接）
```

**只要地址不冲突，I²C 可以挂 N 个设备，只占 2 根 GPIO**。但 I²C 带宽比 SPI 低很多（100kHz vs 40MHz）。

---

## 2. ESP32-C6 最大并发 IO 能力

### 数学模型

```
可用 GPIO ≈ 19 个
  ├─ 必须留：UART 调试 TX/RX（2）
  ├─ 必须留：BLE/Wi-Fi 共存（不占 GPIO，但射频要独占时间片）
  ├─ I²C 总线：SDA=18 + SCL=17（2 根，可挂 MAX30102 + SSD1306 + ADS1115...）
  ├─ SPI 总线：MOSI=11 + MISO=12 + SCK=10（3 根，可多 CS）
  ├─ CS 片选：每个 SPI 设备 1 根 GPIO
  ├─ ADC：逐通道，一次 1 路
  ├─ PWM：3 路
  └─ 纯 GPIO（读/写）：数字传感器 + 按键 + 继电器
```

### 典型场景 IO 预算

#### 场景 A：基础番茄灯（tomato v2.0.0，已用 6 个 GPIO）

| 模块 | 接口 | GPIO | 占用 |
|---|---|---|---|
| 按键 | 纯 GPIO IN | 9 | 1 |
| PIR 红外 | 纯 GPIO IN | 11 | 1 |
| WS2812B (4颗) | RMT | 8 | 1 |
| PWM 蜂鸣器 | MCPWM | 19 | 1 |
| DHT11 温湿度 | 单总线 | 7 | 1 |
| 电源按键 | 纯 GPIO IN | 13 | 1 |
| **已用** | | | **6** |
| **剩余可用** | | | **≈ 13** |

#### 场景 B：watchdog DIY 生命体征设备（MAX30102 + ESP32-C6）

watchdog 的 ESP32-C6 只做 **BLE Central 订阅 MAX30102 + WiFi GET Open-Meteo + HTTP 通知**，不接额外传感器：

| 模块 | 接口 | GPIO | 说明 |
|---|---|---|---|
| MAX30102 | **I²C（设备侧）** | —（MAX30102 自己的主控管） | watchdog 的 C6 是 **BLE Central**，只订阅 HRS/PLX，不 I²C 读传感器 |
| WiFi | 内部射频 | **0** | C6 内置 |
| BLE | 内部射频 | **0** | C6 内置，与 WiFi 共存 |
| HTTP 通知 | WiFi | **0** | |
| **已用** | | **0** | watchdog 设备侧几乎不需要 GPIO！ |

#### 场景 C：番茄灯 + OLED + MAX30102 + 毫米波雷达 + 麦克风（满配）

| 模块 | 接口 | GPIO | 控制器 |
|---|---|---|---|
| 基础番茄灯（场景 A）| | 6 | |
| MAX30102 | I²C | SDA=18 SCL=17 | I²C |
| SSD1306 OLED（128×64）| I²C | **并接 SDA/SCL** | 同 I²C，地址 0x3C |
| LD2410 雷达 | UART | TX=16 RX=17 | UART0 |
| INMP441 麦克风 | I²S | BCLK=10 WS=11 DOUT=12 | I²S |
| ADS1115 ADC 扩展 | I²C | **并接 SDA/SCL** | 同 I²C，地址 0x48 |
| WS2812B 改 I²S 模式 | I²S | **同上**（复用 DOUT）| I²S，省 1 根 |
| **合计** | | **6 + 2 + 2 + 3 = 13** | 还有约 6 个空余 |

**结论**：ESP32-C6 QFN40 的 19 个可用 GPIO 足够番茄灯+watchdog+满配扩展同时跑。关键是**多用 I²C（靠地址区分）、合理用 SPI 多 CS（靠片选）、不浪费纯 GPIO 在低带宽设备上**。

---

## 3. 片选（CS）需要注意什么

| 纪律 | 原因 |
|---|---|
| **CS 必须在操作前拉低，操作后拉高** | SPI 从设备只在 CS=LOW 时响应 |
| **所有 CS 同时只有一个 LOW** | SPI 总线是广播式，多 CS LOW = 总线冲突 |
| **CS 切换前必须确保 SPI 总线空闲** | 如果有 DMA 在传输，CS 不能中途切 |
| **CS 用软件 GPIO 控制，不用硬件 CS** | ESP32-C6 的硬件 CS 只有 SPI 默认 GPIO（可重映射），但软件 GPIO 更灵活——想加几个加几个 |
| **给 SPI 设备编号** | 在代码里定义 `CS_OLED = 13`、`CS_EPD = 14`、`CS_TFT = 15`，不要用 magic number |
| **I²C 不需要 CS** | 但要检查地址是否冲突（`ls /dev/i2c-0` 或 Arduino `Wire.beginTransmission()`） |
| **ADC 逐通道，不用 CS** | ESP32-C6 ADC 是逐通道扫描，一次只测一个通道 |

---

## 4. strapping 管脚的坑（不能踩）

| GPIO | 功能 | 硬约束 |
|---|---|---|
| 2 | SPI boot | 上电时**必须 HIGH**（上拉 10kΩ），否则进 SPI bootloader |
| 8 | JTAG | 上电时 HIGH → 启用 JTAG |
| 9 | 启动模式 | HIGH = Flash 启动；LOW = Download 模式 |
| 18 | USB | HIGH 时启用 USB |
| 19 | ROM messages | HIGH 时启用 ROM printf |

**坑**：开发板上 strapping 管脚已经有上拉电阻，通常不会踩。但如果自己焊 PCB，**不能在 GPIO 2 上接按钮到 GND**——按一下就进下载模式，固件刷不上。

---

## 5. 要不要进知识库？

**结论：要**。理由：

| 判断标准 | 结果 |
|---|---|
| 是物理事实（不是架构/业务决策）| ✅ 是——ESP32-C6 GPIO 数量、strapping、外设控制器数都是芯片 datasheet 里的硬事实 |
| 多个项目会引用 | ✅ tomato 和 watchdog 都用 ESP32-C6；cane 将来也会用 |
| 改硬件时需要反查 | ✅ 换 S3 或 V853 时，IO 规划完全不同，需要对比 |
| 有设计原则（不只是参数表）| ✅ I²C 靠地址 / SPI 靠 CS / strapping 不能踩 / 控制器数是硬约束 |

**建议放到** `knowledge/E-案例与实测数据/ESP32-C6-IO规划与片选规则.md`——因为这是"实测数据 + 硬件选型指导"类。但**先让用户决定**——用户说进就进，用户说不进就先在 tomato 的 doc/ 里放着（当前文档就是这个）。

---

## 6. 当前 tomato 的 pinout.md 已经覆盖的 vs 本文档补充的

| 维度 | pinout.md v2.0.0 | 本文档补充 |
|---|---|---|
| GPIO 分配表（C6 rev A） | ✅ 有 | — |
| 分级编号索引 | ✅ 有 | — |
| 可组合 IO 参考（4 个组合） | ✅ 有 | — |
| 功耗等级定义 | ✅ 有 | — |
| **ESP32-C6 物理 GPIO 总数/可用数** | ❌ 没写 | ✅ 30 QFN40 → 19 可用 |
| **片选规则（SPI CS / I²C 地址）** | ❌ 没写 | ✅ 第 3 节 |
| **控制器硬约束（UART/SPI/I²C 数）** | ❌ 没写 | ✅ 第 1 节 |
| **strapping 管脚坑** | ❌ 没写 | ✅ 第 4 节 |
| **watchdog 的 ESP32-C6 几乎零 GPIO** | ❌ tomato 视角 | ✅ 第 2 节场景 B |
| **满配场景 IO 预算** | 有 4 个组合 | 场景 C 更完整（MAX30102 + LD2410 + INMP441 同时接）|

---

## 🔗 交叉引用

**知识库教案（物理事实 + 设计纪律 + 排错清单三位一体）**：
- `knowledge/E-案例与实测数据/E11-ESP32-C6-IO物理事实与硬件规划.md` ← **本文档的物理事实来源**（GPIO 数 / 控制器 / strapping）
- `knowledge/F-愿景与方法论/F24-硬件分级编号与抽象接口纪律.md` ← **GPIO 分级递增设计纪律**（§3.5 硬件部署层，通用底座 + HTML 换应用的物理基础）
- `knowledge/B-电子工程/B09-片选选通与总线字节的可信边界.md` ← **片选理论 + ESP32-C6 排错清单**（§7 接错顺序 10 步排错）

**项目文档**：
- tomato 硬件引脚分配表：[01-pinout.md](01-pinout.md)
- tomato 模拟器说明书：[02-模拟器说明书.md](02-模拟器说明书.md)
- watchdog 硬件规格：[watchdog 01-硬件规格与协议.md](../../aicu-app-watchdog/doc/🔵-physical/01-硬件规格与协议.md)

**原始数据来源**：
- Espressif ESP32-C6 Datasheet v1.5（PDF）：[官网下载](https://www.espressif.com.cn/sites/default/files/documentation/esp32-c6_datasheet_cn.pdf)
- ESP32-C6 Features（Zephyr 文档）：https://docs.zephyrproject.org/latest/boards/espressif/common/soc-esp32c6-features.html
- MAX30102 I²C 协议：MAX30102 Datasheet v1.2 §9
