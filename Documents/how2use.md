&#x20;

***

# FocusGuard Tomato Light 番茄灯

### A Behavioral Protocol Hardware for Deep Work

### 一个用于深度工作的行为协议硬件

**Status 当前状态**: Prototyping Phase 原型开发阶段

**Last Updated 上次更新**: 2026-4-27

***

## 📄 Overview 项目概述

FocusGuard 是一款将“番茄工作法”仪式化和实体化的智能硬件。它通过**不可中断的计时、环境监控和强视觉信号**，帮助用户建立专注纪律，并明确地向他人传达“请勿打扰”的状态。

FocusGuard is a smart hardware that ritualizes and materializes the "Pomodoro Technique." It helps users establish focus discipline and clearly communicates a "Do Not Disturb" status to others through **non-interruptible timing, environmental monitoring, and strong visual signals.**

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

The current prototype is under active development on the **ESP32-S3**​ platform.

当前原型正在 **ESP32-S3**​ 平台上积极开发。

| Module 模块                     | Status 状态          | Details 详情                                                                                              | Next Step 下一步                                                                                                              |
| :---------------------------- | :----------------- | :------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- |
| Core State Machine            | ✅ Implemented 已实现​ | Manages Focus/Break/Alert states and the non-interruptible 25/5 min timer. 管理专注/休息/干扰状态及不可中断的25/5分钟计时器。 | Integrate with physical button. 与物理按钮集成。                                                                                   |
| 核心状态机​                        |                    |                                                                                                         |                                                                                                                            |
| Light Driver (WS2812B)        | ✅ Implemented 已实现​ | Green breathing, yellow solid, and red flashing effects are functional. 绿色呼吸、黄色常亮、红色闪烁效果已实现。            | Implement frequency-variable breathing​ linked to remaining time. 实现与剩余时间联动的变频呼吸效果。                                        |
| 灯光驱动​                         |                    |                                                                                                         |                                                                                                                            |
| Web Server & API              | ⚠️ Partial 部分实现​   | A web page displays status. Buttons on the page are for TESTING ONLY. 网页可显示状态。页面上的按钮仅用于测试。              | Remove control buttons from the web UI. The only control is the physical button. 从网页界面移除控制按钮。唯一控制方式是物理按钮。                  |
| 网络服务器与API​                    |                    |                                                                                                         |                                                                                                                            |
| PIR Sensor (Seat Monitoring)  | 🔄 Pending 待实现​    | Hardware defined. Algorithm needs filtering to ignore small movements. 硬件已定义。算法需加入滤波以忽略小动作。             | Write filtering logic (e.g., trigger only if movement lasts >2 seconds). 编写滤波逻辑（例如，仅当动作持续>2秒时触发）。                          |
| PIR传感器 (在座监控)​                |                    |                                                                                                         |                                                                                                                            |
| Microphone (Noise Monitoring) | 🔄 Pending 待实现​    | Hardware defined. Needs baseline calibration and sustained noise detection. 硬件已定义。需基线校准和持续噪音检测逻辑。       | Implement code to calculate average volume and detect sustained spikes (>30 seconds). 实现计算平均音量并检测持续尖峰（>30秒）的代码。            |
| 麦克风 (噪音监控)​                   |                    |                                                                                                         |                                                                                                                            |
| Physical Button               | 🔄 Pending 待实现​    | Defined in requirements. Not yet integrated into code. 需求中已定义。尚未集成到代码中。                                 | Write debounce and press detection logic in the main loop. 在主循环中编写去抖和按下检测逻辑。                                               |
| 物理按钮​                         |                    |                                                                                                         |                                                                                                                            |
| Production Hardware (CC2540)  | 📅 Future 未来计划​    | Target for low-power, battery-operated final product. 低功耗、电池供电的最终产品目标。                                  | Finalize ESP32 prototype first, then design CC2540 circuit and port firmware to pure C. 先完成ESP32原型，再设计CC2540电路并将固件移植为纯C语言。 |
| 量产硬件​                         |                    |                                                                                                         |                                                                                                                            |

***

## 🛠️ For Developers 开发者说明

**Current Codebase 当前代码库**:

- **Platform 平台**: Arduino Framework for ESP32-S3.
- **Libraries 库**: Adafruit\_NeoPixel, ArduinoJson, WebServer (built-in).
- **Project State 项目状态**: Core state and light logic are established. Sensor integration and physical button are the immediate next steps.

**Architecture 架构**:

The firmware is being developed in a modular way, separating:

- `State Machine`(Business Logic)
- `Light Driver`(WS2812B Control)
- `Sensor Manager`(PIR & Microphone)
- `Web Interface`(Status Display)

固件采用模块化开发，分离为：

- `状态机`(业务逻辑)
- `灯光驱动`(WS2812B控制)
- `传感器管理器`(PIR与麦克风)
- `网络接口`(状态显示)

**The physical button is the single source of truth for initiating a focus session.**​ 物理按钮是发起专注会话的唯一信源。
