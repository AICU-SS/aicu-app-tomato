# 🔬 任务：跑通 tomato-fw C 模拟器并验证 shared/ 层逻辑

> **给新对话 AI 的自包含 brief**：复制整个文件内容到新对话，就能开始干活。  
> **前置知识**：不需要任何。这个仓是 AICU-SS 组织下的 tomato-fw 固件仓。  
> **完成标准**：6 个测试场景全部 PASS，输出一段报告。

---

## 0. 你在干什么

你要验证：**tomato-fw v2.0.0 的 shared/ 公版层**（EventSeal / RCIntegrator / ConfigManager / DeviceClock / HttpEventsApi）是否能在 **x86 PC 上用 g++ 直接编译运行**，且核心逻辑正确。

shared/ 层是 tomato-fw 和将来 cane-fw / Linux 真机 **三端共用**的代码。ESP32 真机烧录还没到货，但模拟器可以在 PC 上跑通 80% 的逻辑。

---

## 1. 前置条件（3 选 1）

```
# Windows（本仓已验证过）
# 用 WinGet 装 MinGW：
winget install BrechtSanders.WinLibs.POSIX.UCRT_Microsoft.Winget
# 装完确保 g++ 在 PATH：
g++ --version   # 应该能输出版本号

# 或用 WSL2
wsl apt install build-essential

# 或 Linux / macOS 原生
# macOS: brew install gcc
```

**不需要 ESP32 工具链，不需要 platformio，不需要任何硬件。**

---

## 2. 仓位置

```
工作目录：e:\code\AICU-SS\aicu-app-tomato\fw
模拟器位置：Firmware/now/v2.0.0/sim/
```

核心代码关系：

```
Firmware/now/v2.0.0/
├── shared/                    ← 公版层（这是要验证的核心）
│   ├── ISensor.h             — 传感器基类 + 分级编号（S-PIR-D-01 等）
│   ├── IEventStorage.h       — EventSeal 存储抽象
│   ├── IConfigStorage.h       — ConfigManager 存储抽象
│   ├── ITimeProvider.h       — DeviceClock 时间源抽象
│   ├── ConfigManager.cpp     — SET_MODE / SET_THRESHOLD / ARM
│   ├── DeviceClock.cpp       — device_ts 独立时钟
│   ├── EventSeal.cpp         — RAM fast path + sealEvent + 链式哈希
│   ├── RCIntegrator.cpp      — 阈值检测 + RC 积分 + 冷却
│   └── HttpEventsApi.cpp     — GET /api/aicu/events + POST /cmd（纯 handler）
│
├── c6/                        ← ESP32 C6 专属（不用管）
│   └── main.ino
│
└── sim/                       ← C 模拟器平台实现（你要编译的东西）
    ├── MockStorage.*           — 内存版 IEventStorage
    ├── MockConfigStorage.*     — 内存版 IConfigStorage
    ├── MockTimeProvider.*     — 可调速 ITimeProvider（--clock 60x）
    ├── MockSensor.*           — ISensor（随机值 + --inject N）
    ├── stub_sha256.h          — 非安全 SHA256 stub（Windows MinGW 无 mbedtls）
    ├── main_sim.cpp           — pthread fast 1ms + slow 10ms + getopt 参数解析
    └── Makefile               — g++ 编译脚本
```

---

## 3. 编译（1 条命令）

```bash
cd Firmware/now/v2.0.0/sim
make sim
# 如果没有 make（Windows PowerShell），直接跑 g++：
# 见 §5.1 手动 g++ 命令
```

**预期输出**：
```
✅ 编译完成: aicu-sim
   用法: ./aicu-sim --clock 60 --inject 3 --duration 10
```

**编译产物**：`sim/aicu-sim`（Linux/macOS）或 `sim/aicu-sim.exe`（Windows），约 135KB。

---

## 4. 测试场景（6 个，依次跑）

### T1 基础启动（10 秒，默认速度）

```bash
./aicu-sim --duration 10
```

