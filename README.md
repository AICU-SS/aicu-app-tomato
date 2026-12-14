# FocusGuard: The Tomato Light | 番茄专注灯

> **想接入 AICU-SS？**
> 1. 读协议：`aicu-ss/specs/aicu_bus_protocol.h`（C 头文件）或 `aicu-ss/doc/bus-protocol.md`（三张表）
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

## 🪜 硬件能力分级（决定固件能力边界）

固件按**快慢系统隔离方式**分三级，当前起步 Level 1：

| 等级 | 硬件 | 快慢隔离方式 | 快系统精度 | 当前固件 |
|---|---|---|---|---|
| **Level 1** | **ESP32-C6 单核** ⬅️ 当前起步 | 时间片 + 优先级（单核抢占） | 周期 1ms，WiFi 重传时可能漂到 5-10ms | `Firmware/now/v2.0.0/c6/` 🔶 重构中 |
| **Level 2** | ESP32-S3 双核 | 钉核隔离（Core 1 独占） | 稳定 1-2µs | ⚪ 待 C6 稳定后平移 |
| **Level 3** | 全志（Linux） | 进程隔离 + /dev/timer | < 100µs | ⚪ 未开始 |

> 完整分级模型 + 迁移路径 + 反模式警告 → 主仓 `knowledge/I-项目专题/TM-番茄灯/TM-04-硬件能力三级模型.md`

---

## 📂 固件目录模板（可复制给未来所有固件仓）

> **这是硬约束**——所有 AICU-SS 固件仓必须按此结构组织，确保跨平台零改动。
> 违反 = 未来 Level 3 全志 Linux 固件要重写 shared/ 层。

```
Firmware/
└── now/
    └── vX.Y.Z/
        ├── shared/                 ✅ 跨平台共用（禁止 include 平台专属 API！）
        │   ├── IEventStorage.h     ← 抽象接口（事件持久化）
        │   ├── EventSeal.h/.cpp    ← 核心逻辑（RAM fast path + sealEvent + reconcile）
        │   ├── ConfigManager.h/.cpp ← SET_MODE / SET_THRESHOLD / ARM
        │   ├── RCIntegrator.h/.cpp  ← 阈值检测（带时间常数 low-pass filter）
        │   ├── DeviceClock.h/.cpp   ← device_ts 独立时钟
        │   └── HttpEventsApi.h/.cpp ← GET /api/aicu/events + POST /cmd
        │
        └── c6/                     ✅ ESP32 C6 专属（Level 1）
            ├── main.ino            ← FreeRTOS fastTask + slowTask + WiFi
            ├── config.h            ← GPIO 引脚 + 阈值常量
            ├── platformio.ini      ← C6 编译目标
            ├── NVSStorage.cpp/.h    ← IEventStorage 的 NVS 实现（平台专属！）
            ├── ButtonManager.cpp/.h ← 硬件驱动
            └── BuzzerManager.cpp/.h ← 硬件驱动
            ↓ 未来加 s3/ 目录，复制 shared/，钉核 Core 1 + Core 0
            ↓ 未来加 linux/ 目录，复制 shared/，写 FileStorage（ext4 文件）+ process 隔离
```

### shared/ vs c6/s3/linux 的边界

| 规则 | shared/ | c6/ s3/ linux/ |
|---|---|---|
| **能 include 什么** | 只能 include 标准库 + `specs/aicu_bus_protocol.h` | 可以 include 平台专属（`<Preferences.h>` `<WebServer.h>` `<Arduino.h>`）|
| **能被谁用** | 全志 Linux 固件直接搬过去 | 只能在对应平台编译 |
| **改它的代价** | 全平台重编译 | 只影响该平台 |
| **自检** | `grep -r "Preferences\|Arduino\|WebServer" shared/` → 零匹配 | — |

### 反模式警告

| ❌ 不要 | ✅ 要 |
|---|---|
| 在 `shared/EventSeal.h` 里 `#include <Preferences.h>` | `EventSeal(IEventStorage* storage)` 依赖抽象接口 |
| 在 `shared/DeviceClock.cpp` 里 `return millis();` | 平台实现 `.cpp` 里调 Arduino，`.h` 里跨平台接口 |
| 把 NVS key 常量写死在 shared 层 | NVS key / 分区表在 c6/config.h 里 |

> **约束来源**：`CONSTRAINTS.md §三 · 固件仓的跨平台抽象纪律`

---

