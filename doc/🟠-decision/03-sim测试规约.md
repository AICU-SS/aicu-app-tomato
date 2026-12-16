🟠 CONTROL · 判决层：改此文件 = 必须同步改 sim

| 章节 | 对应文件 | 改动需同步 |
|---|---|---|
| sim 架构 | Firmware/now/v2.0.0/sim/*.cpp | ✅ |
| sha256 集成 | sim/sha256.c + stub_sha256.h | ✅ |
| 测试用例 | sim/tests/test_api.cpp | ✅ |

---

# 03 · sim 测试规约

> **版本**：v1.0 · **最后更新**：2026-12-15  
> **定位**：三份合并文档（sim-c-plan + sim-test-report + sim-test-task），按"计划 → 报告 → 任务"三节组织  
> **来源**：原 `fw/doc/sim-c-plan.md` + `fw/doc/sim-test-report.md` + `fw/doc/sim-test-task.md`

---

## 第一节 · sim 架构计划

> 来源：`fw/doc/sim-c-plan.md`

### §1 为什么需要 C 模拟器？

| 角色 | 现在的工具 | C 模拟器能补什么 |
|---|---|---|
| HTML/JS 开发者 | mock-bus.js（协议级模拟器）| 已经够用，**不用换** |
| C/固件开发者 | 只有真机 | **shared/ 层核心逻辑 80% 可以在 PC 上验证**，不需要等硬件烧录 |
| 其他 AI 写固件代码 | 依赖 ESP32 工具链 + 板子 | **零硬件零工具链依赖**，任何有 g++ 的机器上能编译能跑 |

### §2 目录结构（跟 cane-fw 对齐）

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
└── README.md
```

### §3 调试开关（跟 mock-bus.js 对齐）

```bash
# 编译（任何有 g++ 的机器，零 ESP32 工具链依赖）
cd Firmware/now/v2.0.0 && make sim
# 输出：sim/aicu-sim

# 默认实时速度
./sim/aicu-sim

# --clock 60x 加速（25min 番茄钟 → 25s）
./sim/aicu-sim --clock 60

# --inject N 立即注入 N 个 DISTURBANCE（断网场景：快系统在 RAM 封印，重连后 reconcile 拉回）
./sim/aicu-sim --inject 3

# --offline 模拟断网（事件只存 RAM，不输出到 HTTP）
./sim/aicu-sim --offline

# --test 跑内置单元测试（退出码 0=全绿）
./sim/aicu-sim --test
```

### §4 能验证什么 vs 不能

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

### §5 关键设计决策

**D1：shared/ 层必须能在 Linux/macOS 上用 g++ 直接编译**
已经做到了——2026-12-14 自检命令 17→0 全绿。shared/ 层零 `Arduino.h` / `Preferences.h` / `WebServer.h` / `c6/config.h`。

**D2：模拟器是平台实现，不是 shared/ 层的一部分**
```
shared/  → 公版层（Arduino 和 Linux 三方共用，零平台依赖）
c6/      → ESP32 平台实现（Arduino.h / Preferences.h）
sim/     → PC 平台实现（pthread / stdio / g++）← 新增
linux/   → 全志 Linux 平台实现（clock_gettime / ext4 fwrite）← 预留
```

**D3：参数解析在 main_sim.cpp，不在 shared/ 层**
`--clock 60x` / `--inject 3` / `--offline` 是模拟器专属的调试开关，不能污染 shared/ 层。

**D4：不模拟 GPIO 时序**
GPIO read() 在 MockSensor 里直接返回随机数或固定值，不模拟 PIR 的上升沿/下降沿曲线、消抖延迟、电平稳定时间。

### §6 mock/ 实现文件清单（预估）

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

---

## 第二节 · sim 测试报告

> 来源：`fw/doc/sim-test-report.md`

> 测试日期：2026-12-14 ｜ 对象：tomato-fw v2.0.0 sim/ + shared/ ｜ 执行人：小玄子（AI 审评）

### 环境
- OS: Windows 11（MSYS2 MINGW64_NT-10.0-26200）
- g++ 版本: MinGW-W64 x86_64-ucrt-posix-seh, built by Brecht Sanders, r2 — **16.2.0**
- 编译方式: 手动 g++（brief §5.1）+ Makefile `syntax-check` 交叉验证；`make` 不在 PATH，用 `mingw32-make`
- 编译产物: `aicu-sim.exe` 136,703 B（-Wall -Wextra 零警告）

### 6 个测试场景

| 测试 | 命令 | 结果 | 备注 |
|---|---|---|---|
| T1 基础启动 | `--duration 10` | ✅ PASS | fast_ticks=10077（≈10×1000）、slow_ticks=641、sealed=10、墙钟 10s 正常退出、latest_device_ts=9088 |
| T2 60x 加速 | `--clock 60 --inject 3 --duration 15` | ✅ PASS | 墙钟 17s（≈15±5s）；3 条 sealDisturbance 可见；sealed 从 82 涨到 156+（T1 仅 10）；t=221 模拟秒时 fast_ticks=221043 |
| T3 断网 | `--offline --clock 60 --inject 5 --duration 10` | ✅ PASS | reconcile(0) → **64 条**（≥3）；断网期间 sealed 累积到 467，恢复网络后从 RAM 环形缓冲拉回 |
| T4 降级检测 | `--jitter 10 --duration 20` | ✅ PASS | degrade=YES 出现 3 次（t=5/10/15s Status 行）|
| T5 自检 | grep 3 条 | ✅ PASS | 真实 include 行零匹配（注意：brief 的 BRE `\|` 会假阴性，改用 `grep -E` 并排除注释）；分级编号 kSourceTable[] 6 项登记齐全 |
| T6 语法检查 | g++ -fsyntax-only | ✅ PASS | exit=0（brief 命令漏 `-I .` 因 stub 在 sim/，补上后通过；Makefile `syntax-check` 目标本身正确）|

### 发现的问题

**A. 致命：device_ts 恒为 0，任何 `--duration` 都死循环（T1 初跑 30s 超时）**
`main_sim.cpp` fast task 用 `gClock.nowMs()`（只读快照），从不调 `gClock.tickMs()`（推进时钟）。
真机 `c6/main.ino:91` 用的是 `tickMs()` + `isDegraded()`——证明 shared/ 契约正确，是 sim 层误用。
叠加 Windows `Sleep(1)` 实测 15.8ms（63 tick/s），即使换成 tickMs 按次数推进也远慢于墙钟。
修复：fastLoopBody 按 ITimeProvider 的模拟时间（`nowMicros()/1000`，已含 `--clock` 倍率）补 tick，
每次 `tickMs()` 推进 1ms device_ts，RC 积分与降级检测仍走 shared 公版逻辑。duration 改用墙钟判定。

**B. 注入时机错误：注入在线程启动前，不产生封印**
旧代码注入发生在启动线程之前，无任何 tick 读传感器，注入只是空转 sleep。
修复：注入移到线程启动后；每次注入确保至少封印 1 条（绕过公版 5s 冷却，兑现"注入 N 个事件"语义）。

**C. Status 行缺 degrade 字段，T4 无法判定**
修复：补 `degrade=%s`，由 `DeviceClock::isDegraded()` 驱动；jitter 改由真实调度延迟注入。

**D. slow task 漏实现 HEARTBEAT，T1 sealed 恒为 1（达不到 ≥5）**
真机 main.ino:149-152 每秒 `sealHeartbeat()`；sim 完全没实现。brief T1 期望 10s ≥5 主要靠心跳。
修复：slow task 补心跳（与真机对齐），T1 sealed=10。

**E. Makefile specs 路径少一层 `..`**
从 sim/ 出发少一层，已修正。

**F. brief 命令缺陷（文档问题，非代码 bug）**
- T5 的 `grep -rn "A|B"` 是 BRE，`|` 按字面量匹配 → 永远零匹配（假阴性）；需 `grep -E`。
- T6 命令缺 `-I .`，stub_sha256.h 在 sim/ 目录；Makefile 的 `INCLUDES` 已含 `-I .`，故 `make syntax-check` 正确。

### 方法论缺陷
Windows `Sleep(1)` 实测 **15.8ms**，远超 2ms 降级阈值 → **无 jitter 的 T1 也显示 degrade=YES**。
因此 T4 的"加 jitter 才降级"在 Windows 上无区分度。判定"至少 1 次 degrade=YES"仍成立，
但"jitter 因果关系"需在 ESP32 真机或 WSL（timer 精度达标）复测才能验证。

### 第二轮补测（2026-12-14 追加）

初版报告结论"覆盖 85%"偏乐观——README 与 sim-c-plan §4 声称的能力没有运行时验证。
本轮补齐 `sim/tests/test_api.cpp`（45 断言），`make test-api` = **45/45 PASS**：

| 补测项 | 内容 | 结果 |
|---|---|---|
| A. SHA-256 KAT v1 | 全 12 向量（含 55/56/63/64/65/119/120 分块边界） | 12/12 ✅ |
| B. HttpEventsApi | GET/POST/PING/404 四 handler 实调 + since 过滤 + 5 指令 + 2 错误路径 | ✅ |
| C. ConfigManager | SET_MODE/SET_THRESHOLD/ARM/DISARM + 持久化重载 | ✅ |
| D. DISTURBANCE 自然触发 | MANUAL 持续 HIGH → RC 积分越阈 → 封印 → 冷却 → DISARM | ✅ |

### 补测暴露的真 bug

1. **`stub_sha256.h` 是非安全 XOR stub**——链式哈希形同虚设，且违反 CONSTRAINTS §五跨仓 KAT。
   替换为标准 FIPS 180-4 真 SHA-256（mbedtls 兼容签名，shared/ 零改动），KAT v1 全绿。
2. **`RCIntegrator::lastFireTs` 初值 0**——开机前 5 秒持续 HIGH 也不触发（冷却误判）。
   **这是真机也存在的 shared/ 层 bug**（main.ino 同样 device_ts 从 0 起步）。
   修为 `0u - RC_FIRE_COOLDOWN_MS` 哨兵。修复后 T1 sealed 从 10 → 12（自然 DISTURBANCE 开始触发）。
3. `MockConfigStorage::begin()` 擦数据——ConfigManager 重载永远读默认值。改为 no-op（真机 NVS begin 是打开非擦除）。

### 最终改动文件
sim/ 层：`main_sim.cpp` / `MockTimeProvider.cpp` / `MockConfigStorage.cpp` / `stub_sha256.h` /
`Makefile` / `fw/Firmware/now/v2.0.0/sim/tests/test_api.cpp` / `fw/Firmware/now/v2.0.0/sim/tests/sha256-v1.txt`（判据副本）；
shared/ 层仅 1 处：`RCIntegrator.cpp`（真机受益）。

### 结论（修正版）
6 场景 + 45 断言全绿。运行时覆盖 **~85%**。
**仍未覆盖**：STATE_CHANGE / SENSOR_READING 两种协议事件（枚举存在但无触发路径）、
真机 NVS 分区容量/写入速度、ESP32 定时器精度、WiFi 重传阻塞、GPIO 边沿/消抖、降级因果（Windows 平台失真）。

下一步建议：① WSL/真机复测 T4 降级因果；② 补 STATE_CHANGE/SENSOR_READING 触发路径；③ 上板烧录后跑 S0 基准对拍。

---

## 第三节 · sim 测试任务

> 来源：`fw/doc/sim-test-task.md`

### 0. 你在干什么
你要验证：**tomato-fw v2.0.0 的 shared/ 公版层**（EventSeal / RCIntegrator / ConfigManager / DeviceClock / HttpEventsApi）是否能在 **x86 PC 上用 g++ 直接编译运行**，且核心逻辑正确。

### 1. 前置条件（3 选 1）
```powershell
# Windows（本仓已验证过）
winget install BrechtSanders.WinLibs.POSIX.UCRT_Microsoft.Winget
g++ --version   # 应该能输出版本号

# 或用 WSL2
wsl apt install build-essential

# 或 Linux / macOS 原生
# macOS: brew install gcc
```
**不需要 ESP32 工具链，不需要 platformio，不需要任何硬件。**

### 2. 编译（1 条命令）
```powershell
cd Firmware/now/v2.0.0/sim
mingw32-make sim          # Windows；Linux/macOS 用 make
# 如果没有 make，直接跑 g++：见第二节 `fw/README.md` 的手动 g++ 命令
```

### 3. 测试场景（6 个，依次跑）

| 测试 | 命令 | 通过标准 |
|---|---|---|
| T1 基础启动 | `--duration 10` | total_sealed >= 5 且 fast_ticks ≈ duration × 1000 |
| T2 60x 加速 + 注入 | `--clock 60 --inject 3 --duration 15` | 墙钟运行 ≈ 15 秒，sealed 明显比 T1 多 |
| T3 断网模拟 | `--offline --clock 60 --inject 5 --duration 10` | reconcile 输出 >= 3 条事件 |
| T4 降级检测 | `--jitter 10 --duration 20` | 至少出现 1 次 degrade=YES |
| T5 自检命令 | grep 3 条 | 两条 grep 都零匹配 |
| T6 语法检查 | g++ -fsyntax-only | exit code = 0 |

### 4. 常见坑
- **编译报找不到 aicu_bus_protocol.h**：`-I` 没指向 specs 目录。加 `-I ../../../../../../aicu-ss/specs`
- **编译报找不到 mbedtls/sha256.h**：Windows MinGW 没有 mbedtls。加 `-DUSE_STUB_SHA256`（Makefile 已含）
- **运行时 total_sealed 为 0**：等几秒再看，或加 `--inject 5` 强制触发
- **shared/ include config.h**：违反跨平台纪律——改 shared/ 里的常量直接 `static constexpr`

### 5. 区分 shared/ vs sim/ 的边界
```
shared/ 层 bug → 改 shared/（跨平台，改了 ESP32 真机也受益）
sim/ 层 bug    → 改 sim/（模拟器专属）
```
**纪律**：shared/ 层**禁 include 平台专属头**（Arduino.h / Preferences.h / WebServer / c6/config）。改 shared/ 后必须跑 T5 自检命令。

---

**文档版本**：v1.0  
**下次更新**：sim 架构变更或测试用例增删时  
**关联文档**：F24 抽象接口纪律、TM-04 硬件能力三级模型
