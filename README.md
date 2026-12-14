# FocusGuard: The Tomato Light | 番茄专注灯

> **想接入 AICU-SS？**
> 1. 读协议：`aicu-ss/doc/bus-protocol.md`（三张表）
> 2. 无硬件调试：`aicu-app-tomato/html`，`node web/serve.js`，选 mock 通道
> 3. 有硬件烧录：`aicu-app-tomato/fw`，bin 文件 + 三张表
> 4. 做新业务：写 `core/business-你的业务.js`，固件不改

## 🧊 固件是什么（一页说明，开发者必读）

**它是什么**：通用物理事件服务器。只认总线协议，不认业务。

**它不做什么**：不实现"番茄钟""会议勿扰"等业务判断，不做云端对账，不依赖 HTML 在线。

**它对外只暴露什么**：
- 下行指令（HTML → 固件）：`SET_MODE` / `SET_THRESHOLD` / `ARM` / `DISARM` / `PING`
- 上行事件（固件 → HTML）：`DISTURBANCE` / `STATE_CHANGE` / `HEARTBEAT` / `SENSOR_READING`
- 只读对账接口：`GET /api/aicu/events?since=<device_ts>`

**怎么烧录**：bin 文件 → 指向 `aicu-ss/specs/aicu_bus_protocol.h`。

**固件不实现业务逻辑。业务判断在 HTML 侧。换 HTML 页面，不换固件。**

> 协议完整定义见主仓 `aicu-ss/specs/aicu_bus_protocol.h` + `doc/bus-protocol.md`。
> 无硬件调试 → `aicu-app-tomato/html`，`node web/serve.js`，选 mock 通道。

---

