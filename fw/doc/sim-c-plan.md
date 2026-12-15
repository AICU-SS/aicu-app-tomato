# C 固件模拟器方案（fw/sim/）

> **版本**：v1.0 · **最后更新**：2026-12-14  
> **目标**：让 C/固件开发者**不用硬件**就能验证 tomato-fw v2.0.0 shared/ 层核心逻辑  
> **定位**：纯逻辑模拟器（不模拟 GPIO 时序 / FreeRTOS 调度 / WiFi 重传阻塞）  
> **与 cane-fw 对齐**：cane-fw 已有 `fw/sim/port_mem.h` + `fw/sim/dock_sim.h`，tomato-fw 同目录层级

---

## §1 为什么需要 C 模拟器？

| 角色 | 现在的工具 | C 模拟器能补什么 |
|---|---|---|
| HTML/JS 开发者 | mock-bus.js（协议级模拟器）| 已经够用，**不用换** |
| C/固件开发者 | 只有真机 | **shared/ 层核心逻辑 80% 可以在 PC 上验证**，不需要等硬件烧录 |
| 其他 AI 写固件代码 | 依赖 ESP32 工具链 + 板子 | **零硬件零工具链依赖**，任何有 g++ 的机器上能编译能跑 |

---

## §2 目录结构（跟 cane-fw 对齐）

```
aicu-app-tomato/fw/                         ← 跟 cane-fw 对齐：模拟器都在 fw/sim/ 层
├── Firmware/now/v2.0.0/
│   ├── shared/                             ← 公版层（零平台专属 include，C/ESP32/Linux 三方共用）
│   │   ├── ISensor.h                     
│   │   ├── IEventStorage.h
│   │   ├── IConfigStorage.h
│   │   ├── ITimeProvider.h
│   │   ├── ConfigManager.cpp
│   │   ├── DeviceClock.cpp
│   │   ├── EventSeal.cpp
│   │   ├── RCIntegrator.cpp
│   │   └── HttpEventsApi.cpp
│   ├── c6/                                 ← ESP32 C6 专属（Arduino.h / Preferences.h）
│   │   ├── NVSStorage.cpp
│   │   ├── NVSConfigStorage.cpp
│   │   ├── ArduinoTimeProvider.h
│   │   ├── PirSensor.cpp / ButtonSensor.cpp / WS2812LED.cpp / Buzzer.cpp
│   │   ├── main.ino
│   │   └── platformio.ini
│   └── Makefile                            ← c6/ 编译（pio run）
│
├── sim/                                    ← 新增！C 模拟器平台实现（g++ + pthread）
│   ├── Makefile                            ← g++ 编译脚本（零 ESP32 工具链依赖）
│   ├── MockStorage.*                        —— 内存版 IEventStorage（替代 c6/NVSStorage）
│   ├── MockConfigStorage.*                  —— 内存版 IConfigStorage（替代 c6/NVSConfigStorage）
│   ├── MockTimeProvider.*                  —— 可调速 ITimeProvider（替代 c6/ArduinoTimeProvider）
│   ├── MockSensor.*                        —— ISensor 实现（随机/固定读数 + --inject N）
│   ├── MockHttpServer.*                    —— 极简 HTTP 服务器（或纯函数入口）
│   └── main_sim.cpp                        —— pthread 双任务入口（快/慢，替代 c6/main.ino）
│
├── doc/
│   ├── pinout.md
│   └── 00-自检清单.md
├── README.md
└── ...
```

### 跟 cane-fw 的对比

| 维度 | cane-fw 模拟器 | tomato-fw 模拟器 |
|---|---|---|
| 目录位置 | `fw/sim/` | **`fw/sim/`（对齐）**|
| 模拟对象 | USB-C 线缆 + 手机帧级协议 | ESP32 C6 通用物理事件服务器 |
| 入口模式 | 帧级喂入 `cv_sim_phone_*` → `cv_dock_parser_feed` | pthread 快/慢双任务（`main_sim.cpp`）|
| 编译命令 | `make`（头文件 + Makefile）| `make sim`（g++ -lpthread）|
| 跨 app 复用 | **cane 专属**（帧级协议是 cane 独有的）| **tomato 专属**（传感器数组 PIR/Button 是 tomato 独有的）|
| 为什么不提到 app 层？ | cane 和 tomato 架构不同，模拟入口模式不同，无法共用 | 同 cane |

