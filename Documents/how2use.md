&#x20;

***

# FocusGuard Tomato Light 番茄灯

### A Behavioral Protocol Hardware for Deep Work

### 一个用于深度工作的行为协议硬件

**Status 当前状态**: Prototyping Phase 原型开发阶段

**Last Updated 上次更新**: 2026-5-22

**Version 版本**: v0.0.1 (ESP32-C6) / v1.0.2 (ESP32-S3)

***

## 📅 Changelog 更新日志

### [v0.0.1] - 2026-05-22 (ESP32-C6)

**New Features 新功能:**
- ✅ 实现基础番茄工作法计时（25分钟专注 + 5分钟休息）
- ✅ WS2812B LED 灯光控制（使用 Adafruit_NeoPixel 库）
- ✅ 绿色呼吸灯效果（专注模式）
- ✅ 黄色常亮（休息模式）
- ✅ 物理按钮触发（GPIO4）
- ✅ 蜂鸣器报警（GPIO6）- 周期结束时短鸣2次
- ✅ Web 服务器状态显示
- ✅ 状态锁定机制（启动后不可中断）

**Hardware Configuration 硬件配置:**
- **GPIO4**: 物理按钮输入（下拉）
- **GPIO10**: WS2812B LED 数据引脚（4颗灯珠）
- **GPIO6**: 蜂鸣器输出

**Files Modified 修改文件:**
- `Firmware/esp32c6/V0.0.1/TheTomotaLightTimer/TheTomotaLightTimer.ino` - 主程序
- `Firmware/esp32c6/V0.0.1/TheTomotaLightTimer/platformio.ini` - PlatformIO 配置

---

### [v1.0.2] - 2026-04-27 (ESP32-S3)

**New Features 新功能:**
- ✅ 完整状态机实现（专注/休息/干扰/预告/结束）
- ✅ 灯光协议完整实现
- ✅ 跑马灯预告效果
- ✅ 展示模式（启动时的灯光表演）
- ✅ PIR和麦克风传感器框架（待集成）
- ✅ 变频呼吸效果（随时间加快）
- ✅ 干扰检测机制框架

**Files Modified 修改文件:**
- `Firmware/prototype_esp32s3/esp32s3/v1.0.2 dev/TheTomatoLight/TheTomatoLight.ino` - 主程序

---

## 📄 Overview 项目概述

FocusGuard 是一款将“番茄工作法”仪式化和实体化的智能硬件。它通过**不可中断的计时、环境监控和强视觉信号**，帮助用户建立专注纪律，并明确地向他人传达“请勿打扰”的状态。

FocusGuard is a smart hardware that ritualizes and materializes the "Tomato Technique." It helps users establish focus discipline and clearly communicates a "Do Not Disturb" status to others through **non-interruptible timing, environmental monitoring, and strong visual signals.**

### Core Philosophy 核心理念

- **For Self-Constraint 自我约束**: It is a tool for personal discipline, not for corporate performance monitoring.
- **Signal to Others 对外信号**: The primary constraint is on **others**​ (via light signals), not the user themselves.
- **Commitment Device 承诺机制**: Once started, the 25-minute focus session is **non-cancellable**, reinforcing the commitment to deep work.

***

## 🎨 Function & Light Protocol 功能与灯光协议

The device indicates status through a WS2812B LED strip (or individual LEDs in production).

设备通过 WS2812B LED灯带（量产版为独立LED）指示状态。

| 状态      | 灯光表现               | 时长       | 描述                                              |
| :------ | :----------------- | :------- | :---------------------------------------------- |
| 🍅 专注中​ | 绿灯呼吸 频率随剩余时间减少而加快。 | 25 分钟    | 核心工作时间。PIR与麦克风处于活动监控状态。                         |
| 🔄 休整中​ | 黄灯常亮​              | 5 分钟     | 休息梳理时间。所有传感器禁用。                                 |
| ⚠️ 干扰中​ | 红灯闪烁 闪烁频率随每次干扰而增加。 | 持续至专注期结束 | 由离开座位（PIR）或持续噪音（麦克风）触发。                         |
| 预告状态​   | 跑马灯 (流水灯)​         | 15 秒     | 在“专注中 -> 休整中”和“休整中 -> 周期结束”切换前触发，作为状态即将变化的视觉预告。 |
| 周期结束​   | 黄灯闪烁 -> 熄灭​        | 闪烁 10 秒  | 总计30分钟（25+5）周期结束时，黄灯闪烁10秒后自动熄灭，系统进入待机。          |

**默认灯光参数 Default Light Parameters:**

- **Focus Breathing 专注呼吸**: Starts at 5s cycle, increases to 3s (last 5 min), then 1s (last 1 min). 起始周期5秒，最后5分钟加速至3秒，最后1分钟加速至1秒。
- **Alert Flashing 干扰闪烁**: Starts at 1 Hz, increases by 0.5 Hz per distraction, caps at 4 Hz. 起始1Hz，每次干扰增加0.5Hz，上限4Hz。

