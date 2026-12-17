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

## 🍅 番茄工作法母体 × 番茄灯子体边界（2026-12-17）

番茄工作法是**领域母体**（在手机端 APP），番茄灯只是它协调的一个**执行子体**。两者是概念上的父子关系，**不是**固件里的运行依赖：

- 固件只保留通用能力：灯光能力及执行接口、设备状态与硬件级反馈、通用场景参数解析、投递端口及重试状态机、硬件错误分类、时间/电量/在线状态等基础信息。
- 固件**不做**：不保存任务列表，不决定 25/5 分钟节奏，不判断习惯是否完成，不内置“番茄工作法 if 限制”。
- 番茄灯脱离母体后仍是普通灯；换灯板/MCU/新设备只加适配器，不改母体。原理见主仓 [`H37-母体与子体`](../../aicu-ss/knowledge/H-架构与组织/H37-母体与子体-番茄工作法如何经抽象端口协调番茄灯等执行子体.md)。

**开发计划中落在本目录的只有 P8「真机灯光接入与对账」**（其余 P1–P7、P9 在 `../html/` 母体侧）：

| 序 | 阶段 | 固件侧落点 | 验收 |
|---|---|---|---|
| P8 | 真机灯光接入与对账 | 现有总线/协议对接灯光适配器；设备状态、回执、错误分类随事件回传 | 设备离线 / 回执丢失 / 状态冲突可对账；业务阶段不回滚等灯 |

> 权威计时位置、离线恢复、错误恢复入口等未决项见 H37 §11，**拍板前不写死**。

---

## 🪜 硬件能力分级（决定固件能力边界）

固件按**快慢系统隔离方式**分三级，当前起步 Level 1：

| 等级 | 硬件 | 快慢隔离方式 | 快系统精度 | 当前固件 |
|---|---|---|---|---|
| **Level 1** | **ESP32-C6 单核** ⬅️ 当前起步 | 时间片 + 优先级（单核抢占） | 周期 1ms，WiFi 重传时可能漂到 5-10ms | `Firmware/now/v2.0.0/c6/` 🔶 重构中 |
| **Level 2** | ESP32-S3 双核 | 钉核隔离（Core 1 独占） | 稳定 1-2µs | ⚪ 待 C6 稳定后平移 |
| **Level 3** | 全志（Linux） | 进程隔离 + /dev/timer | < 100µs | ⚪ 未开始 |

> 完整分级模型 + 迁移路径 + 反模式警告 → 主仓 `knowledge/I-项目专题/TM-番茄灯/TM-04-硬件能力三级模型.md`

## 🏷️ 硬件分级编号（通用化，不受型号影响）

**格式**：`{前缀}-{大类}-{材质/接口}-{序号}`

| 前缀 | 含义 | 举例 |
|---|---|---|
| **S** | Sensor（输入传感器） | S-PIR-D-01 |
| **A** | Actuator（执行器输出） | A-LED-W-01 |
| **D** | Display（显示） | D-OLED-I-01 |

**完整分级编号表**（当前可用 4 个传感器 + 2 个执行器，更多预留）：

| 编号 | 名称 | 材质/接口 | 功耗 | 协议 source | 实现位置 |
|---|---|---|---|---|---|
| **S-PIR-D-01** | 人体红外 | 数字 GPIO | LOW (~65µA) | PIR=0x03 | `c6/PirSensor.cpp` ✅ |
| **S-BTN-D-01** | 按键 | 数字 GPIO | NANOWATT | BUTTON=0x04 | `c6/ButtonSensor.cpp` ✅ |
| **S-TOUCH-C-01** | 电容触摸 | 电容 ADC | LOW | TOUCH=0x01 | shared/ISensor.h 预留 |
| **S-MIC-A-01** | 模拟麦克风 | 模拟 ADC | MEDIUM | MIC=0x02 | shared/ISensor.h 预留 |
| **S-DHT-D-01** | 温湿度 | 单总线 | LOW | DHT=0x11 | shared/ISensor.h 预留 + **sim/MockSensors.cpp（Phase 2）** CSV 驱动 |
| **S-ADC-A-01** | 通用模拟输入 | 模拟 ADC | MEDIUM | GPIO_N=0x10 | shared/ISensor.h 预留 |
| **S-WIFI-A-01 🆕** | Open-Meteo 外部气温 | WiFi API | MEDIUM | WIFI_API=0x20 | **sim/MockSensors.cpp（Phase 2）** CSV 驱动，RC 积分默认权重 0.7 |
| **A-LED-W-01** | WS2812B RGB | 数字串行（800kHz）| MEDIUM (30颗全亮~600mA) | — | `c6/WS2812LED.cpp` ✅ |
| **A-BZR-D-01** | PWM 无源蜂鸣器 | PWM | LOW (~15mA响) | — | `c6/Buzzer.cpp` ✅ |
| **A-REL-D-01** | 继电器 | 数字 GPIO 控制 | HIGH | — | shared/ISensor.h 预留 |
| **D-OLED-I-01** | OLED 显示屏 | I²C | LOW | — | shared/ISensor.h 预留 |
| **D-EPD-S-01** | 电子墨水屏 | SPI | LOW | — | shared/ISensor.h 预留 |
| **D-TFT-S-01** | TFT 液晶 | SPI | MEDIUM | — | shared/ISensor.h 预留 |