**结论：不能提到 app 层。每个 fw/sim/ 独立。但目录层级对齐（都在 fw/sim/）。**

---

## §3 调试开关（跟 mock-bus.js 对齐）

```bash
# 编译（任何有 g++ 的机器，零 ESP32 工具链依赖）
cd Firmware/now/v2.0.0 && make sim
# 输出：sim/aicu-sim

# 默认实时速度
./sim/aicu-sim

# --clock 60x 加速（25min 番茄钟 → 25s）
#   MockTimeProvider 把实际 1ms 压缩到 ~16µs，pthread sleep 相应缩短
./sim/aicu-sim --clock 60

# --inject N 立即注入 N 个 DISTURBANCE（断网场景：快系统在 RAM 封印，重连后 reconcile 拉回）
./sim/aicu-sim --inject 3

# --offline 模拟断网（事件只存 RAM，不输出到 HTTP）
./sim/aicu-sim --offline

# --test 跑内置单元测试（退出码 0=全绿）
./sim/aicu-sim --test
```

### 60 秒验证路径（跟 mock-bus.js 对齐）

```bash
# 1. 编译（任何机器，零硬件依赖）
cd Firmware/now/v2.0.0
make sim                       # 约 30 秒

# 2. 启动 60x 加速模式 + 立即注入 3 个干扰
./sim/aicu-sim --clock 60 --inject 3

# 3. 预期输出
#    [FastTask] tickMs=1245 degrade=NO arm=YES
#    [EventSeal] sealDisturbance(src=PIR, intensity=0.73, ts=1245)
#    [EventSeal] sealDisturbance(src=BUTTON, intensity=0.50, ts=1246)
#    [EventSeal] sealDisturbance(src=PIR, intensity=0.91, ts=1247)
#    [SlowTask] reconcile(since=0) → events=3, sealed_count=3
#
#    → 快系统 RC 积分 + 阈值检测正常
#    → EventSeal hash 链式封印正常
#    → reconcile 拉回 3 条，断网对账逻辑正常
```

---

## §4 能验证什么 vs 不能

| shared/ 层模块 | 能验证 | 需要真机 |
|---|---|---|
| EventSeal RAM→NVS 批量 flush 逻辑 | ✅ MockStorage 写内存就能测 | NVS 分区表容量 / NOR Flash 写入速度 |
| EventSeal hash 链式锚点正确性 | ✅ EventSeal 跨平台，g++ 直接跑 | 无（纯数学运算）|
| RCIntegrator 阈值检测 + 冷却 | ✅ MockSensor 产出随机/固定读数 | GPIO 实际电平 / PIR 真实触发曲线 |
| ConfigManager SET_MODE/SET_THRESHOLD | ✅ MockConfigStorage 内存持久化 | 无（纯逻辑）|
| DeviceClock 降级检测 | ✅ MockTimeProvider 可以制造抖动 | FreeRTOS 实际调度抖动 |
| HttpEventsApi 纯 handler | ✅ 用 printf 或 MockHttpServer | WiFi 实际网络阻塞 |
| 快/慢双任务调度延迟 | ✅ pthread 模拟 | FreeRTOS vs Linux pthread 差异 |

**C 模拟器能覆盖 ~80% 的 shared/ 层核心逻辑**。剩下 20%（NVS 分区表 / FreeRTOS 调度 / GPIO 时序 / WiFi 重传阻塞）必须真机烧录验证。

---

## §5 关键设计决策

### D1：shared/ 层必须能在 Linux/macOS 上用 g++ 直接编译

**已经做到了**——2026-12-14 自检命令 17→0 全绿。shared/ 层零 `Arduino.h` / `Preferences.h` / `WebServer.h` / `c6/config.h`。

**验证方法**（真机前可以跑）：
```bash
# Linux/macOS/Windows MinGW 上
g++ -fsyntax-only -I aicu-ss/specs \
    Firmware/now/v2.0.0/shared/ConfigManager.cpp \
    Firmware/now/v2.0.0/shared/DeviceClock.cpp \
    Firmware/now/v2.0.0/shared/EventSeal.cpp \
    Firmware/now/v2.0.0/shared/RCIntegrator.cpp \
    Firmware/now/v2.0.0/shared/HttpEventsApi.cpp
# 应该零警告零错误
```

### D2：模拟器是**平台实现**，不是 shared/ 层的一部分