***

## ⚙️ How to Use 如何使用

1. **Start 开始**: Press the **physical button**. The light turns green and starts breathing. The 25-minute countdown begins. 按下**物理按钮**。灯光变绿并开始呼吸。25分钟倒计时开始。
2. **Focus Session 专注期间**:
   - Stay seated and avoid sustained conversation. 请保持就坐，避免持续交谈。
   - The system monitors the environment. 系统会监控环境。
   - If you leave your seat (**PIR triggered**) or there is sustained talking/noise (**Microphone triggered**), the light will turn **red and flash**​ as an alert. 如果您离开座位（**PIR触发**）或有持续交谈/噪音（**麦克风触发**），灯光将变为**红色并闪烁**以示警告。
   - **The timer cannot be paused or stopped.**​ 计时器无法暂停或停止。
3. **Break 休息**: After 25 minutes, the light automatically turns solid yellow for a 5-minute break. All monitoring stops. 25分钟后，灯光自动变为黄色常亮，进入5分钟休息。所有监控停止。
4. **Next Cycle 下一循环**: After the break, the system is ready for the next focus session. Press the button again to start. 休息结束后，系统准备就绪。再次按下按钮开始下一轮专注。

***

## 🚧 Development Progress 功能开发进度

### ESP32-C6 分支 (v0.0.1)

| Module 模块                     | Status 状态          | Details 详情                                                                                              | Next Step 下一步                                                                                                              |
| :----------------------------- | :----------------- | :------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- |
| Core State Machine             | ✅ Implemented 已实现 | 25/5分钟不可中断计时器，支持专注/休息/完成状态切换。                                                               | 集成干扰检测状态。                                                                                                              |
| 核心状态机​                        |                    |                                                                                                         |                                                                                                                            |
| Light Driver (WS2812B)         | ✅ Implemented 已实现 | 使用 Adafruit_NeoPixel 库，支持绿色呼吸、黄色常亮效果。                                                          | 实现变频呼吸和红色干扰闪烁。                                                                                                        |
| 灯光驱动​                         |                    |                                                                                                         |                                                                                                                            |
| Web Server & API               | ✅ Implemented 已实现 | 提供状态显示网页和 JSON API。                                                                                    | 移除控制按钮，保持只读状态显示。                                                                                                      |
| 网络服务器与API​                    |                    |                                                                                                         |                                                                                                                            |
| Physical Button                | ✅ Implemented 已实现 | GPIO4 物理按钮支持，含去抖逻辑。                                                                                 | 完善按钮长按功能。                                                                                                                |
| 物理按钮​                         |                    |                                                                                                         |                                                                                                                            |
| Buzzer Alarm                   | ✅ Implemented 已实现 | GPIO6 蜂鸣器，周期结束时短鸣2次。                                                                                | 增加更多报警模式。                                                                                                                |
| 蜂鸣器报警​                        |                    |                                                                                                         |                                                                                                                            |
| PIR Sensor (Seat Monitoring)   | 🔄 Pending 待实现​    | 硬件定义完成。                                                                                               | 编写滤波逻辑，仅当动作持续>2秒时触发。                                                                                                |
| PIR传感器 (在座监控)​                |                    |                                                                                                         |                                                                                                                            |
| Microphone (Noise Monitoring)  | 🔄 Pending 待实现​    | 硬件定义完成。                                                                                               | 实现音量基线校准和持续噪音检测。                                                                                                      |
| 麦克风 (噪音监控)​                   |                    |                                                                                                         |                                                                                                                            |

---

### ESP32-S3 分支 (v1.0.2)