**预期**：
```
=== AICU-SS Tomato FW C 模拟器 ===
  clock_scale=1.0x inject=0 offline=0 test=0 duration=10s
=================================

初始化完成：2 个传感器，armed=1

[Main] 运行中... Ctrl+C 退出（或 --duration 10）

[SlowTask] flushed 10 events (total=10)
[Status] t=5s fast_ticks=5000 slow_ticks=500 sealed=10 pending_flush=5
...

=================================
=== 最终统计 ===
  fast_ticks       = 10000     ← 约 10s × 1000 ticks/s
  slow_ticks       = 1000      ← 约 10s × 100 ticks/s
  total_sealed     >= 10        ← 有封印事件（RC 积分随机值会触发）
  latest_device_ts > 0
=================================
```

**判定**：`total_sealed >= 5` 且 `fast_ticks ≈ duration × 1000` → PASS

---

### T2 60x 加速 + 注入（核心：番茄钟）

```bash
./aicu-sim --clock 60 --inject 3 --duration 15
```

**预期**：运行时间 ≈ 15 秒（不是 15 × 60 = 900 秒！），因为加速的是**模拟器内部时间**，不是墙钟时间。注入后立即看到 3 条封印。

**判定**：
- 墙钟运行 ≈ 15 秒（±5s）
- `total_sealed` 明显比 T1 多（因为 60x 加速 = 更多模拟时间）
- 注入期间能看到 `[EventSeal] sealDisturbance(...)` 类输出 → PASS

---

### T3 断网模拟（offline + reconcile）

```bash
./aicu-sim --offline --clock 60 --inject 5 --duration 10
```

**预期**：
```
...
[Reconcile] 断网场景测试：
  reconcile(0) → 5 条事件    ← offline 期间不 flush，但 RAM 里有
```

**判定**：reconcile 输出 `>= 3 条事件` → PASS

---

### T4 降级检测（--jitter 模拟调度延迟）

```bash
./aicu-sim --jitter 10 --duration 20
```

**预期**：Status 行里偶尔出现 `degrade=YES`（正常不会有，加了 jitter 后出现）

**判定**：至少出现 1 次 `degrade=YES` → PASS

---

### T5 自检命令（shared/ 层零平台耦合）

```bash
# 命令 1：shared/ 里有没有 Arduino.h / Preferences.h / WebServer / c6/config？
grep -rn "Preferences\.h|#include <Arduino|#include <WebServer|c6/config" ../shared/
# 预期：无输出（零匹配）

# 命令 2：shared/ 里有没有 config.h？
grep -rn "config\.h" ../shared/
# 预期：无输出

# 命令 3：分级编号是否都登记了？
# 对比 ISensor.h kSourceTable[] 里的编号 vs sim/MockSensor 和 c6/*.cpp
# 手动检查就行
```

**判定**：两条 grep 都零匹配 → PASS

---

### T6 纯语法检查（shared/ 跨平台可编译）

```bash
g++ -std=c++14 -fsyntax-only \
    -I ../shared \
    -I ../../../../../aicu-ss/specs \
    -DUSE_STUB_SHA256 \
    ../shared/ConfigManager.cpp \
    ../shared/DeviceClock.cpp \
    ../shared/EventSeal.cpp \
    ../shared/RCIntegrator.cpp \
    ../shared/HttpEventsApi.cpp
# 预期：零警告零错误
```

**判定**：exit code = 0 → PASS

---

## 5. 常见坑

### 5.1 手动 g++ 命令（没有 make 的环境）

```bash
# 先清空旧 .o
rm -f ../shared/*.o *.o

# 编 shared/ 层（5 个文件）
g++ -std=c++14 -O2 -Wall -DUSE_STUB_SHA256 \
    -I ../shared -I ../../../../../aicu-ss/specs -I . \
    -c ../shared/ConfigManager.cpp -o ../shared/ConfigManager.o
# （重复 ConfigManager → DeviceClock → EventSeal → RCIntegrator → HttpEventsApi）

# 编 sim/ 层（5 个文件）
g++ -std=c++14 -O2 -Wall -DUSE_STUB_SHA256 \
    -I ../shared -I ../../../../../aicu-ss/specs -I . \
    -c MockStorage.cpp -o MockStorage.o
# （重复 MockConfigStorage → MockTimeProvider → MockSensor → main_sim）

# 链接
g++ -o aicu-sim.exe ../shared/*.o *.o -lpthread
```