🔗 完整分级索引表 → `shared/ISensor.h` 的 `kSourceTable[]` 常量数组

**功耗等级定义**（通用化，所有平台一致）：

| 等级 | 静态电流 | 说明 |
|---|---|---|
| NANOWATT | < 1µA | INPUT_PULLUP 按键，几乎可以永远开 |
| LOW | < 100µA | PIR / 电容触摸 / 无源蜂鸣器 |
| MEDIUM | 1-50mA | WS2812B / 麦克风 / OLED |
| HIGH | > 50mA | 继电器 / 马达 / 大 LED 阵列 |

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
        │   ├── IConfigStorage.h    ← 抽象接口（配置持久化）
        │   ├── ITimeProvider.h     ← 抽象接口（时间源）
        │   ├── ISensor.h           ← 传感器基类 + kSourceTable[] 分级索引
        │   ├── EventSeal.h/.cpp    ← 核心逻辑（RAM fast path + sealEvent + reconcile）
        │   ├── ConfigManager.h/.cpp ← SET_MODE / SET_THRESHOLD / ARM
        │   ├── RCIntegrator.h/.cpp  ← 阈值检测（带时间常数 low-pass filter）
        │   ├── DeviceClock.h/.cpp   ← device_ts 独立时钟
        │   └── HttpEventsApi.h/.cpp ← GET /api/aicu/events + POST /cmd（纯 handler）
        │
        ├── c6/                     ✅ ESP32 C6 专属（Level 1）
        │   ├── main.ino            ← FreeRTOS fastTask + slowTask + WiFi
        │   ├── config.h            ← GPIO 引脚 + 阈值常量
        │   ├── platformio.ini      ← C6 编译目标
        │   ├── NVSStorage.cpp/.h    ← IEventStorage 的 NVS 实现（平台专属！）
        │   ├── NVSConfigStorage.*   ← IConfigStorage 的 NVS 实现
        │   ├── ArduinoTimeProvider.h ← ITimeProvider 的 micros() 实现
        │   ├── PirSensor.cpp       ← ISensor 的 C6 实现
        │   ├── ButtonSensor.cpp
        │   ├── WS2812LED.cpp
        │   └── Buzzer.cpp
        │   ↓ 未来加 s3/ 目录，复制 shared/，钉核 Core 1 + Core 0
        │   ↓ 未来加 linux/ 目录，FileStorage + LinuxTimeProvider（clock_gettime）
        │
        └── sim/                     ✅ C 模拟器平台实现（零硬件依赖）
            ├── Makefile            ← g++ 编译脚本（零 ESP32 工具链）
            ├── MockStorage.*       ← 内存版 IEventStorage
            ├── MockConfigStorage.* ← 内存版 IConfigStorage（begin() 不擦数据，见 §验证）
            ├── MockTimeProvider.*  ← 可调速 ITimeProvider（--clock 60x）
            ├── MockSensor.*        ← ISensor（随机值 + --inject N）
            ├── MockSensors.*       ← 🆕 2026-12-15 Phase 2：CSVBackedSensor（多源融合 CSV 回放 + column_index 取列）
            ├── stub_sha256.h       ← ⚠️ 文件名叫 stub，内容已是真 SHA-256（KAT v1 全绿）
            ├── main_sim.cpp        ← 双任务（POSIX pthread / Win32 CreateThread）+ 参数解析 + --inject-csv 支持（Phase 2）
            ├── data/               ← 🆕 CSV 数据文件（上海气温 shanghai_temp_*.csv 等）
            └── tests/
                ├── test_api.cpp    ← 断言测试：KAT + HttpEventsApi + ConfigManager + RC 自然触发（47/47，Phase 3 RCIntegrator source 加权后新增）
                └── sha256-v1.txt   ← 主仓 specs/kat/ 判据副本（纯文本，零代码依赖）