| Module 模块                     | Status 状态          | Details 详情                                                                                              | Next Step 下一步                                                                                                              |
| :----------------------------- | :----------------- | :------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- |
| Core State Machine             | ✅ Implemented 已实现 | 完整状态机，支持专注/休息/干扰/预告/结束状态。                                                                     | 优化状态切换逻辑。                                                                                                                |
| 核心状态机​                        |                    |                                                                                                         |                                                                                                                            |
| Light Driver (WS2812B)         | ✅ Implemented 已实现 | 完整灯光协议：绿色呼吸、黄色常亮、红色闪烁、跑马灯预告。                                                           | 优化变频呼吸算法。                                                                                                                |
| 灯光驱动​                         |                    |                                                                                                         |                                                                                                                            |
| Web Server & API               | ✅ Implemented 已实现 | 完整网页界面和 JSON API。                                                                                     | 移除控制按钮，保持只读状态显示。                                                                                                      |
| 网络服务器与API​                    |                    |                                                                                                         |                                                                                                                            |
| Demo Mode                      | ✅ Implemented 已实现 | 启动时的灯光展示流程。                                                                                          | 优化展示效果。                                                                                                                  |
| 展示模式​                         |                    |                                                                                                         |                                                                                                                            |
| PIR Sensor (Seat Monitoring)   | 🔄 Pending 待实现​    | 硬件定义完成。算法需加入滤波以忽略小动作。                                                                        | 编写滤波逻辑（例如，仅当动作持续>2秒时触发）。                                                                                          |
| PIR传感器 (在座监控)​                |                    |                                                                                                         |                                                                                                                            |
| Microphone (Noise Monitoring)  | 🔄 Pending 待实现​    | 硬件定义完成。需基线校准和持续噪音检测逻辑。                                                                        | 实现计算平均音量并检测持续尖峰（>30秒）的代码。                                                                                        |
| 麦克风 (噪音监控)​                   |                    |                                                                                                         |                                                                                                                            |
| Physical Button                | ✅ Implemented 已实现 | 物理按钮集成完成。                                                                                            | 完善长按功能。                                                                                                                  |
| 物理按钮​                         |                    |                                                                                                         |                                                                                                                            |

---

### Production Hardware (CC2540)

| Module 模块                     | Status 状态          | Details 详情                                                                                              | Next Step 下一步                                                                                                              |
| :----------------------------- | :----------------- | :------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- |
| 量产硬件​                         | 📅 Future 未来计划​    | Target for low-power, battery-operated final product. 低功耗、电池供电的最终产品目标。                                  | Finalize ESP32 prototype first, then design CC2540 circuit and port firmware to pure C. 先完成ESP32原型，再设计CC2540电路并将固件移植为纯C语言。 |

***

## 🛠️ For Developers 开发者说明

### 当前代码库结构

```
Firmware/
├── esp32c6/
│   ├── V0.0.1/TheTomotaLightTimer/      # ESP32-C6 基础版本
│   ├── v0.1.1/TomatoLight_Sensor/       # 带传感器版本
│   ├── v0.2.0/TomatoLight_Sensor/       # 最新传感器版本
│   └── v0.0.2/TomatoLight_SSD1306/      # OLED显示版本
├── prototype_esp32s3/
│   └── esp32s3/v1.0.2 dev/TheTomatoLight/  # ESP32-S3 参考实现
├── esp8266/
│   └── TheTomatoTimer/                   # ESP8266 版本
└── archive/                             # 历史版本归档
```

### Platform 平台

| 分支 | 目标芯片 | 框架 | 状态 |
| :--- | :--- | :--- | :--- |
| ESP32-C6 | ESP32-C6 | Arduino | Active Development |
| ESP32-S3 | ESP32-S3 | Arduino | Reference Implementation |
| ESP8266 | ESP8266 | Arduino | Legacy |

### Libraries 库

- **Adafruit_NeoPixel**: WS2812B LED 控制
- **ArduinoJson**: JSON 数据处理
- **WebServer**: 内置 HTTP 服务器

### Architecture 架构

固件采用模块化开发，分离为：

- `State Machine`(业务逻辑)
- `Light Driver`(WS2812B控制)
- `Sensor Manager`(PIR与麦克风)
- `Web Interface`(状态显示)

**The physical button is the single source of truth for initiating a focus session.**​ 物理按钮是发起专注会话的唯一信源。

### Building 构建说明

**PlatformIO CLI 命令**:

```bash
# 编译
platformio run

# 上传
platformio run --target upload

# 串口监视
platformio run --target monitor
```

**配置文件**: `platformio.ini`

```ini
[env:esp32-c3-devkitm-1]
platform = espressif32
board = esp32-c3-devkitm-1
framework = arduino
monitor_speed = 115200
lib_deps =
    adafruit/Adafruit NeoPixel@^1.12.0
upload_speed = 921600
```

### Debug Tips 调试建议

1. **串口日志**: 默认使用 Serial (USB CDC)，波特率 115200
2. **LED 状态指示**: 不同颜色代表不同状态，可直接观察
3. **Web 界面**: 连接设备 WiFi 后访问设备 IP 查看状态

***

## 📁 Project Structure 项目结构

```
FocusGuard-Tomato-Light/
├── Firmware/                 # 固件代码
│   ├── esp32c6/             # ESP32-C6 分支
│   ├── esp32s3/             # ESP32-S3 分支
│   ├── esp8266/             # ESP8266 分支
│   └── archive/             # 历史版本
├── Hardware/                # 硬件设计文件
├── Documents/               # 文档
│   └── how2use.md          # 本文件
├── Tests/                   # 测试文件
│   └── html-demo/           # Web 界面演示
└── README.md                # 项目说明
```

---

**© 2026 悦和美物（YinHarmonoy, chider）**

Licensed under the Apache License, Version 2.0