### 5.2 编译报找不到 aicu_bus_protocol.h

```
fatal error: aicu_bus_protocol.h: No such file or directory
```

**原因**：`-I` 没指向 specs 目录。shared/ 层头文件用 `#include <aicu_bus_protocol.h>`，必须加：
```bash
-I ../../../../../aicu-ss/specs
```
或者**绝对路径**（最保险）：
```bash
-I "e:\code\AICU-SS\aicu-ss\specs"
```

### 5.3 编译报找不到 mbedtls/sha256.h

```
fatal error: mbedtls/sha256.h: No such file or directory
```

**原因**：Windows MinGW 没有 mbedtls。加 `-DUSE_STUB_SHA256` 即可（已经在 Makefile 里了）：
```bash
CXXFLAGS += -DUSE_STUB_SHA256
```
stub 在 `sim/stub_sha256.h`，EventSeal.cpp 条件编译切换。

### 5.4 main_sim.cpp 报 `ConfigManager has no member named 'setArmed'`

改调用：`gConfig.setArmed(true)` → `gConfig.arm()`

### 5.5 编译报 `'PIR' was not declared`

ISensor.h 的枚举名是 `SRC_PIR` / `SRC_BUTTON` / `SRC_MIC` / `SRC_TOUCH` / `SRC_GPIO_N`，不是 `PIR`/`BUTTON`/`MIC`/`TOUCH`/`GPIO_N`。

### 5.6 运行时 total_sealed 为 0

等几秒再看（慢系统每 100ms flush 一次）。或者加 `--inject 5` 强制触发。

### 5.7 pthread 链接报错（Windows）

MinGW: 通常自动包含。如果报 undefined reference to pthread_create，加 `-lpthread`。

---

## 6. 如果发现 bug，怎么改

### 6.1 区分 shared/ vs sim/ 的边界

```
shared/ 层 bug → 改 shared/（跨平台，改了 ESP32 真机也受益）
sim/ 层 bug    → 改 sim/（模拟器专属）
```

**纪律**：shared/ 层**禁 include 平台专属头**（Arduino.h / Preferences.h / WebServer / c6/config）。改 shared/ 后必须跑 T5 自检命令。

### 6.2 提交格式

改完后 commit message 开头加 `🐛 sim:` 或 `🐛 shared:`，说明改了什么、为什么。

---

## 7. 完成报告模板

```markdown
# Tomato-fw C 模拟器测试报告

## 环境
- OS: Windows 11 / Linux / macOS ?
- g++ 版本: ?
- 编译方式: make sim / 手动 g++

## 6 个测试场景

| 测试 | 命令 | 结果 | 备注 |
|---|---|---|---|
| T1 基础启动 | --duration 10 | ✅ PASS / ❌ FAIL | fast_ticks=? sealed=? |
| T2 60x 加速 | --clock 60 --inject 3 --duration 15 | ✅ / ❌ | 墙钟时间=? |
| T3 断网 | --offline --inject 5 | ✅ / ❌ | reconcile=? 条 |
| T4 降级检测 | --jitter 10 | ✅ / ❌ | degrade=YES 出现 ? 次 |
| T5 自检 | grep 3 条 | ✅ / ❌ | |
| T6 语法检查 | g++ -fsyntax-only | ✅ / ❌ | exit=? |

## 发现的问题（如果有）
1. ...

## 改了什么文件（如果有）
- sim/main_sim.cpp: 改了 ...
- shared/EventSeal.cpp: 改了 ...

## 结论
模拟器能覆盖 shared/ 层核心逻辑的 ?%。
下一步建议：真机烧录 / cane-fw 真机后端 / ...
```

---

**文档版本**：v1.0  
**上次验证**：2026-12-14（g++ 16.2.0 + MinGW UCRT，10/10 编译通过，aicu-sim.exe 135KB）