```

> ⚠️ **sim/ 也是平台实现**——运行在 x86 PC 上，不是 shared/ 层的一部分。
> 与 cane-fw 对齐：`aicu-app-cane/fw/sim/port_mem.h` + `dock_sim.h`，模拟器都在 fw/sim/ 层级。
> 详细方案 → `../doc/🟠-decision/03-sim测试规约.md`（tomato 根目录 doc/ 三层截断，sim 架构计划 + 测试报告 + 测试任务三合一）

---

## 🔬 C 模拟器验证现状（2026-12-15 实测，含 Phase 2/3 多源融合）

> **EN:** PC simulator reaches **47/47 assertions + 6/6 scenarios**. Phase 2 (CSV dual-source injection) + Phase 3 (RCIntegrator source-weighted integration) both verified. Runtime coverage ~85% of shared/;
> remaining ~15% needs real hardware (ESP32 timer precision, NVS partition, WiFi blocking, GPIO edges).
> Full report → `../doc/🟠-decision/03-sim测试规约.md`。

**结论先行**：`make test-api` = **47/47**，6 场景 = **6/6**，编译零警告。
实际运行覆盖已从初测 ~50-60% 提升到 **~85%**——缺口已补齐，非设计目标空话。

> **2026-12-17 实机复跑（msys2 UCRT64）**：g++ 16.2.0 / GNU make 4.4.1，`make sim` 编译链接零错误零警告；`make test-api` = **PASS 47 / FAIL 0**（exit 0，12 条 SHA-256 KAT 全过）；`./aicu-sim --test --duration 10 --clock 60` 10 秒场景正常退出无崩溃。本轮无源码修复（冲突修复后的 RCIntegrator / ISensor / vendored 协议头均通过编译验证）。

### Phase 2/3 多源融合现状（2026-12-15 新增）

| # | 内容 | 文件 | 实测 |
|---|---|---|---|
| 1 | CSV 回放传感器（CSVBackedSensor） | `sim/MockSensors.{h,cpp}` | 1056 行上海气温 CSV 加载成功，DHT22 src=0x11 归一化 0.500（15°C）、Open-Meteo src=0x20 归一化 0.560（18°C）——与手算 `(T+10)/50` 完全吻合 |
| 2 | `--inject-csv` 参数 + 动态 4 传感器数组 | `sim/main_sim.cpp` | CSV 预览输出 3 帧逐传感器读数，PIR/BUTTON/DHT22/OpenMeteo 四路全有 |
| 3 | RCIntegrator source 加权（硬件 1.0 / 通信 0.7） | `shared/RCIntegrator.{h,cpp}` | `registerSensors()` 按 source_id 分区自动填默认权重（0x20-0x2F → 0.7）；`setSourceWeight()` 可显式覆盖；`raw *= weight` 在 `tick()` 最内层 |
| 4 | 零破坏纪律 | — | 不传 CSV 时只有硬件 PIR+BUTTON 两个传感器，权重默认 1.0，行为与之前完全一致 |

### 快速验证（零硬件）

```bash
cd Firmware/now/v2.0.0/sim
mingw32-make sim          # Windows；Linux/macOS 用 make
./aicu-sim.exe --duration 10
mingw32-make test-api     # 断言测试 47/47
mingw32-make sanity-check # shared/ 零平台耦合
mingw32-make syntax-check # shared/ 跨平台语法
```

### 本轮修补了什么（原因回灌）

| # | 层 | 文件 | 症状 → 根因 → 修复 |
|---|---|---|---|
| 1 | sim | `main_sim.cpp` | **任何 duration 都死循环**：fast task 用 `nowMs()`（只读快照）从不调 `tickMs()`（推进），device_ts 恒 0；叠加 Windows `Sleep(1)`=15.8ms（63 tick/s）。改为按 ITimeProvider 模拟时间补 tick，duration 用墙钟 |
| 2 | sim | `main_sim.cpp` | 注入在线程启动前 → 空转。移到线程后，每次注入保证 ≥1 封印 |
| 3 | sim | `main_sim.cpp` | slow task 漏实现 HEARTBEAT（真机 `main.ino:149` 每秒封印）→ T1 sealed 恒 1。补上 |
| 4 | sim | `main_sim.cpp` | Status 行无 degrade 字段 → T4 无法判定。补 `degrade=%s`，由 `isDegraded()` 驱动 |
| 5 | sim | `MockTimeProvider.cpp` | 固定 jitter 偏移虚增模拟时间。改由真实 `_sleepMs(1+jitter)` 注入调度延迟 |
| 6 | sim | `Makefile` | `SPECS_DIR` 少一层 `..`；`sanity-check` 用 BRE `\|`（假阴性）→ 改 `grep -E`；新增 `test-api` 目标 |
| 7 | sim | `stub_sha256.h` | ⚠️ 旧版是**非安全 XOR stub**，链式哈希形同虚设。替换为标准 FIPS 180-4 真 SHA-256（mbedtls 兼容签名，shared/ 零改动），KAT v1 全 12 向量通过 |
| 8 | sim | `MockConfigStorage.cpp` | `begin()` 调 `reset()` 擦数据 → ConfigManager 重载永远读默认值，"持久化"测不了。真机 NVS `begin()` 是打开命名空间不清空，改为 no-op |
| 9 | **shared** | `RCIntegrator.cpp` | 🐛 **真机也存在的 bug**：`lastFireTs` 初值 0 → 开机前 5 秒持续 HIGH 也不触发（冷却误判）。初始化为 `0u - COOLDOWN` 哨兵，首次触发不受阻 |

> 修复 9 是 **shared/ 层改动**（唯一一处），真机 `c6/main.ino` 同样从 device_ts=0 起步，因此受益。
> 其余 8 项全在 sim/ 平台层——shared/ 跨平台契约保持。

### 覆盖矩阵（声称 vs 实测 → 补齐后）

| shared 模块 / 对外能力 | 6 场景初测 | 补测后 |
|---|---|---|
| EventSeal seal/flush/reconcile | ✅ | ✅ |
| EventSeal 链式哈希真值 | ❌ stub | ✅ KAT v1 12 向量 |
| RCIntegrator 阈值/冷却 | ⚠️ 仅心跳间接 | ✅ 持续 HIGH 直接触发 + 冷却 + DISARM |
| ConfigManager ARM / SET_MODE / SET_THRESHOLD | ⚠️ 仅 ARM | ✅ 五指令 + 持久化重载 |
| HttpEventsApi GET/POST/PING/404 | ❌ 仅语法检查 | ✅ 四 handler 实调 + 错误路径 |
| DeviceClock 降级检测 | ⚠️ Win 平台失真 | ✅ 判定成立；因果需真机复测 |
| DISTURBANCE / HEARTBEAT / STATE_CHANGE / SENSOR_READING | 仅前两种 | 前两种 ✅；后两种待补（协议枚举存在但无触发路径） |

**仍需真机**：NVS 分区容量/写入速度、ESP32 定时器精度（1ms 真实周期）、WiFi 重传阻塞、GPIO 上升沿/消抖、降级因果（Windows `Sleep(1)`=15.8ms 超 2ms 阈值，无 jitter 也报 degrade=YES）。

### shared/ vs c6/s3/linux 的边界

| 规则 | shared/ | c6/ s3/ linux/ |
|---|---|---|
| **能 include 什么** | 只能 include 标准库 + `specs/aicu_bus_protocol.h` | 可以 include 平台专属（`<Preferences.h>` `<WebServer.h>` `<Arduino.h>`）|
| **能被谁用** | 全志 Linux 固件直接搬过去 | 只能在对应平台编译 |
| **改它的代价** | 全平台重编译 | 只影响该平台 |
| **自检** | `grep -rnE "^[[:space:]]*#[[:space:]]*include.*(Preferences\|Arduino\|WebServer\|c6/config)" shared/` → 零匹配（`make sanity-check` 已固化） | — |

### 反模式警告

| ❌ 不要 | ✅ 要 |
|---|---|
| 在 `shared/EventSeal.h` 里 `#include <Preferences.h>` | `EventSeal(IEventStorage* storage)` 依赖抽象接口 |
| 在 `shared/DeviceClock.cpp` 里 `return millis();` | 平台实现 `.cpp` 里调 Arduino，`.h` 里跨平台接口 |
| 把 NVS key 常量写死在 shared 层 | NVS key / 分区表在 c6/config.h 里 |
| **拍脑袋定目录结构**（比如模拟器放 app 层） | **先查 tomato 根目录 doc/ 和相邻仓 README**（`ls aicu-app-cane/fw/sim/` 看看 cane 有没有） |