> **本仓三层截断定位**（v2.0.0 重构中，以下为目标定位）：
> | 层级 | 本仓位置 | 说明 |
> |---|---|---|
> | 🔵 第一级·物理层 | `Firmware/now/v2.0.0/c6/` 硬件驱动 | ESP32-C6 GPIO / ADC / 传感器驱动 |
> | 🟠 第二级·判决层 | `Firmware/now/v2.0.0/shared/` 阈值比较 + RC 积分 | 传感器越界 → `DISTURBANCE` 事件 + NVS 封印 |
> | 🟣 第三级·业务层 | **不在固件里！** → HTML `aicu-app-tomato/html/core/business-*.js` | 番茄钟 / 会议勿扰 / 专注守护全在 HTML 侧 |
>
> **规约链**：主仓 `specs/aicu_bus_protocol.h`（通用协议）→ 本仓 `Firmware/now/v2.0.0/` → HTML 业务适配层
> **历史归档**：
> - `_archive/fw-v1.0.1-tomato-clock-2026-12-14/` — 旧番茄钟固件（v1.0.1，业务逻辑写死在固件里，已归档）
> - `Firmware/archive/` — v0.0.0-mvp / v0.0.1 / v0.1.1 历史版本
> - `_archive/tomato-fw-kicad-learning-2026-12-14/` — KiCad 学习临时文件

---

> **本仓锚点速查**：
> - 硬件能力三级模型（C6/S3/全志）→ `knowledge/I-项目专题/TM-番茄灯/TM-04-硬件能力三级模型.md`
> - ESP32-S3 双核钉核 = Level 2 快慢系统解耦 → `knowledge/D-控制理论与系统/D14-快慢系统解耦与钉核纪律.md`
> - 传感器采样 = 🔵 物理层截断 → `knowledge/B-电子工程/B01-施密特滞回.md`（按键消抖 = 数字滞回）
> - 协议级 mock（无硬件可开发）→ `aicu-app-tomato/html/core/mock-bus.js`

---

## 🧠 知识盲点线索速查

> 遇到概念盲区？按代码所在三层，去**主仓 `aicu-ss/knowledge/`** 找对应教案。
> knowledge 总入口：`aicu-ss/knowledge/README.md`（交叉矩阵 + 四条阅读路径）
> 硬件能力分级专题：`knowledge/I-项目专题/TM-番茄灯/TM-04-硬件能力三级模型.md`

**物理层盲点（v2.0.0 C6 驱动）：**

| 将来文件 | 卡在哪 | knowledge/ |
|---|---|---|
| `c6/SensorManager.cpp` | DHT11/PIR/HC-SR04 采样怎么控误差？为什么要平均？ | `A11-ADC量化` + `B05-盲杖触觉带宽` |
| `c6/ButtonManager.cpp` | 按键消抖为什么能工作？硬件还是软件实现好？ | `B01-施密特滞回`（按键消抖本质就是数字滞回）|
| `c6/` ESP32-C6 单核 vs S3 双核 | C6 单核 WiFi 抢时间片 → 快系统怎么降级检测？ | `TM-04-硬件能力三级模型.md` §2.2 |

**判决层盲点（v2.0.0 阈值比较 + RC 积分）：**

| 将来文件 | 卡在哪 | knowledge/ |
|---|---|---|
| `shared/ThresholdManager.cpp` | PIR 触发阈值怎么定？专注期间为什么禁用？ | `C03-阈值动态与适应` + `D02-滞回系统稳定性` |
| `shared/EventSeal.cpp` | DISTURBANCE 事件怎么封印？hash 链式锚点怎么写？ | `TM-04-硬件能力三级模型.md` §2.1 表格 |

**业务层 → HTML 侧！（不在固件里了）**

| 将来文件（在 html/ 仓） | 卡在哪 | knowledge/ |
|---|---|---|
| `html/core/business-tomato.js` | 番茄钟 25 分钟 → 固件发什么指令？ | `bus-protocol.md` 下行指令表 |
| `html/core/reconcile.js` | 断网封印事件 → 怎么拉回时间线？ | `bus-protocol.md` 对账接口 |
| `html/core/mock-bus.js` | 无硬件时 mock 怎么模拟固件？ | `bus-protocol.md` 路径 B + `--offline / --inject / --clock` |

---

## 版本演进记录

| 版本 | 硬件 | 定位 | 归档 |
|---|---|---|---|
| v0.0.0-mvp | CC2540 | BLE MVP | `Firmware/archive/` |
| v0.0.1 | ESP32-S3 | 番茄钟雏形 | `Firmware/archive/` |
| v0.1.1 | ESP32-S3 + C6 | 双平台 | `Firmware/now/v0.1.1/` |
| **v1.0.1** | **ESP32-S3 + C6 双平台** | **番茄钟正式版（业务逻辑写死在固件里）** | **`_archive/fw-v1.0.1-tomato-clock-2026-12-14/`** |
| **v2.0.0 🔶** | **ESP32-C6 单核（Level 1 起步）** | **通用物理事件服务器（固件不实现业务，HTML 侧适配）** | `Firmware/now/v2.0.0/c6/` + `shared/` |
| v2.1.0 ⚪ | ESP32-S3 双核（Level 2） | 钉核物理隔离 | 待 C6 v2.0.0 稳定后 |

---

## 项目简介 | Project Overview

**English:**\
