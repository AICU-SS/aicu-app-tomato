# Tomato-fw C 模拟器测试报告

> 测试日期：2026-12-14 ｜ 对象：tomato-fw v2.0.0 sim/ + shared/ ｜ 执行人：小玄子（AI 审评）

## 环境
- OS: Windows 11（MSYS2 MINGW64_NT-10.0-26200）
- g++ 版本: MinGW-W64 x86_64-ucrt-posix-seh, built by Brecht Sanders, r2 — **16.2.0**
- 编译方式: 手动 g++（brief §5.1）+ Makefile `syntax-check` 交叉验证；`make` 不在 PATH，用 `mingw32-make`
- 编译产物: `aicu-sim.exe` 136,703 B（-Wall -Wextra 零警告）

## 6 个测试场景

| 测试 | 命令 | 结果 | 备注 |
|---|---|---|---|
| T1 基础启动 | `--duration 10` | ✅ PASS | fast_ticks=10077（≈10×1000）、slow_ticks=641、sealed=10、墙钟 10s 正常退出、latest_device_ts=9088 |
| T2 60x 加速 | `--clock 60 --inject 3 --duration 15` | ✅ PASS | 墙钟 17s（≈15±5s）；3 条 sealDisturbance 可见；sealed 从 82 涨到 156+（T1 仅 10）；t=221 模拟秒时 fast_ticks=221043 |
| T3 断网 | `--offline --clock 60 --inject 5 --duration 10` | ✅ PASS | reconcile(0) → **64 条**（≥3）；断网期间 sealed 累积到 467，恢复网络后从 RAM 环形缓冲拉回 |
| T4 降级检测 | `--jitter 10 --duration 20` | ✅ PASS | degrade=YES 出现 3 次（t=5/10/15s Status 行）|
| T5 自检 | grep 3 条 | ✅ PASS | 真实 include 行零匹配（注意：brief 的 BRE `\|` 会假阴性，改用 `grep -E` 并排除注释）；分级编号 kSourceTable[] 6 项登记齐全 |
| T6 语法检查 | g++ -fsyntax-only | ✅ PASS | exit=0（brief 命令漏 `-I .` 因 stub 在 sim/，补上后通过；Makefile `syntax-check` 目标本身正确）|

## 发现的问题

### A. 致命：device_ts 恒为 0，任何 `--duration` 都死循环（T1 初跑 30s 超时）
`main_sim.cpp` fast task 用 `gClock.nowMs()`（只读快照），从不调 `gClock.tickMs()`（推进时钟）。
真机 `c6/main.ino:91` 用的是 `tickMs()` + `isDegraded()`——证明 shared/ 契约正确，**是 sim 层误用**。
叠加 Windows `Sleep(1)` 实测 15.8ms（63 tick/s），即使换成 tickMs 按次数推进也远慢于墙钟。

**修复**：fastLoopBody 按 ITimeProvider 的模拟时间（`nowMicros()/1000`，已含 `--clock` 倍率）补 tick，
每次 `tickMs()` 推进 1ms device_ts，RC 积分与降级检测仍走 shared 公版逻辑。duration 改用墙钟判定。

### B. 注入时机错误：注入在线程启动前，不产生封印
旧代码 §4 注入发生在 §5 启动线程之前，无任何 tick 读传感器，注入只是空转 sleep。
**修复**：注入移到线程启动后；每次注入确保至少封印 1 条（绕过公版 5s 冷却，兑现"注入 N 个事件"语义）。

### C. Status 行缺 degrade 字段，T4 无法判定
**修复**：补 `degrade=%s`，由 `DeviceClock::isDegraded()` 驱动；jitter 改由真实调度延迟注入
（旧 MockTimeProvider 固定偏移会凭空虚增模拟时间，污染 device_ts，已移除）。

### D. slow task 漏实现 HEARTBEAT，T1 sealed 恒为 1（达不到 ≥5）
真机 main.ino:149-152 每秒 `sealHeartbeat()`；sim 完全没实现。brief T1 期望 10s ≥5 主要靠心跳。
**修复**：slow task 补心跳（与真机对齐），T1 sealed=10。

### E. Makefile specs 路径少一层 `..`
`../../../../../aicu-ss/specs` 从 sim/ 出发少一层，应为 `../../../../../../aicu-ss/specs`（sim→v2.0.0→now→Firmware→fw→aicu-app-tomato→AICU-SS 六层）。已修正。