> **约束来源**：`CONSTRAINTS.md §三 · 固件仓的跨平台抽象纪律`

---

### 🚨 纪律：先查 doc/ 再动手（2026-12-14 修订）

> **今天犯的错**：做 C 模拟器时想当然放 `app/tomato/sim/`，没查 `cane-fw/fw/sim/` 已经存在（`port_mem.h` + `dock_sim.h`），白走一圈才发现要对齐。
> 同样的事之前可能有人提过，但两边都忘了把它写成硬约束。

**四条顺序，任何写代码/改结构之前先过一遍**：

```
1. ls ../doc/          → 有没有已有方案或设计文档（tomato 根目录 doc/ 三层截断）
2. grep -rn "sim\|emulator\|mock" aicu-app-*/fw/  → 相邻仓有没有现成实现可以对齐
3. cat CONSTRAINTS.md  → 有没有跨仓硬约束（§三 固件抽象、§7.6 纪律优先级）
4. 最后才是读 README  → 确认本仓具体约定
```

**为什么重要**：抽象接口、目录层级、边界纪律都是**组织级决策**——一个仓定了，其他仓要对齐。自己拍板 = 未来要重写。

**违反后果**：多 AI 并行时撞相同结构、固件之间边界漂移、未来 linux/ 实现要重写 shared/ 层。