```
shared/  → 公版层（Arduino 和 Linux 三方共用，零平台依赖）
c6/      → ESP32 平台实现（Arduino.h / Preferences.h）
sim/     → PC 平台实现（pthread / stdio / g++）← 新增
linux/   → 全志 Linux 平台实现（clock_gettime / ext4 fwrite）← 预留
```

这跟 `shared/ vs c6/s3/linux/` 边界纪律完全一致——**模拟器也是一个平台实现**，只不过运行在 x86 PC 上。

### D3：参数解析在 main_sim.cpp，不在 shared/ 层

`--clock 60x` / `--inject 3` / `--offline` 是**模拟器专属**的调试开关，不能污染 shared/ 层。放在 `main_sim.cpp` 里用 `getopt_long` 或 `argc/argv` 解析，然后调 MockTimeProvider.setScale(60) / MockStorage.setOffline(true) / MockSensor.inject(3)。

### D4：不模拟 GPIO 时序

GPIO read() 在 MockSensor 里直接返回随机数或固定值，**不模拟 PIR 的上升沿/下降沿曲线、消抖延迟、电平稳定时间**。这些是硬件级问题，真机烧录后验证。

---

## §6 mock/ 实现文件清单（预估）

| 文件 | 行数 | 做什么 |
|---|---|---|
| `MockStorage.h/.cpp` | ~80 | 内存版环形缓冲 + writeBatch/read/saveMeta（IEventStorage 实现）|
| `MockConfigStorage.h/.cpp` | ~60 | 内存版键值对（IConfigStorage 实现）|
| `MockTimeProvider.h/.cpp` | ~40 | 可调速 nowMicros() + degradationThresholdMs()（ITimeProvider 实现）|
| `MockSensor.h/.cpp` | ~50 | ISensor 实现：固定值 / 随机值 / --inject 立即触发 |
| `MockHttpServer.h/.cpp` | ~30 | 极简 HTTP（或纯 stdout 输出）|
| `main_sim.cpp` | ~120 | pthread 快/慢双任务 + 参数解析 + 主循环 |
| `Makefile` | ~30 | g++ -lpthread -lmbedtls（或用系统自带 SHA256）|
| **总计** | **~410 行** | |

### 依赖

| 依赖 | 说明 |
|---|---|
| g++ / clang++ | 任何 Linux/macOS/Windows（MinGW）上的 C++11 编译器 |
| -lpthread | pthread 双任务 |
| mbedtls 或系统 SHA256 | EventSeal hash 计算（ESP32 自带 mbedtls，模拟器可以用系统的）|

**Windows 上可选：**
- MinGW-w64（`pacman -S mingw-w64-x86_64-gcc mingw-w64-x86_64-pthreads`）
- 或者 WSL2（最干净）

---

## §7 实施计划

| 阶段 | 产出 | 依赖 |
|---|---|---|
| **P0 文档（本轮）** | 本文件 + README 入口 + 自检清单更新 | 无 |
| **P1 Mock 实现** | MockStorage/MockConfigStorage/MockTimeProvider/MockSensor | shared/ 层已稳定 |
| **P2 入口 + Makefile** | main_sim.cpp + Makefile | P1 |
| **P3 真机烧录** | ESP32-C6 DevKitC + USB 数据线 | 用户硬件到货 |
| **P4 cane-fw 平移** | 把 5 个抽象接口 + sim/ 目录平移到 cane-fw | cane-fw 先做抽象接口（tomato-fw 刚稳定）|

---

## §8 跟其他工作者的关系

```
其他 C 开发者可以不买硬件：
1. clone 仓（不需要 ESP32 工具链）
2. cd Firmware/now/v2.0.0 && make sim
3. ./sim/aicu-sim --clock 60
4. 看到 EventSeal 封印 / RCIntegrator 阈值检测 / reconcile 对账正常
5. 基于 shared/ 层写新的业务适配 / 新的传感器实现
6. 提交代码（不用烧录，只要自检 3 条 grep 全绿）
```

HTML/JS 开发者用 **mock-bus.js**（协议级模拟器，跟业务层无缝对接）。
C/固件开发者用 **fw/sim/**（shared/ 层核心逻辑验证）。
两者**协议一致**（shared/ 层就是同一份代码）。

---

**文档版本**：v1.0  
**下次更新**：P1 Mock 实现完成后  
**关联文档**：F24 抽象接口纪律、TM-05 EventSeal、CONSTRAINTS.md §三