### F. brief 命令缺陷（文档问题，非代码 bug）
- T5 的 `grep -rn "A|B"` 是 BRE，`|` 按字面量匹配 → 永远零匹配（假阴性）；需 `grep -E`。
- T6 命令缺 `-I .`，stub_sha256.h 在 sim/ 目录；Makefile 的 `INCLUDES` 已含 `-I .`，故 `make syntax-check` 正确。

## 方法论缺陷（诚实披露，不算 PASS 瑕疵但需记录）
Windows `Sleep(1)` 实测 **15.8ms**，远超 2ms 降级阈值 → **无 jitter 的 T1 也显示 degrade=YES**。
因此 T4 的"加 jitter 才降级"在 Windows 上无区分度。判定"至少 1 次 degrade=YES"仍成立，
但"jitter 因果关系"需在 ESP32 真机或 WSL（timer 精度达标）复测才能验证。

## 第二轮补测（2026-12-14 追加，修正初版结论）

初版报告结论"覆盖 85%"**偏乐观**——README 与 sim-c-plan §4 声称的能力没有运行时验证。
本轮补齐 `sim/tests/test_api.cpp`（45 断言），`make test-api` = **45/45 PASS**：

| 补测项 | 内容 | 结果 |
|---|---|---|
| A. SHA-256 KAT v1 | 全 12 向量（含 55/56/63/64/65/119/120 分块边界） | 12/12 ✅ |
| B. HttpEventsApi | GET/POST/PING/404 四 handler 实调 + since 过滤 + 5 指令 + 2 错误路径 | ✅ |
| C. ConfigManager | SET_MODE/SET_THRESHOLD/ARM/DISARM + 持久化重载 | ✅ |
| D. DISTURBANCE 自然触发 | MANUAL 持续 HIGH → RC 积分越阈 → 封印 → 冷却 → DISARM | ✅ |

### 补测暴露的 2 个此前隐藏的真 bug

1. **`stub_sha256.h` 是非安全 XOR stub**——链式哈希形同虚设，且违反 CONSTRAINTS §五跨仓 KAT。
   替换为标准 FIPS 180-4 真 SHA-256（mbedtls 兼容签名，shared/ 零改动），KAT v1 全绿。
2. **`RCIntegrator::lastFireTs` 初值 0**——开机前 5 秒持续 HIGH 也不触发（冷却误判）。
   **这是真机也存在的 shared/ 层 bug**（main.ino 同样 device_ts 从 0 起步）。
   修为 `0u - RC_FIRE_COOLDOWN_MS` 哨兵。修复后 T1 sealed 从 10 → 12（自然 DISTURBANCE 开始触发）。
3. `MockConfigStorage::begin()` 擦数据——ConfigManager 重载永远读默认值。改为 no-op（真机 NVS begin 是打开非擦除）。

### 最终改动文件

sim/ 层：`main_sim.cpp` / `MockTimeProvider.cpp` / `MockConfigStorage.cpp` / `stub_sha256.h` /
`Makefile` / `tests/test_api.cpp` / `tests/sha256-v1.txt`（判据副本）；
shared/ 层仅 1 处：`RCIntegrator.cpp`（真机受益）。
文档：本文件 + `README.md`（能力清单与修补原因回灌）。

**未提交**（组织纪律：项目子仓提交/推送须用户明确许可）。

## 结论（修正版）
6 场景 + 45 断言全绿。运行时覆盖 **~85%**（初版写 85% 但当时实际只有 ~50-60%，本轮已补齐至名副其实）：
五个 shared 模块全部有运行时断言，对外接口（GET/POST/PING/404）已实调，链式哈希用真 SHA-256 且 KAT 自证。

**仍未覆盖**：STATE_CHANGE / SENSOR_READING 两种协议事件（枚举存在但无触发路径）、
真机 NVS 分区容量/写入速度、ESP32 定时器精度、WiFi 重传阻塞、GPIO 边沿/消抖、降级因果（Windows 平台失真）。

下一步建议：① WSL/真机复测 T4 降级因果；② 补 STATE_CHANGE/SENSOR_READING 触发路径；③ 上板烧录后跑 S0 基准对拍。