---

## 🧬 公版 vs 专属：蜕皮模型

### 公版（Generic）= 必须先写的抽象

公版不是"写多了浪费"，是**跨平台的前提**。公版层面向"所有未来平台"，可能暂时过度设计，但不能没有：

| 公版 | 为什么是公版 | 暂时看起来过度设计的地方 |
|---|---|---|
| `IEventStorage.h` | 预留 ESP32 / 全志 Linux / mock | Level 1 只有 C6 一个平台 |
| `aicu_evt_record_t` | 宪法级协议 | source 枚举有 GPIO_N=0x10 预留扩展 |
| `RAM + Storage` 双层 | 跨平台都要（NVS 慢 / ext4 慢 / 内存断电丢）| C6 单平台也需要双层 |
| `sealEvent → reconcile` 对账模型 | HTML 侧是统一契约 | mock-bus.js 也要同样格式 |

### 专属（Concrete）= 本级实现，可以蜕皮

专属层面向**当前硬件 + 当前性能需求**，可以在公版接口不变的前提下"蜕皮"优化：

| 公版接口 | Level 1 专属实现 | Level 2/3 专属实现 |
|---|---|---|
| `IEventStorage` | `NVSStorage`（Preferences 批量写）| `FileStorage`（ext4 fwrite）|
| `thresholdDetect(source, raw) → {fire, intensity}` | RC 积分（对齐宪法 LIF）| 可以蜕皮 → **施密特滞回**（更快，零 expf）|
| `ConfigManager.setMode()` | NVS Preferences put | Level 3 用 ext4 fopen |
| `sealEvent()` 后端 | NVSStorage | FileStorage（Linux）/ 内存（mock）|

### RC 积分的蜕皮示例（最重要）

```
公版：RC 积分（对齐 specs/aicu_neuron_interface.h 宪法接口）
  v(t+dt) = v(t) * exp(-dt/τ) + input * (1 - exp(-dt/τ))
  → 有 expf，CPU ~5µs/tick

蜕皮 → Level 1 专属：施密特滞回 + peak hold
  armed: raw > hi_thresh AND !firing → firing=true, peak=raw
  disarmed: raw < lo_thresh AND firing → firing=false, intensity=(peak-thresh)/(1-thresh)
  → 无 expf，CPU ~1µs/tick（快 5x）
  
✓ 输入输出契约不变：thresholdDetect(source_id, raw_value) → {fired: bool, intensity: 0.0-1.0}
✓ EventSeal / 协议 / HTML 侧零改动
✓ 只是内部实现换了
```

**蜕皮边界**：只要 `thresholdDetect()` 的**函数签名 + 输出字段**不变，内部实现怎么换都不影响上层。换 RC 还是滞回，是专属层的选择，不是公版层的约束。

### 什么时候蜕皮？