> **本仓三层截断定位**：
> | 层级 | 本仓位置 | 说明 |
> |---|---|---|
> | 🔵 第一级·物理层 | `Hardware/KiCad/`（**占位**，学习临时文件已归档到 `_archive/tomato-fw-kicad-learning-2026-12-14/`）、`Firmware/now/v1.0.1/esp32/ButtonManager.cpp` / `BuzzerManager.cpp` / `SensorManager.cpp` / `DisplayManager.cpp` / `LEDManager.cpp` | ESP32 GPIO 驱动 = 当前真实物理层；正式硬件设计待立项回填 KiCad |
> | 🟠 第二级·判决层 | `Firmware/now/v1.0.1/esp32/SensorManager.cpp`（阈值比较） | 传感器数据超过阈值 → 触发番茄钟状态转换 |
> | 🟣 第三级·认知层 | `Firmware/now/v1.0.1/esp32/StateManager.cpp` / `ScreenSaver.cpp` / `WebManager.cpp` | 番茄钟状态机 + 呼吸灯 + Web UI |
>
> **规约链**：主仓 `specs/aicu_hal.h`（硬件抽象层）→ 本仓 `Firmware/now/v1.0.1/esp32/` → 小程序上游 `aicu-app-tomato-wechat`
> **Firmware/archive/** = 🏷️ 历史版本（v0.0.0-mvp / v0.0.1 / v0.1.1），**不是现行规约**。现行版本 = `Firmware/now/v1.0.1/esp32/`
> **文档**：`doc/`（设计说明），源码内有 `Firmware/now/v1.0.1/esp32/doc/`（固件内部文档）

---

> **本仓锚点速查**：
> - ESP32-S3 双核钉核 = 快慢系统解耦 L2 级 → `knowledge/D-控制理论与系统/D14-快慢系统解耦与钉核纪律.md`
> - 传感器采样 = 🔵 物理层截断 → `knowledge/B-电子工程/B01-施密特滞回.md`（按键消抖 = 数字滞回）

---

## 🧠 知识盲点线索速查

> 遇到概念盲区？按代码所在三层，去**主仓 `aicu-ss/knowledge/`** 找对应教案。
> knowledge 总入口：`aicu-ss/knowledge/README.md`（交叉矩阵 + 四条阅读路径）
> 每个教案文件头部都有**三层截断位置**徽章（本次全量加的）。

**物理层盲点：**

| 文件 | 卡在哪 | knowledge/ |
|---|---|---|
| `Firmware/now/v1.0.1/esp32/SensorManager.cpp` | DHT11/PIR/HC-SR04 采样怎么控误差？为什么要平均？ | `A11-ADC量化` + `B05-盲杖触觉带宽` |
| `Firmware/now/v1.0.1/esp32/ButtonManager.cpp` | 按键消抖为什么能工作？硬件还是软件实现好？ | `B01-施密特滞回`（按键消抖本质就是数字滞回）|
| `Hardware/KiCad/` | **学习稿已归档**，真正的物理层现在在 Firmware ESP32 驱动（同上 SensorManager/ButtonManager）| — |

**判决层盲点：**

| 文件 | 卡在哪 | knowledge/ |
|---|---|---|
| `Firmware/now/v1.0.1/esp32/SensorManager.cpp` 里的阈值比较 | PIR 触发阈值怎么定？专注期间为什么禁用？ | `C03-阈值动态与适应` + `D02-滞回系统稳定性` |
| `Firmware/now/v1.0.1/esp32/StateManager.cpp` | 番茄钟状态转换为什么要"软启动"？ | `D04-混合动态系统` + `D03-一阶低通滤波器` |

**认知层盲点：**

| 文件 | 卡在哪 | knowledge/ |
|---|---|---|
| `Firmware/now/v1.0.1/esp32/WebManager.cpp` | Web 配置怎么保证不回写底层封印？ | `F08-AI具身的三条物理红线` + `F20-从原始采样到采信链的读法` |
| 将来和小程序 aicu-app-tomato-wechat 对接 | 两层状态怎么同步不漂移？ | `H10-中立网关的双接口与责任切割` |

---

## 项目简介 | Project Overview

**English:**\
This is the first practical implementation of the AICU-SS architecture: a physical guardian for deep work in open offices. A Tomato timer with immersive focus mode, breathing LED effects, and game-like sound feedback.

**中文：**\
这是 AICU-SS 架构的第一个实际实现：开放式办公室中深度工作的物理守护者。一个带有沉浸式专注模式、呼吸灯效果和游戏化音效反馈的番茄钟计时器。

***

## 📋 日期日志 | Date Log

- **2026/5/24** - Bug修复与优化：1.修复SSD1306 API混用问题，改为全局对象模式；2.DHT11 GPIO从10改为7（避免与系统冲突）；3.专注期间禁用PIR检测；4.创建详细问题分析文档
- **2026/5/23** - ESP32 v1.0.1 Update: 番茄工作法功能完善：1.专注模式（25分钟）不检测干扰；2.休息模式（5分钟）后开始检测活动，每分钟检测一次，共两次；检测不到活动：蜂鸣两声+5秒黄灯闪烁；3.空闲1小时提醒/软关机
- **2026/5/23** - ESP32 v1.0.1 Release: 模块化架构完成，新增 SSD1306 软件 SPI 驱动、屏保动画（流星雨+下雨特效）、DHT11/PIR 传感器支持、音效系统、Web 配置 API；支持 ESP32-S3 和 ESP32-C6 双平台
- **2026/5/22** - ESP32-C6 V0.0.1 Soft Reset: 实现软复位功能，修复计时器状态管理问题
- **2026/5/15** - ESP32-C6 V0.0.1 Hardware Update: 改用板载 RGB LED（GPIO8）替代外接灯带，简化硬件设计；准备传感器版本 v0.0.2 开发
- **2026/5/15** - System Configuration: 添加系统配置页面(/config)、AP热点功能、WiFi连接超时机制(15秒)、长按重置WiFi功能、信息脱敏、Preferences持久化存储
- **2026/5/14** - Archive & Cleanup: 将 MVP 版本归档至 archive/v0.0.0-mvp，清理敏感凭证信息；发布 V0.1.0-esp32c6+SSD1306
- **2026/5/13** - ESP32-C6 V0.0.1 Web Interface Sync: TomatoLight\_GC7789固件的Web界面完全对齐HTML demo效果，实现沉浸式专注模式、呼吸灯效果、干扰检测、Apache License 2.0协议弹窗等完整功能；加入蜂鸣器和显示屏硬件支持
- **2026/5/11** - Hardware Decision: 暂停 STC8G1K08A 开发，因其开发环境不友好、调试困难，继续使用 ESP32 系列作为主控芯片
- **2026/5/6** - V1.0.2 Update: Dynamic LED control (30→25→20→15→10颗灯珠递减)、呼吸频率随时间逐渐变慢、Web呼吸效果同步、Apache License 2.0协议弹窗、独立硬件LED模块(GPIO15绿灯/GPIO16黄灯)
- **2026/5/5** - V1.0.2 Release: API状态端点增强、前端同步改进、添加状态轮询机制、修复硬件状态查询功能；背景呼吸效果与HTML demo同步
- **2026/4/27** - The HTML demo is ready.push to show.
- **2026/4/26** - Hardware Migration Decision: Switched primary development platform from CC2540 to ESP32-S3 for better LED strip control and development convenience. CC2540 remains the target for future mass production due to its ultra-low power and cost.
- **2026/4/20** - Project Start (Day 1)

***

## 📋 功能待开发清单 | TODO List

### 高优先级 🔴

- [x] DHT11实际测试验证（GPIO7）
- [ ] PIR专注期间禁用的实际测试
- [x] Web页面温度实时显示集成
- [x] SSD1306屏幕镜像修复验证

### 中优先级 🟡

- [x] 软关机功能完善（GPIO13长按3秒）
- [x] 屏保动画优化（流星雨+下雨）
- [ ] 温度高于阈值提醒功能

### 低优先级 🟢

- [ ] 历史数据记录
- [ ] 多语言支持
- [ ] OTA远程升级

***

## 📚 核心模块说明 | Core Modules

### 1. 番茄工作法流程 (Pomodoro Workflow)

```
┌─────────────────────────────────────────────────────────┐
│                     待机状态 (IDLE)                      │
│                 按下按键 → 开始专注                       │
└─────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────┐
│                   专注模式 (FOCUS)                       │
│                        25分钟                           │
│              ★ 专注期间禁用PIR检测 ★                      │
│         按键切换：正常显示 → 温度显示 → 关闭屏幕           │
└─────────────────────────────────────────────────────────┘
                            ↓ 15秒警告
┌─────────────────────────────────────────────────────────┐
│                   休息模式 (BREAK)                       │
│                         5分钟                           │
│   前5分钟不检测 → 之后每分钟检测一次，共2次               │
│   检测不到活动 → 蜂鸣两声 + 5秒黄灯闪烁                   │
└─────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────┐
│                    待机状态 (IDLE)                      │
└─────────────────────────────────────────────────────────┘
```

**空闲提醒机制**：

- 30分钟无操作：蜂鸣器提醒
- 1小时无操作：提示软关机

***

### 2. 传感器管理 (SensorManager)

| 功能   | API                  | 说明          |
| ---- | -------------------- | ----------- |
| 读取温度 | `getTemperature()`   | 返回浮点数       |
| 读取湿度 | `getHumidity()`      | 返回浮点数       |
| 检测占用 | `isOccupied()`       | PIR有人返回true |
| 高温占用 | `isHotAndOccupied()` | 温度>=27°C且有人 |
| 空闲超时 | `isIdleTimeout(ms)`  | 超时检测        |

**阈值配置**：

```cpp
SensorManager::tempWarningThreshold = 27.0f;   // 警告阈值
SensorManager::tempCriticalThreshold = 32.0f; // 临界阈值
SensorManager::motionTimeout = 300000UL;       // 5分钟超时
```

**回调机制**：

```cpp
SensorManager::setOnTempWarning(onTemperatureWarning);  // 温度警告
SensorManager::setOnTempCritical(onTemperatureCritical); // 温度临界
SensorManager::setOnMotionDetected(onMotionDetected);   // 检测到人
SensorManager::setOnMotionTimeout(onMotionTimeout);     // 人离开
```

***

### 3. 显示管理 (DisplayManager)

**显示模式**：

```cpp
namespace DisplayManager {
    MODE_NORMAL,      // 正常显示（倒计时+传感器）
    MODE_TEMPERATURE, // 仅显示温度
    MODE_OFF          // 关闭屏幕
}
```

**复用函数**：

| 函数                       | 用途           |
| ------------------------ | ------------ |
| `drawTitleBar(title)`    | 绘制标题栏        |
| `drawTime(time, y)`      | 绘制普通时间       |
| `drawTimeLarge(time, y)` | 绘制大号时间(8x16) |
| `drawSensorData(y)`      | 绘制温湿度数据      |

**SSD1306 API**（全局对象模式）：

```cpp
display.clearDisplay();        // 清除缓冲区
display.display();             // 刷新屏幕
display.drawPixel(x, y, SSD1306_WHITE);  // 绘制像素
display.setTextSize(1);       // 字体大小
display.setCursor(0, 0);       // 光标位置
```

**按键切换**：专注/休息模式下，短按循环切换显示模式

***

### 4. LED颜色常量

```cpp
LEDManager::COLOR_RED      // 红色 - 干扰警告
LEDManager::COLOR_BLUE     // 蓝色 - 干扰警告
LEDManager::COLOR_GREEN    // 绿色 - 专注
LEDManager::COLOR_YELLOW   // 黄色 - 活动提醒
LEDManager::COLOR_ORANGE   // 橙色 - 高温提醒
LEDManager::COLOR_WHITE    // 白色
```

***

### 5. 音效系统

```cpp
BuzzerManager::playAlarmSound();          // 报警音 - 急促三连
BuzzerManager::playWarningSound();         // 警告音 - 单次长鸣
BuzzerManager::playNotificationSound();   // 通知音 - 轻快双响
BuzzerManager::playCoinSound();            // 金币音 - 游戏效果
BuzzerManager::playMarioPipeSound();       // 管道音 - 开机音效
BuzzerManager::playBeep(freq, duration);  // 自定义蜂鸣
```

***

## 📁 关键文档 | Key Documents

| 文档                                                                                 | 说明                        |
| ---------------------------------------------------------------------------------- | ------------------------- |
| [更新日志\_v1.0.2.md](Firmware/now/v1.0.1/esp32/更新日志_v1.0.2.md)                        | 详细更新记录和Bug修复过程            |
| [错误原因分析.md](Firmware/now/v1.0.1/esp32/错误原因分析.md)                                   | SSD1306 API混用问题分析         |
| [API混用问题分析.md](Firmware/now/v1.0.1/esp32/API混用问题分析.md)                             | 三种API混用问题详细说明             |
| [Adafruit\_SSD1306\_API说明.md](Firmware/now/v1.0.1/esp32/Adafruit_SSD1306_API说明.md) | Adafruit\_SSD1306库正确API用法 |
| [库使用分析报告.md](Firmware/now/v1.0.1/esp32/库使用分析报告.md)                                 | 项目库使用情况分析                 |
| [Pomodoro\_Workflow.md](Firmware/now/v1.0.1/esp32/Pomodoro_Workflow.md)            | 番茄工作法详细流程                 |
| [DisplayManager\_Usage.md](Firmware/now/v1.0.1/esp32/DisplayManager_Usage.md)      | 显示管理使用指南                  |
| [SensorManager\_Usage.md](Firmware/now/v1.0.1/esp32/SensorManager_Usage.md)        | 传感器管理使用指南                 |

***

## 🎯 项目目标 | Purpose

**English:**\
To create a non-intrusive, privacy-respecting device that uses physical sensing (sound/presence) to protect individual focus time and visually communicate availability to colleagues.

**中文：**\
创建一个非侵入式、尊重隐私的设备，使用物理感知（声音/存在）来保护个人专注时间，并向同事直观地传达可用性状态。

***

## 🔧 硬件实现 | Hardware Implementation

### 硬件组件 | Hardware Components

**GC7789 Version:**

| Component | English Name                       | Chinese Name                | Quantity |
| --------- | ---------------------------------- | --------------------------- | -------- |
| MCU       | ESP32-C6                           | ESP32-C6 主控                 | 1        |
| Display   | 1.54" GC9A01A 240x240 Round Screen | 1.54英寸 GC9A01A 240×240 圆形屏幕 | 1        |
| LED       | NeoPixel LED Strip (4 LEDs)        | NeoPixel LED 灯带（4颗）         | 1        |
| Buzzer    | Passive Buzzer                     | 无源蜂鸣器                       | 1        |
| Button    | Tactile Push Button                | 轻触按键                        | 1        |

**SSD1306 Version:**

| Component | English Name                | Chinese Name                  | Quantity |
| --------- | --------------------------- | ----------------------------- | -------- |
| MCU       | ESP32-C6                    | ESP32-C6 主控                   | 1        |
| Display   | 0.96" SSD1306 128x64 OLED   | 0.96英寸 SSD1306 128×64 OLED 屏幕 | 1        |
| LED       | NeoPixel LED Strip (4 LEDs) | NeoPixel LED 灯带（4颗）           | 1        |
| Buzzer    | Passive Buzzer              | 无源蜂鸣器                         | 1        |
| Button    | Tactile Push Button         | 轻触按键                          | 1        |

### GPIO 引脚分配 | GPIO Pin Mapping

#### ESP32-C6 V0.0.1 (TheTomotaLightTimer)

| ESP32-C6 GPIO | Function    | English Description            | Chinese Description |
| ------------- | ----------- | ------------------------------ | ------------------- |
| GPIO4         | BUTTON\_PIN | Tactile Button (INPUT\_PULLUP) | 按键开关（内部上拉）          |
| GPIO6         | BUZZER\_PIN | Passive Buzzer (PWM)           | 无源蜂鸣器（PWM 控制）       |
| GPIO8         | LED\_PIN    | On-board RGB LED (WS2812B)     | 板载 RGB LED（WS2812B） |
| GPIO9         | BUTTON\_PIN | Tactile Button (Alternative)   | 按键开关（备选）            |

#### ESP32-C6 V0.0.2 (TomatoLight\_Sensor)

| ESP32-C6 GPIO | Function    | English Description            | Chinese Description |
| ------------- | ----------- | ------------------------------ | ------------------- |
| GPIO4         | BUTTON\_PIN | Tactile Button (INPUT\_PULLUP) | 按键开关（内部上拉）          |
| GPIO6         | BUZZER\_PIN | Passive Buzzer (PWM)           | 无源蜂鸣器（PWM 控制）       |
| GPIO8         | LED\_PIN    | On-board RGB LED (WS2812B)     | 板载 RGB LED（WS2812B） |
| GPIOXX        | PIR\_SENSOR | PIR Motion Sensor              | 人体红外传感器             |
| GPIOXX        | MIC\_SENSOR | Electret Microphone            | 驻极体麦克风              |

#### ESP32-C6 V1.0.1 (模块化架构)

| ESP32-C6 GPIO | Function      | English Description               | Chinese Description |
| ------------- | ------------- | --------------------------------- | ------------------- |
| GPIO7         | DHT11\_PIN    | DHT11 Temperature/Humidity Sensor | 温湿度传感器              |
| GPIO8         | LED\_PIN      | On-board RGB LED (WS2812B)        | 板载 RGB LED          |
| GPIO9         | BUTTON\_PIN   | Tactile Button                    | 按键开关                |
| GPIO11        | PIR\_PIN      | PIR Motion Sensor                 | 人体红外传感器             |
| GPIO19        | BUZZER\_PIN   | Passive Buzzer                    | 无源蜂鸣器               |
| GPIO2         | SSD1306\_SCK  | SSD1306 SPI Clock                 | OLED时钟              |
| GPIO3         | SSD1306\_SDA  | SSD1306 SPI Data                  | OLED数据              |
| GPIO4         | SSD1306\_DC   | SSD1306 Data/Command              | OLED数据/命令           |
| GPIO5         | SSD1306\_RST  | SSD1306 Reset                     | OLED复位              |
| GPIO13        | POWER\_BUTTON | Soft Shutdown Button              | 软关机按钮               |

#### ESP32-C6 GC7789/SSD1306 版本

| ESP32-C6 GPIO | Function    | English Description            | Chinese Description |
| ------------- | ----------- | ------------------------------ | ------------------- |
| GPIO9         | BUTTON\_PIN | Tactile Button (INPUT\_PULLUP) | 按键开关（内部上拉）          |
| GPIO15        | TFT\_CS     | TFT Chip Select                | 屏幕片选                |
| GPIO18        | LED\_PIN    | NeoPixel LED Data              | LED 灯带数据            |
| GPIO19        | BUZZER\_PIN | Passive Buzzer (PWM)           | 无源蜂鸣器（PWM 控制）       |
| GPIO20        | TFT\_DC     | TFT Data/Command Select        | 数据/命令选择             |
| GPIO21        | TFT\_RES    | TFT Reset                      | 屏幕复位                |
| GPIO22        | TFT\_SCK    | SPI Clock                      | SPI 时钟              |
| GPIO23        | TFT\_SDA    | SPI Data (MOSI)                | SPI 数据              |

#### ESP32-S3 V1.0.2/1.0.3 版本

| ESP32-S3 GPIO | Function         | English Description            | Chinese Description |
| ------------- | ---------------- | ------------------------------ | ------------------- |
| GPIO0         | BUTTON\_PIN      | Tactile Button (INPUT\_PULLUP) | 按键开关（内部上拉）          |
| GPIO14        | LED\_PIN         | NeoPixel LED Strip Data        | WS2812B 灯带数据        |
| GPIO15        | GREEN\_LED\_PIN  | Independent Green LED          | 独立绿色 LED            |
| GPIO16        | YELLOW\_LED\_PIN | Independent Yellow LED         | 独立黄色 LED            |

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

***

## 💻 代码部署 | Code Deployment

### 固件位置 | Firmware Location

```
Firmware/esp32c6/V0.0.1/TomatoLight_GC7789/
├── TomatoLight_GC7789.ino    # Main firmware | 主固件
└── README.md                 # Module documentation | 模块文档
```

### 库依赖 | Library Dependencies

| Library Name      | Installation    | Purpose           |
| ----------------- | --------------- | ----------------- |
| Adafruit NeoPixel | Library Manager | LED strip control |
| Adafruit ST7789   | Library Manager | Display driver    |
| Adafruit GFX      | Library Manager | Graphics library  |
| WiFi              | Built-in        | WiFi connectivity |
| WebServer         | Built-in        | Web server        |
| WiFiUdp           | Built-in        | UDP for NTP       |
| NTPClient         | Library Manager | Network time sync |

### WiFi 配置 | WiFi Configuration

**首次配置 / WiFi重置:**

1. 长按按键3秒，设备进入AP热点模式
2. 手机/电脑连接热点 `TomatoLight-AP`，密码 `12345678`
3. 访问 `192.168.4.1` 进入配置页面
4. 设置WiFi名称和密码，保存后设备自动重启连接

**AP热点信息:**

| Item       | Value            |
| ---------- | ---------------- |
| SSID       | `TomatoLight-AP` |
| Password   | `12345678`       |
| IP Address | `192.168.4.1`    |

**按键功能:**

| Action           | Description                  | Chinese        |
| ---------------- | ---------------------------- | -------------- |
| Short Press      | Start timer / Toggle display | 启动计时器 / 切换显示开关 |
| Long Press (3s+) | Reset WiFi configuration     | 重置WiFi配置并重启    |

**WiFi连接超时:**

- WiFi连接超时时间: 15秒
- 超时后自动进入AP热点模式

### Web 界面 | Web Interface

After connecting to WiFi, access the device at its IP address (shown in Serial Monitor):

| Endpoint      | Method | Function                         |
| ------------- | ------ | -------------------------------- |
| `/`           | GET    | Main interface                   |
| `/status`     | GET    | Get timer state (JSON)           |
| `/start`      | GET    | Start focus timer                |
| `/reset`      | GET    | Reset timer to idle              |
| `/config`     | GET    | Configuration page               |
| `/api/info`   | GET    | System info (version, model, IP) |
| `/api/config` | GET    | Get current configuration        |
| `/api/config` | POST   | Save configuration               |

### Web 功能 | Web Features

- 🎨 **Immersive Focus Mode | 沉浸式专注模式**: Fullscreen experience with breathing background
- 🍅 **Tomato Timer | 番茄计时器**: 25-minute focus + 5-minute break
- ⚠️ **Disturbance Detection | 干扰检测**: Touch detection with warning overlay
- ⚠️ **System Configuration | 系统配置**: WiFi settings, LED color customization, buzzer control
- 📜 **Apache License 2.0 Modal | 许可证弹窗**: License agreement display

### 配置功能 | Configuration Features

| Feature        | English                                     | Chinese     |
| -------------- | ------------------------------------------- | ----------- |
| WiFi Setup     | Configure SSID and password                 | 配置WiFi名称和密码 |
| LED Brightness | Adjust LED brightness (0-255)               | 调节LED亮度     |
| Focus Color    | Customize focus mode color                  | 自定义专注模式颜色   |
| Break Color    | Customize break mode color                  | 自定义休息模式颜色   |
| Buzzer Toggle  | Enable/disable sound effects                | 启用/禁用蜂鸣器    |
| System Info    | Display firmware version and hardware specs | 显示固件版本和硬件规格 |

***

## 🚦 状态逻辑与社交契约 | State Logic & Social Contract

### 状态定义 | State Definition

| State     | English        | Chinese | LED Effect      | Display Color     |
| --------- | -------------- | ------- | --------------- | ----------------- |
| IDLE      | Idle / Standby | 待机      | Off             | White (breathing) |
| FOCUS     | Deep Work      | 专注      | Green Breathing | Green             |
| BREAK     | Break/Rest     | 休息      | Yellow Solid    | Yellow            |
| COMPLETED | Completed      | 完成      | Off             | Orange            |

### 社交契约 | Social Contract

The RGB LED implements a "traffic light" protocol for workplace etiquette:

| State         | LED                    | Meaning                 | Social Rule                                        |
| ------------- | ---------------------- | ----------------------- | -------------------------------------------------- |
| **IDLE**      | Off / White            | Normal operation        | Available for interaction                          |
| **FOCUS**     | 🟢 Green (Breathing)   | 25-min focus session    | **Constitution-level protection** (Do Not Disturb) |
| **BREAK**     | 🟡 Yellow (Slow Blink) | 5-min rest period       | Avoid unless urgent (Cognitive reboot)             |
| **COMPLETED** | 🔴 Red (Solid/Pulse)   | Interrupted / Task done | Open for discussion & handover                     |

***

## 🎮 番茄钟流程 | Tomato Flow

### 完整流程 | Complete Flow

1. **Press Button | 按下按钮** → Coin sound effect + LED animation | 投币音效 + LED 动画
2. **25-min Focus | 25分钟专注** → Green breathing LED | 绿色呼吸灯
3. **Focus Complete | 专注完成** → Auto-switch to break | 自动切换到休息
4. **5-min Break | 5分钟休息** → Yellow solid LED | 黄色常亮
5. **Cycle Complete | 周期完成** → Mario victory sound + pipe sound + LED off | 超级玛丽过关音效 + 下水道音效 + LED 关闭

### 音效功能 | Sound Effects

| Sound             | Effect                | Notes                     |
| ----------------- | --------------------- | ------------------------- |
| **Coin Sound**    | Two-tone chime        | When starting timer       |
| **Mario Victory** | Iconic victory melody | When full cycle completes |
| **Pipe Sound**    | Descending tone       | After victory music       |

### 呼吸灯参数 | Breathing LED Parameters

```cpp
const int BREATH_STEP = 3;              // Brightness change step | 亮度变化步长
const unsigned long BREATH_INTERVAL = 30; // Update interval (ms) | 更新间隔（毫秒）
```

***

## ⚡ AICU 通道映射 | AICU Channel Mapping

Each AICU channel is mapped to a specific physical sensor:

| Channel | SS Module    | Sensor          | Function                                   |
| ------- | ------------ | --------------- | ------------------------------------------ |
| **CH0** | SS\_Sound    | Electret Mic    | Detects conversation & noise interruptions |
| **CH1** | SS\_Presence | PIR / IR Sensor | Monitors user presence (seated/away)       |
| **CH2** | SS\_UserIO   | Tactile Button  | User initiation & manual override          |
| **CH3** | (Reserved)   | —               | Future expansion (e.g., thermal)           |

***

## 📦 版本信息 | Version Information

| Version    | Branch   | Platform            | Description               | Status            |
| ---------- | -------- | ------------------- | ------------------------- | ----------------- |
| **V0.0.1** | ESP32-C6 | TheTomotaLightTimer | 基础番茄计时器，板载RGB，Web界面，蜂鸣器报警 | ✅ Active          |
| **V0.0.2** | ESP32-C6 | TomatoLight\_Sensor | 传感器集成版本（PIR+麦克风）          | 🔄 In Development |
| **V0.1.0** | ESP32-C6 | GC7789/SSD1306      | 显示屏版本，支持番茄计时显示            | ✅ Stable          |
| **v1.0.2** | Arduino  | ESP32-S3            | 完整功能版，独立LED控制，跑马灯效果       | ✅ Stable          |
| **v1.0.3** | ESP-IDF  | ESP32-S3            | ESP-IDF原生版本，模块化架构         | 📚 Reference      |
| **v1.0.1** | Arduino  | ESP32-S3            | 模块化学习版本                   | 📚 Archived       |
| **v1.0.0** | Arduino  | ESP32-S3            | MVP最小可行版本                 | 📚 Archived       |
| **V0.0.0** | Arduino  | ESP8266             | 初始版本                      | 📚 Archived       |

***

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
├── doc/
│   ├── design_decisions.md
│   ├── how2use.md
│   ├── key.txt
│   └── pinout.md
├── LICENSE
└── README.md
```

***

## 🔧 开发提示 | Development Tips

**English:**

- Use an ATX breakout board for convenient 5V/3.3V power
- CC2540 remains target for future mass production due to ultra-low power and cost
- Current dev platform: ESP32-S3 / ESP32-C6 for better LED strip control

**中文：**

- 买个 ATX 转出板，用 5V 和 3.3V 超方便
- CC2540 仍是未来量产目标，因其超低功耗和成本优势
- 当前开发平台：ESP32-S3 / ESP32-C6，便于 LED 灯带控制

***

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

***

## 💡 项目愿景 | Project Vision

**English:**\
A Physical AI companion for deep work, sprouting from the aicu-ss silicon-based seed.

**中文：**\
源自 aicu-ss 硅基种子的物理 AI 伴侣，守护你的深度专注。

***

*Part of the AICU-SS Project by YinHarmony. Licensed under Apache 2.0.*