| 信号 | 可以蜕皮 |
|---|---|
| 真机实测发现 expf 占快系统时间 > 10% | RC 积分 → 滞回 |
| NVS Storage 批量写够稳定，single put 没有调用方 | 删掉 `_prefs.put()` 保留 `putBytes()` |
| source 枚举扩展到 > 8 个，但 `SEAL_RING_SIZE` 还是 256 | 可以改成动态分配或压缩 event 结构体 |
| Level 2 钉核后 NVS 写入不再被 WiFi 阻塞 | flushToStorage() 可以更同步（但 RAM 层保留）|

### 绝对不能蜕皮的

| 层 | 为什么不能改 |
|---|---|
| `specs/aicu_bus_protocol.h` | 宪法接口（CONTROL，改 = 修宪）|
| `IEventStorage.h` 签名 | EventSeal 跨平台共用，改了全平台重编译 |
| `aicu_evt_record_t` 字段 | 协议层，HTML / mock / 所有固件都依赖 |
| `device_ts 独立时钟` | 对账锚点，HTML 只读这个 |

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
| `shared/EventSeal.cpp` | DISTURBANCE 事件怎么封印？hash 链式锚点怎么写？ | `H17-链式哈希封印的RAM与NVS双层设计` + `TM-04-硬件能力三级模型.md` §2.1 |

**业务层 → HTML 侧！（不在固件里了）**

| 将来文件（在 html/ 仓） | 卡在哪 | knowledge/ |
|---|---|---|
| `html/core/business-tomato.js` | 番茄钟 25 分钟 → 固件发什么指令？ | `bus-protocol.md` 下行指令表 |
| `html/core/reconcile.js` | 断网封印事件 → 怎么拉回时间线？ | `bus-protocol.md` 对账接口 |
| `html/core/mock-bus.js` | 无硬件时 mock 怎么模拟固件？ | `bus-protocol.md` 路径 B + `--offline / --inject / --clock` |

---

## 🔗 与主仓公共实现 `impl/` 的关系

主仓 `aicu-ss/impl/` 是**母版**，本仓只拿**抄本**，禁 `#include` / symlink / submodule。

| 模块 | 本仓状态 | 落点 / 说明 |
|---|---|---|
| `impl/crypto/sha256` | ✅ **已接入** | 原 `sim/stub_sha256.h` 是走 mbedtls 签名的独立实现，已改写为薄适配头转调 vendored `sha256.h`；算法本体移出本仓，`test_api` 47 PASS（含 KAT 12 向量）|
| `impl/seal`（链式哈希内核）| ⏸ **挂起，勿动** | 见下 |
| `impl/bus`（hex / cmd_token / evt_to_json）| ⏸ 未接入 | `_parseCmd` 的 `strstr("ARM")` 缺陷已于 2026-12-15 修（改为 token 边界全等），接入时可直接用 `aicu_bus_cmd_token` 替换手写解析 |
| `impl/transport` | 不适用 | 本仓走 HTTP+JSON，没有字节流层 |

**seal 为什么挂起**——三条独立理由，不是"没装工具链"（那可以装）。其中第 3 条已于 2026-12-15 加固，剩前两条仍是闸：

1. **crypto 后端**：本仓用 mbedtls（`mbedtls_sha256_*`）。切到自含 SHA-256 同时要改 crypto 后端接线，含 sim 侧的 `USE_STUB_SHA256` / `stub_sha256.h` 路径；
2. **历史断代**：NVS 里可能已有按旧算法算的 seal 记录。换内核 = 换字节流 → 那条链判死，值不可重算；
3. ~~**编译器敏感**~~：**已加固（2026-12-15）**。`EventSeal::_computeHash` 现在先 `memset` 一份 `norm` 再逐字段赋值，把 `@12–@15` 那 4 字节 padding 强制为 0，并加 `static_assert(sizeof==64)` / `static_assert(offsetof(hash)==25)` 守布局。改动前后用同一组 3 条事件做 A/B，摘要 **IDENTICAL**，`test_api` 45→47 PASS。残留风险转为"布局变更必须走迁移"这一条静态守卫。

**前置条件**：先写离线 A/B 脚本，证明两个 SHA-256 实现（mbedtls vs 母版自含）在完整 KAT + 记录形输入上摘要一致，再动本仓。注意本机无 mbedtls，该脚本须在装了 mbedtls 的环境（或 ESP-IDF 容器）里跑。

**同步命令**（在 `aicu-ss` 下）：`.\scripts\vendor_impl.ps1 -Command verify`，期望 `VERIFY OK`。抄本来源记在 `fw/.vendor/impl.lock`。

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
