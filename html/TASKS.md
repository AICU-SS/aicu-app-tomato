# TASKS — 任务交互文档（TheTomatoLight4Wechat 小程序仓）

> 用途：本仓任务与交互状态的**唯一管理入口**。任何会话/协作者（含 AI）开工前先读本文件；状态变化必须回写本文件。
> 立档：2026-10-20（M0–M3 实现轮）。上游依据：容器根 `../AGENTS.md` / `../CONSTRAINTS.md`；
> 主仓 `aicu-ss/doc/D61-小程序全新构架改造计划.md`（改造计划，本仓实现依据）。

## 0. 进行中（并行互斥登记区）

> **开工前必读** —— 组织级约束见 `../CONSTRAINTS.md` §4.3。本组织是「单人开发者 + 多个 AI 助手」模式。
>
> - **开工前**：在下方登记一行（AI 标识 · 日期 · 目标文件清单 · 一句话目标）
> - **收工后**：把条目移到 §6 完成记录，清空本区
> - **撞车**（相同文件）：**停手，报告用户请求仲裁，不得抢改**

登记格式：`- [进行中] <AI 标识/会话> · <YYYY-MM-DD> · <目标文件清单> · <一句话目标>`

**当前条目**：

（暂无进行中条目；2026-12-19「线 A P0 安卓 MVP 优化 A1–A4」已收工并入 §6 开头，与同日「线 B 手机侧最小闭环」合并为 v0.2.1）

（暂无进行中条目；2026-12-19「线 B 手机侧最小闭环 A1+A2+A3+A6」已收工并入 §6 开头）

（历史条目；2026-12-18「B15 能量收集教案 + 决策档 12 无源上行通道边界」已收工并入 §6 末尾记录）

（暂无进行中条目；2026-12-18「BLE observe A 方案决策档」已收工并入 §6 末尾记录）

- [已收工] Doubao · 2026-12-18 · `html/android/tomato-light/**`（3 个 `.kt` 修复 + `README.md` 实测节）/ `html/README.md` / `html/CHANGELOG.md` / 本文件 · 安卓端第二原生形态**模拟器上机实测通过**：AVD `t31`（API 31 / x86_64 / 1080×2340）跑通出灯 → 开始 → 暂停 → 恢复 → 缩圆 → 长按回面板 → 拖动夹取 → 重启位置恢复 → 熄屏计时 → 专注→休息→完成 → 静音 → 收灯；**修掉 1 个致命崩溃**（`GlassPainter` 字段初始化顺序致 `Matrix.setScale` NPE）+ 4 个交互缺陷（拖动坐标系、位置不落盘、圆灯无出口、关闭语义）+ 边界夹取扣系统栏；release APK 重编 **59.2 KB / 60,613 字节**。过程与复现手法见 `html/CHANGELOG.md` 同日条与 `html/android/tomato-light/README.md`「模拟器实测」节
- [已收工] Doubao · 2026-12-18 · `html/android/tomato-light/**`（4 个 `.kt` + `build.gradle.kts` 版本 0.1.2）/ 该目录 `README.md` / `html/README.md` / `html/CHANGELOG.md` · 安卓端**触摸化与形态细化**：右上角三枚角标半径 `9dp → min(14dp, 面板宽×0.072)`、命中区外扩 5dp（合计约 38dp）；新增右下 36dp 抓手单指缩放（550×715→454×619，双指捏合保留）；`Form{PANEL,ROUND,BAR_V,BAR_H}` 取代布尔圆灯态——贴左右边缘收 46dp 竖条、贴上下收横条（长 150–280dp，保留玻璃/状态色/呼吸，点一下回面板、拖离贴着那条边 30dp 还原），角落同时贴双边时按手势主方向判定；修「贴角灯条拖到屏幕中间不还原」（新增 `barEdge` 只判贴着的那条边）与 `showOverlay()` 里 `clampInto()` 早于 `shown=true` 的落位 bug。模拟器逐条通过（竖条 127×715 / 横条 550×127 / 454×127），圆灯视觉**按用户口径未改**；release APK 重编 **63.7 KB / 65,189 字节**。
- [已收工] Doubao · 2026-12-19 · `html/android/tomato-light/**`（2 个 `.kt` + `AndroidManifest.xml` + `build.gradle.kts` 0.1.3）/ 该目录 `README.md` / `html/README.md` / `html/CHANGELOG.md` / `doc/README.md` / 新增 `doc/🟠-decision/14-灯控端口规约-三端传输抽象.md`·`15-安卓系统能力边界-蓝牙WiFi与本地网络.md` · **角标按触摸屏放大**（诊断：不是圆小而是图形只占 0.40，改半径 `min(18dp, 宽×0.095)` + 图形 0.55 + 底 alpha 0.18），**命中改"圆心+半径取最近"修掉相邻命中圈重叠误触发**，命中直径补到 48dp；**长按「关闭本轮」600ms = 彻底收灯**（短按仍只关本轮，三条出口共用 `stopEverything()`，加 45ms 振动 + `VIBRATE` 普通权限）；**灯控协议定成"语义一份、传输三份"**（只发 `CMD_SET_MODE`、`mode` 0–3、`v/paused/id/src` 前向字段、只加不改、未知命令显式拒绝、能力表协商、四级发现、7 行降级表、固件 `strstr` 三条红线）；**安卓平台边界固化**（权限矩阵 31–36、BLE 只前台短扫、不读系统 WiFi 列表、Android 16 本地网络权限会断链、12 条向后兼容体检）。模拟器逐条通过（454×619 / 471×631 两种面板角标不误触发；长按收灯后 `NotificationRecord` 0 且 `ServiceRecord` 0）；release APK **64.3 KB / 65,793 字节**。
- [已收工] Doubao · 2026-12-19 · `html/android/tomato-light/**`（`Prefs.kt`·`OverlayService.kt`·`build.gradle.kts` 0.1.4）/ 该目录 `README.md` / `html/README.md` / `html/CHANGELOG.md` / `doc/README.md` / `doc/🟠-decision/15-…md`（补 §9 落地记录）/ 新增 `doc/🟠-decision/16-后续版本功能路线-候选池.md` · **向后兼容三处收口**：①快照加 `stateSchema=1`，未知 `stage` 不再整条丢弃（退回 IDLE、只清计时、保 `muted`/`completed`/位置尺寸），比自己新的快照按"没有"处理；②静音态长按收灯不振动（`if (light?.muted != true)`）；③渠道 id 与 `targetSdk 36` 定为规矩不落码。上机复验：手改 `stage=FOCUS_V2` 重启回待机 25:00、位置保留、crash 空；静音长按 900ms 收灯后本包服务与通知计数 0。release **65,981 字节（64.4 KB）**。

（此前：2026-12-17「使用说明移到页面末尾」条目已收工并入 §6 末尾记录）

（2026-12-17「§0 清账 + c6 编译尝试」条目已收工并入 §6 末尾两条记录）

> 📌 待做事项统一看仓根 [NEXT-STEPS.md](../NEXT-STEPS.md)（P0 固件冲突标记 / 协议定 curve / 限流 → P1 SDK / 沙箱 / 配置快照 / T9 → P2 文档修正）。本区只登记「正在做」，计划看那份。

- （历史）扩展 Web 测试台回归（P4/P5 面板 DOM 回归）——web_glue 4→6，已推送 `d9e0a89`；S1 已推送 `2ffc7fc`；M4~M6/M7 均已推送。P4 小程序页 / 真云池部署 / 硬件蓝牙 bench 留作后续接线点。（该轮基线 95/95；现行基线 136/136 见 §2）
> 注：看门狗仓（A1/A2/A3）用户明确"等通知再做"，本会话不碰；M5 硬件侧（thetomatolight 固件蓝牙）本地无该仓且需硬件 bench，真蓝牙读取留契约占位。

（此前：硬伤 A + 覆盖缺口修复已收工并推送 `e175f11`，见 §6 末尾（续3）记录。）

> ⚠️ 提交纪律：禁 `git add -A` / `git add .`；只显式列本人文件；提交前 `git status --short` 逐个确认（§4.5）。
> ⚠️ 提交 / 推送须用户明确授权（本仓历史上由作者直接提交，AI 不擅自 push）。

## 1. 本仓定位（一句话）

番茄灯配套**微信小程序**（应用域④）：手机 = 云边端四角色中的**中间层**——本地认知 + 确定性执行 + 离线兜底，必要才升级云；对外只给 A/B/C 粗档，不给百分比 / 分值 / 排名。

## 2. 当前状态

| 项 | 状态 | 证据 |
|---|---|---|
| 构架改造 | ✅ **M0–M3 已完成**（2026-10-20） | `core/` 七模块 + P1/P2/P3 三页 + 测试 49/49 全绿 |
| 测试基线 | **718/718**（node 零依赖，36 套，`node tests/run_all.js`；2026-12-17 本地实测） | 2026-12-17 P11/P12 轮 +5：**method_platform 5（Integration API 网关 / Authoring manifest 校验 / 扩展生命周期与端口包装 / daemon HTTP+SSE+重启恢复+静态页 / 轻客户端与控制台接线）**；2026-12-17 P1–P10 轮 +30：**method_core 19（番茄工作法母体 P1–P9：状态机 / 端口契约 / 模拟子体 / 编排全流程 / 习惯记录 / 进度甘特 / 通知回执链 / 设备对账 / 专注力缩放）+ method_host 5（P10 宿主接口：状态导出恢复 / 持久化 / 计时驱动 / 驱动接入）+ method_static 6（分层与中立性 / 可跳出闭包）**；2026-12-16 L 轮 +48：**light 31（感知↔占空比↔电平 / 六类曲线 / 生命周期 / 指令口径 / 12 预设）+ light_mixer 17（待机回落 / 优先级 / 同级取 max / 交叉淡入 / 过期剔除 / trace 可追溯）**；W 轮 +33：**write_arbiter 33（W 写权仲裁：W1 单写者 / W2 租约惰性过期 / CAS by seq / 非持有者不可写 / HTTP /claim|/renew|/release|/write + /writer）**；**mock_bus 21（协议级 mock 总线：下行指令契约 / 封印哈希链 / 在线推送 vs 断网留存 / 对账与调试开关）**；其余见下行口径 | schema 20（M0 + S7b/S9 abort）+ attribution 8（M1）+ output 8（M2）+ efficiency 8（M3）+ web_glue 6（外壳层回归，含 P4/P5 面板与 W7/W8；focus 页已随小程序归档移入 `_archive/wechat-miniprogram/`）+ cloud 7（M4 对比池契约）+ ble_source 7（M5 蓝牙源/双通道切换）+ cognition 7（M6 认知接口统一）+ sensor_flow 8（M7 三端传感器通讯层）+ witness_store 6（S1 见证链落档）+ **proc_model 41（M8 S-A proc 契约层：注册表/封套/派生/生命周期/at 预约/双消费对拍）** + **dual_control 45（S4 双开双控：目标状态语义 / 禁 toggle / CAS / 回显过滤 / 离线更严者胜 / 断电恢复回默认态 / 一键静音只盖提醒类 / 手机第三控制点 / 一灯一会话 slot-busy / TTL 到期）** + **broadcast 35（S5 家人群广播：四档 / 键是 session / 户内一句话聚合 / 5 分钟向上量化 / 跨档才发 / 脱敏 / 未知不等于空闲，decision 06+07）** + **pairing 25（S6 设备标签：8 段量化 / 亮度曲线 / 循环调档 / 霍尔一次性凭证 / 户内扁平控制，decision 07）** + **handoff 23（S3 双灯无缝接续：幂等 / epoch 围栏 / remaining 重锚 / TTL / 扇出同步）** + **app_manifest 24（S2 自制 App 闸门：manifest 校验 / capability 白名单 / 页面协议 / 覆盖层，CUSTOM-SPEC §19）** + **proc_daemon 53（M8 S-B+S-D PC 守护：进程组/独立封印/双流水线对拍/崩溃重启/无泄漏/transport 可插拔/SSE /status+/events/串口-WiFi-BLE 字节流 NDJSON 解码 J1–J8）** |
| Web 测试台 | ✅ **已建（2026-10-20）** | `web/`：`build.js`（core→UMD bundle + Node smoke）、`serve.js`（零依赖静态服务器）、`index.html/app.js/style.css`（P0–P3 全流程 + 加速时钟 1x/60x/600x + 模拟源开关）；bundle 由 core/ 生成——与小程序同一份逻辑，不双轨 |
| P0 focus 页 | ✅ 已重构为 core 适配器（行为回归 10/10 不变） | `pages/focus/focus.js`；T1–T10 全绿 |
| 中立内核 | ✅ `core/` 零 `wx.*` 调用（静态检查 S8） | 契约中立：小程序 / 未来 Web 归因前端 / 测试三方同 schema |
| ABC 分档 | ✅ 本地暂定带（avg_breaks_per_round：A≤1.0 < B≤3.0 < C） | `core/efficiency.js`；M4 云校准经同一 `assess(stats, band)` 接口替换 |
| 数据通路 | MVP 软件模拟 + 内存直连（不落档） | 设计文档 §9；S1 起换见证链落档（届时只换 runtime 持久化实现） |
| M4/M5/M6 | 🔶 M4/M5 契约层+骨架已落地（见 §3）；M6 已完成 | M4 依赖云对比池（已抽象契约，P4 展示层待做）；M5 依赖 C6 蓝牙链路（软件骨架已落地，硬件 bench 待做） |

## 3. 任务清单

| # | 任务 | 负责 | 状态 | 验收标准 |
|---|---|---|---|---|
| M0 | **骨架**：沿用番茄钟状态机，接口中立化，抽出 session / break / output_mark schema | WorkBuddy | ✅ **已完成（2026-10-20）** | `core/schema.js` 定稿三 schema；`core/session-model.js` 纯逻辑（时间注入）；focus 页适配器化且 T1–T10 回归全绿；`core/` 无 `wx.*` |
| M1 | **本地归因**：软件模拟事件源（同 schema）驱动 P0 / P1 | WorkBuddy | ✅ **已完成（2026-10-20）** | `core/mock-source.js` 脚本 + 随机双模式（LCG 确定性）；`core/attribution.js` 来源×次数×时刻 / 恢复 / 同源复发 / 时间线；P1 页上线；端到端测试 A5 绿 |
| M2 | **产出关联**：P2 打勾 todolist / 知识点（效率分子） | WorkBuddy | ✅ **已完成（2026-10-20）** | `core/output.js` 锚点格式/去重/往返；P2 页保存落 live 或最近归档；markOutput 三目标测试绿 |
| M3 | **本地 ABC**：P3 本地算 A/B/C + 薄弱点 + 休息提醒 | WorkBuddy | ✅ **已完成（2026-10-20）** | `core/efficiency.js` 锚点聚合 + `assess(stats, band)` 云兼容接口；分档边界 E2 绿；P3 页只给 A/B/C（E6 断言无百分比/排名措辞） |
| M4 | **联网对比**：P4 云对比池（同知识点 + 同学段匿名），断网缓存 + 联网对账 | WorkBuddy | 🔶 进行中（契约层 + Web P4 面板已落地） | 阻塞解除法（文档 §8.3 模拟云）：`core/cloud.js` 对比池契约 + 离线 mock 群 + 断网缓存 + 联网对账；`band` 来自 fetchCompare 替换 `DEFAULT_LOCAL_BAND`（云校准）。Web P4 面板已接入（mock 对比池）；真云池部署留接线点（契约不变）；小程序 P4 页按用户指示暂不做 |
| M5 | **接 C6**：蓝牙接硬件，C6 IO→proc 真实传感，双通道切换 | WorkBuddy | 🔶 进行中（软件骨架 + Web 双通道面板已落地） | 阻塞解除法（文档 §8.3 模拟云）：`core/ble-source.js` 把真蓝牙读取抽象为 decode 契约 + reader 占位，双通道切换（mock/ble 互斥，ble 不可用回落 mock）；Web P4 面板已接入切换器演示。真蓝牙链路（thetomatolight 固件）留契约占位（本地无该仓、需硬件 bench）。mock-source 仍作演示/自检工具 |
| M6 | **认知分级落地**：本地端侧小模型 vs 云升级接口统一（云兼容） | WorkBuddy | ✅ **已完成（2026-10-20）** | `core/cognition.js` 统一 `verdict(session)` 接口：EDGE（端侧/离线默认，本地 ABC 暂定带）vs CLOUD（M4 对比池校准带替换本地带，同 assess 签名）；无云/无基准时回落本地带（离线模拟云，认知不中断）。零 wx.* / 零网络调用 |
| M7 | **传感器通讯层**：统一 SensorSource 契约 + 三端(小程序/PC/ESP32)模拟流程跑通 | WorkBuddy | ✅ **已完成（2026-10-20）** | `core/sensor-source.js`（统一契约 + createManualSource 手动注入源，零 wx./零网络）+ `core/esp32-habit.js`（createEsp32HabitSource 原生 IO 模拟占位 + createEsp32HabitRecorder 仅本地习惯记录裁剪流水线，不接 P1 归因/P3 效率/P4 云对比）；Web 测试台新增 P5 ESP32 习惯记录(模拟)面板。对齐设计 doc §4 双输入通道 + §7 ESP32 任务模型 + §8.1 四角色 |
| S1 | **见证链本地落档**：归因事件先封印(append-only + 链式哈希) → 本地落档 → 前端只读；断网本我连续、联网对账 | WorkBuddy | 🔶 **代码完成（2026-10-20，待提交授权）** | `core/witness-store.js`（存储后端注入 + seal/all/verify/reset + 链式 FNV-1a 哈希篡改检测；明确标注为本地防篡改链，不宣称防伪造/防劫持）+ `core/session-runtime.js`（attachStorage bootstrap 重载 + finish 封印 + markOutput 链尾重写；reset 清工作态保留历史、clearHistory 清链）；`web/app.js` 注入 localStorage 后端；`tests/test_witness_store.js`（6/6）。页面/schema 不动。对齐设计 doc §9 |
| M8 | **PC 侧 proc 进程**：`pc/proc-daemon.js`（常驻 daemon + transport 可插拔 serial/wifi/ble/mock-replay）+ 每 proc 一个 child_process + 每 proc 独立封印 + 本地 WS/SSE；web P5 升级「PC proc 进程面板」 | WorkBuddy | 🔶 **S-A+S-B+S-C+S-D(软件半) 完成（2026-10-21 时点 191/191；2026-12-14 归档后现行 179/179）；S-D 硬件 bench 阻塞** | 依据主仓 `doc/D60-番茄灯PC侧proc进程与双proc架构.md`（用户拍板：路线 1 逻辑双读 / child_process / 本仓 `pc/` / 术语 PID→proc）。**S-A 已交付**：`core/proc-model.js`（PROC_REGISTRY v1 五 proc 冻结注册表 + 封套 {proc_id,seq,source,t,duration_s,recover_s,ts_device,trust} + `normalizeProcEvent` 白名单防御含防串台 + `wrapEvent` 派生 + `createProc` 生命周期 start/stop/at 预约/自动编号 + `createAtScheduler`）；`core/esp32-habit.js` 封套化（产出即封套，recorder 落 proc_id，兼容旧 schema）；`tests/test_proc_model.js` 41/41（含双消费同源对拍 F 组）；bundle 14 模块 + smoke-proc。**S-B 已交付**：`pc/proc-daemon.js`（transport 可插拔 mock-replay 默认零硬件 + serial/wifi/ble 经注入 reader 接入；每 proc 一个 child_process 由 `pc/proc-worker.js` 真实承载，崩溃指数退避重启、os_pid 落日志；每 proc 独立见证链封印 + 主进程 verifier 同源对拍；本地 SSE 只读推送零外部依赖，含 `/status` 返回每 proc 进程态 + `/events` 推送封印条目）+ `tests/test_proc_daemon.js` 53/53。**S-C 已交付**：`web/daemon-client.js`（零依赖浏览器客户端：轮询 `/status` + 订阅 `/events`，注入缺失时退回空客户端 → 自动回落本地模拟）+ `web/app.js` P5 升级「PC proc 进程面板」（连 daemon 显每 proc 运行态/事件数/封印态/os_pid；无 daemon 回落本地 ESP32 习惯模拟其旧 P5 能力）+ `tests/test_web_glue.js` 扩 W7/W8。**S-D 软件半已交付**：`pc/proc-daemon.js` 增 `createStreamTransport`（NDJSON 字节流解码，串口/WiFi/BLE 同一套线协议——逐行 JSON.parse + `normalizeProcEvent` 坏帧丢弃 + 分片重组 + reader 抛错退避重试；缺 reader 抛错）；主仓设计文档 §6.4 固化**线协议契约 + 固件发流参考**（thetomatolight 固件须实现 `emitEnvelope` 按 `JSON.stringify(env)+"\n"` 发流，PC 只读此通道）；test_proc_daemon group J（J1 分片重组/J2 分片双封印/J3 多封套+坏帧丢弃/J4 全 ok/J5 EOF 不完整帧丢弃/J6 reader 抛错退避重试/J7 逐字节喂入重组/J8 缺 reader 抛错）。**S-D 硬件 bench 阻塞（组织约束）**：`thetomatolight` 固件仓本地无副本（云端 `/workspace/` 浅克隆）+ 无硬件，按约束不在此仓改固件；待硬件到手 + 固件按 §6.4 落地后跑 bench 清单（延迟/丢包重连/双封印对拍一致率/trust 章行为）。铁律：PC 只读不写传感线（§8.5）；先封印后上总线（S1）；proc 注册表改表=契约升版禁静默编辑。术语：逻辑 proc=`proc_xxx`，OS 进程号显式 `os_pid` |

## 4. 交互协议

1. **状态唯一来源**：本文件。状态变化必须回写并提交，不得只在对话里说。
2. **验证回报**：任何「跑通/通过」必须附命令与输出摘要（本仓：`node tests/run_all.js` → 49/49）。
3. **回灌纪律**：新增 `.js` / 页面 / 测试须同提交更新本文件与 README。
4. **提交纪律**：禁止 `git add -A` / `git add .` / `git commit -a`；只显式列自己文件；提交前 `git status --short` 逐个确认。
5. **提交规范**：commit message 用中文、`类型: 描述`（feat/fix/docs/chore）。
6. **契约中立**：`core/` 禁 `wx.*`（静态检查 S8 看守）；页面只做适配。Web 版复用 core 时不得引入双向依赖。
7. **ABC 红线**：对外只给 A/B/C 粗档，不给百分比 / 分值 / 排名（新工作法 §6；E6 有断言）。
8. **隐私边界**：归因只存「来源/次数/时刻/恢复」行为痕迹，不存可辨识语音/图像（新工作法 §12）。
9. **讨论即落档**（2026-12-16）：对话里形成的每一条设计判断都必须落进文档，不留在聊天记录里；AI 提出的疑问与它的答案同等重要（疑问指向的是判据没写清的那一处）。落点：结论进 `README` / `apps/README` §10，原理进主仓 `knowledge/`。

## 5. 风险与备忘

- **runtime 单例跨用例残留**：单测 `fresh()` / 用例首行均 `runtime.reset()`；新增测试必须遵守，否则归档串味。
  **reset 语义（2026-10-20 明确）**：`reset()` 清**会话数据**（`_model` / `_sessions` / mock 状态），**不清 `_listeners`**
  （订阅是页面/app.js 长期回调，reset 不是拆订阅）。故订阅型用例须自行 `unsub()`，否则回调会跨用例累积。
- **模拟源基线对齐**：mock 剧本 at_ms 相对「模拟源启动」；focus 开新会话时 `runtime.realignMock()` 重对齐（仅运行中有效）。
- **自动闭合语义**：未标注恢复的打断被下一条打断按间隔闭合（recover_s = 间隔），已测（S5b / A2）——展示层看到的是保守恢复估计，非用户申报值。
- **MVP 不落档**：归档在内存（runtime._sessions），杀小程序即失；S1 起按设计文档换见证链本地落档，页面/schema 不动。
- **微信真机验证缺口**：本仓测试为 node 层逻辑验证（对齐 2026-10-19 结论「小程序侧交互逻辑可在无硬件、无微信开发者工具条件下完整验证」）；页面渲染 / 真机触摸 / 蓝牙待上真机 bench。
- **Web 测试台（2026-10-20 增）**：`web/serve.js` 仅绑 127.0.0.1，防目录穿越已做；bundle 是**生成物**（`web/build.js` 重生成，勿手改）；改 core/ 后必须重跑 `node web/build.js` 再测，否则浏览器跑的是旧内核。
- ~~**Web 胶水层无自动化覆盖（2026-10-20 暴露）**~~ → ✅ **已解决（2026-10-20 续3）**：`createModel` 缺导出正是漏网，
  已把 DOM 垫片沉淀为 `tests/test_web_glue.js`（W1 Core 导出键集 ⊇ app.js 解构键 / W2 DOM 垫片全流程 /
  W3 focus onUnload 用 abort 归档 / W4 静态禁重复 onUnload），纳入 `run_all.js`。W1 已负向验证有牙齿
  （模拟删 `createModel` 导出即报缺失）。

## 6. 完成记录

- **2026-12-19**：**MVP 去协议页、补许可全文（B1/B2）**（Doubao；按用户口径「协议不要，Apache 2.0 授权要」）。
  变更文件：`git mv app/src/main/assets/protocol.html → app/src/hw/assets/protocol.html`；新增 `app/src/main/assets/LICENSE.txt`（仓根 LICENSE 副本）；改 `ProtocolActivity.kt`（两用途：协议 WebView / 许可 TextView）、`SetupActivity.kt`（协议按钮仅 hw + 许可按钮两 flavor 都有）；`doc/🟠-decision/17`（B1/B2 转 ✅、§1 体积口径）、`doc/README.md`、`html/README.md`、`html/CHANGELOG.md`、该目录 `README.md`、本文件。
  **验收**：`apkanalyzer files list` 确认 mvp 包 `assets/` 只有 `LICENSE.txt`；uiautomator dump 确认 mvp 设置页无协议按钮；点许可 → 正常渲染 Apache 2.0 全文。体积 mvp **90,577 B** / hw **104,959 B**。

- **2026-12-19**：**线 A P0 安卓 MVP 优化（A1 熄屏降频 / A2 崩溃日志 / A3 渲染看门狗 / A4 通知快捷键）落码并上机**（Doubao；与并行线 B 端口改动合并、同一版本 v0.2.1）。
  变更文件：`html/android/tomato-light/app/src/main/java/.../` 新增 `CrashLog.kt`、`TomatoApp.kt`，改 `OverlayService.kt`/`LightView.kt`/`SetupActivity.kt`、`AndroidManifest.xml`（`android:name=".TomatoApp"`）、`build.gradle.kts`（0.2.1 / 6），新增 `res/drawable/ic_pause.xml`/`ic_play.xml`/`ic_stop.xml`；`doc/🟠-decision/17-…进度表.md`（§1 全表按合并后实测重写 + 新增 §2.5 落地记录 + §5 Q3 进展）、`doc/README.md`、`html/README.md`、`html/CHANGELOG.md`、该目录 `README.md`、仓根 `README.md`、本文件。
  **验收**：MVP 亮屏 30s CPU 590 jiffies → 熄屏 0 jiffies；`am crash` 后 `crash-20261219-094350.txt` 793 B 落盘且设置页出现「诊断日志（崩溃 1 次）」，`START_STICKY` 让灯自恢复续走计时；通知展开可见「继续」「收灯」，点继续 `专注已暂停 · 24:29` → `专注中 · 24:20`。**A3 只验代码路径，未做假异常注入。**
  体积：MVP **89,523 B（87.4 KB）** / hw **99,923 B（97.6 KB）**，v0.2.0 的 73.1 KB 口径作废（B1 瘦身未做）；踩坑记录：`kotlin.io`/`kotlin.collections` 扩展族会整族进 dex（+2.7 KB），已写进 `CrashLog.kt` 文件头当纪律。

- **2026-12-19**：**线 B 手机侧最小闭环 A1+A2+A3+A6 落码（hw flavor）**（WorkBuddy；在 master、保留工作区既有线 A P0 改动直接叠加）。
  变更文件：`html/android/tomato-light/app/src/main/java/.../` 新增 `LampStatus.kt`、改 `OverlayService.kt`/`LightView.kt`/`SetupActivity.kt`、`AndroidManifest.xml`（INTERNET + networkSecurityConfig）、新增 `res/xml/network_security_config.xml`；`src/hw/java/.../LightPortImpl.kt`（新，真 HTTP）、`src/mvp/java/.../LightPortImpl.kt`（新，no-op 桩）；`doc/🟠-decision/17-…进度表.md`（A1/A2/A3/A6 转 ✅ + §4.1 落地记录）、`doc/README.md`、`html/README.md`、`html/CHANGELOG.md`、该目录 `README.md`、本文件（§0 登记→收工）。
  **交付**：A1 手填 IP 发 SET_MODE（1.5s 超时、最多重试 2 次同 id）、A2 `/ping` 能力协商（无 caps 退 v1 最小集、不误判仅计时）、A3 自限 1 条/秒 + 同 mode 合并 + 4xx 不重试、A6 超时标离线 60s 后重试 + 重连补发 + 小点降级。端口双 flavor 编译隔离（javap 确认 mvp 桩无 `java.net.*`）；100ms 主循环零网络。
  **Q3 平台偏差**：Android `<domain>` 对 IP 只能精确匹配，无法网段放行手填 IP → XML `base-config` 整体放行明文 + `normalize()` IPv4 私网校验兜底（公网一律拒绝），升 targetSdk 36 需补本地网络权限。
  **验收**：`gradle assembleHwDebug assembleMvpDebug` BUILD SUCCESSFUL（70 tasks）；编译期修双 companion object 冲突与 4xx 走 inputStream 抛异常两处真 bug；协议字段逐项核对固件 `strstr` 解析器。**未验证**（无硬件/无 AVD）：灯真亮（依赖固件 v2.1.0 + 灯珠对版）、连点 10 次灯侧表现、拔电 60s 端到端补发。详见 `doc/🟠-decision/17` §4.1。

- **2026-12-18**：**README 增补「节律评估（RhythmPort / AdvicePort）」规约节**（Doubao，纯文档，未动代码）。
  变更文件：`README.md`（新增一节）、本文件（§0 登记→收工）。
  入档三项拍板：① 入口只抽象为模块接口，一期只收光照/温度/番茄行为，不采睡眠；来源不绑载体，带 `source`+`quality`；
  ② 环境真实性当前不预设谁更可信，需补信息 + 真机对照测试，列「验证项（未完成）」表，未验证前结论只作假设；
  ③ 出口只给建议（`AdvicePort` 无 `actuate()`），自动调整走独立用户许可链路。
  同时明确：节气只作先验不替代实测、只做相关不出因果、对外仍守 A/B/C 粗档，端口层沿 `method-ports.js` 拒收硬件字段。

- **2026-10-20**：**M0–M3 全部完成**（WorkBuddy，小程序构架改造轮）。
  交付：`core/` 七模块（schema / session-model / session-runtime / attribution / mock-source / output / efficiency）；
  P1 归因面板、P2 产出关联、P3 效率面板三新页；focus 页适配器重构（T1–T10 回归不变）；
  index 页新工作法入口；`tests/run_all.js` 汇总 **49/49 全绿**（focus 10 + schema 15 + attribution 8 + output 8 + efficiency 8）。
  关键决策：① 契约中立——core 零 wx.*，小程序/Web/测试三方同 schema（S8 静态检查看守）；
  ② ABC 云兼容——`assess(stats, band)` band 注入，本地暂定带 A≤1.0 < B≤3.0 < C（avg_breaks_per_round），
  M4 云校准只换带不换接口；③ 产出落点——live 优先、无 live 落最近归档（focus 全屏沉浸，打勾多在会话后）。
  **已提交推送：`1c1b911`（bc0ef9e..1c1b911，39 文件，+3878/-55）。**
- **2026-10-20**：**Web 本地测试台建成**（WorkBuddy，同轮）。
  交付：`web/build.js`（core/ → UMD bundle，Node 端 smoke 自检：focus→打断→break→idle→产出→ABC=A）、
  `web/serve.js`（零依赖静态服务器，绑 127.0.0.1 + 防目录穿越）、
  `web/index.html + app.js + style.css`（P0–P3 全流程 + 加速时钟 1x/60x/600x + 模拟源开关 + 重置）。
  验证：bundle 7 模块 built + smoke ok；`tests/run_all.js` 仍 49/49；服务器四资源 200；
  app.js↔index.html ID 引用静态检查全过。**不双轨证据**：bundle 由 core/ 生成，浏览器与小程序同一份逻辑。
  **已提交推送：`1c1b911`（同 M0–M3 提交）；`web/core.bundle.js` 为生成物已入 .gitignore。**

- **2026-10-20（续）**：**修复 M0–M3 上线后 UI bug（行业规则回归）**。
  触发：用户 Web 本地测试台实测「开始专注会话」按钮无反应 + 逻辑顺序异常。
  根因（已定位并修复）：
  ① **致命**：`web/app.js` 调 `runtime.createModel(...)`，但 `createModel` 是 `session-runtime` 的独立导出、
     未被 bundle 暴露到 `Core` → 点击即抛 `runtime.createModel is not a function`，会话起不来、P0–P3 全链路瘫痪。
     修复：`web/build.js` 在 `Core` 返回值补 `createModel`；`web/app.js` 解构并使用之。
  ② **逻辑顺序（Web）**：新会话开始未重置 P2 产出工作清单，导致上一会话的待保存项串入新会话；已修复 `startSession` 内重置。
  ③ **按钮不响应（Web）**：P2 待办仅复选框/删除带 `data-id`，点文字不触发勾选；已给文字 span 补 `data-id`。
  ④ **生命周期（小程序，违反微信行业规则）**：四个新页面只 `onHide` 退订、缺 `onUnload` 清理。
     - `attribution` 销毁后其注册的模拟源控制器/定时器仍向 runtime 注入事件（僵尸源污染后续会话）→ 补 `onUnload` 退订 + `stopMock` + 解注册控制器。
     - `output` 每次 `onShow` 用 `target.output_mark` 覆盖 `this._list`，离开再回丢失未保存勾选 → 改为仅目标会话切换时重载（保留进行中编辑）。
     - `focus` 中途返回不归档，runtime 单例残留「永远进行中」僵尸会话污染归因/效率 → 补 `onUnload` 静默归档（不再 navigateBack）。
     - `efficiency` 补 `onUnload` 退订（一致性）。
  验证：`node --check` 六文件语法全过；`tests/run_all.js` 仍 **49/49**；新增 DOM 垫片复跑 `app.js` 全流程（start→touch→recover→mock→add→save→toggle→reset）零异常（垫片为临时排查件，已删）。
  **未提交/未推送（待用户授权）**。

- **2026-10-20（续2）**：**Web 前端二轮排查——「按钮后无反应」根因定位 + 4 处修复**。
  用户实测反馈：Web 测试台点按钮后无反应 / 逻辑不对。本轮用 DOM 垫片在 Node 里真实加载 `web/app.js` 逐个触发按钮，定位并修复：
  ① **致命（真·无反应根因）**：`runtime.reset()` 清掉 `_listeners` 数组 → 用户点过「重置」后，再 start 跑完会话归档时 `finish()` 虽然执行但 `_emit()` 无人听，P1/P2/P3 静默卡死（P1 停在「当前会话（进行中）」实际已归档，P3 不出 ABC）。
     修复：`core/session-runtime.js` reset 不再清 `_listeners`（订阅是页面/app.js 的长期回调，reset 语义是清会话数据不是拆订阅）。
  ② **脏态**：reset 停了 mock 但没把 `mockRunning` 置 false、也没清 `_mockStart` → 下次 startMock 判定错乱。修复：reset 里一并清。
  ③ **重复 start 静默丢会话**：会话进行中再点「开始专注」会直接覆盖 model、旧会话不归档不提示。修复：`web/app.js` startSession 开头 `if (model) return;`（要重开先点重置）。
  ④ **UX 困惑**：会话进行中 P3 一直显示「暂无数据」让人以为坏了。修复：renderP3 加 liveTip「当前会话进行中——跑完归档后此处出 A/B/C」；并防御 `grade===null` 时徽章不再渲染字面量 "null"（改渲染 "—"）。
  验证：`node web/build.js`（7 modules + smoke ok）；`node tests/run_all.js` 仍 **49/49**；DOM 垫片复跑 13 步（start→touch→recover→add→toggle→anchor→save→mock 开关→reset→再 start→归档）全 OK，硬断言 reset 后归档 P1 切「最近归档会话」、P3 出现 abc-row。
  服务器：`node web/serve.js 8080` → http://127.0.0.1:8080/ （已 200）。
  **未提交/未推送（待用户授权）**。

- **2026-10-20（续3）**：**硬伤 A（focus 中途返回不归档）+ 覆盖缺口（外壳层零回归）修复**（WorkBuddy）。
  触发：审评发现「续④」声称修的 focus 中途返回归档**并未修到**——`focus.js` onUnload 调 `this.model.enterIdle()`，
  但 `enterIdle()` 前置 `if (state !== BREAK) return null`（`core/session-model.js`）→ **focus 态中途返回返回 null、不归档**，
  僵尸会话依旧残留；只有 break 态中途返回才生效。**目标未达成，属硬伤不是小瑕疵。**
  修复内容：
  ① `core/session-model.js` 新增 `abort()`：非 idle 强制收尾、**不计 rounds**、打 `aborted:true` 标记、回填 `end/duration_s`；
     与 `enterIdle` 分工——`enterIdle` 只认 BREAK（正常收尾，rounds 已在 `enterBreak` 计过），
     `abort` 认 FOCUS/BREAK 任意非 idle（中断）。**不可用 `enterBreak()` 兜底**（会误 +1 rounds）。
  ② `core/schema.js` `createSession` 增 `aborted: false` 字段（S1c 只断言列出字段，安全）。
  ③ `pages/focus/focus.js` onUnload 改调 `this.model.abort()`；并**删除重复的 `onUnload` 定义**
     （原 L190 旧 onUnload 与 L207 新 onUnload 同对象字面量重复键，后者覆盖前者、L190 成死代码）。
  ④ **覆盖缺口**：新增 `tests/test_web_glue.js` 把 DOM 垫片沉淀为回归（W1 Core 导出键集 ⊇ app.js 解构键 /
     W2 DOM 垫片全流程 start→touch→recover→add→save→reset→再 start / W3 focus onUnload 用 abort 归档 /
     W4 静态禁重复 onUnload），纳入 `run_all.js`。
  ⑤ `tests/test_schema.js` 增 S7b（reset 不清订阅）+ S9a–S9d（abort 四象限：focus 中断 / break 中断不重复计 rounds /
     idle 不重复归档 / runtime.finish 归档可见）。
  ⑥ TASKS §5 补 reset 语义说明、§2 基线 49/49→**58/58**。
  验证：`node tests/run_all.js` = **58/58 全绿**（focus 10 + schema 20 + attribution 8 + output 8 + efficiency 8 + web_glue 4）；
  `node web/build.js` = 7 modules + smoke ok；**W1 负向验证有牙齿**（内存模拟删 `createModel` 导出即报缺失键）。
  **未提交/未推送（待用户授权）**。

- **2026-10-20（续4）**：**M4 解除阻塞——联网对比池契约 + 离线 mock 骨架**（WorkBuddy）。
  触发：用户指令"先解决阻塞的问题，先开番茄灯 M4~M6"。M4 原阻塞 = 云侧对比池未部署。
  解除法（设计文档 §8.3「模拟云」）：把"真实云池"抽象为同一契约（`core/cloud.js`），
  离线时用本地匿名聚合顶替群体，联网后换真实校准带，外部依赖降级为"接线点"。
  交付：`core/cloud.js`（CloudMode + createCloud；submitLocal / fetchCompare / reconcile + pending 断网缓存；
  `band` 来自 fetchCompare 替换 `efficiency.assess` 的 `DEFAULT_LOCAL_BAND` 实现云校准；
  零 wx.* / 零网络调用，真通信在 pages/ 适配层）+ `tests/test_cloud.js`（7 项：C1 离线入缓存 /
  C2 在线并入 baseline / C3 无基准 / C4 校准带 / C5 reconcile 冲刷 / C6 云校准改判档 / C7 非法模式抛错）
  + 接入 `run_all.js`。
  验证：`node tests/run_all.js` = **65/65 全绿**（原 58 + cloud 7）；`node --check` 全过；
  `grep -E "wx\.[a-zA-Z]"` core 零真调用（中立性守住）。
  待做（同一 M4 内）：P4 小程序页 + Web 测试台 P4 面板（展示层，复用同一 cloud 契约）；
  真云池部署（bizflow 或独立服务）待用户拍板，契约不变即可替换。
  **已提交（待用户授权推送）。**
- **2026-10-20（续5）**：**M4~M6 解除阻塞——对比池契约 / 蓝牙源骨架 / 认知接口统一**（WorkBuddy）。
  触发：用户指令"先解决阻塞的问题，先开番茄灯 M4~M6"。M4 依赖云对比池、M5 依赖 C6 蓝牙链路、M6 依赖认知接口统一，三处均以"文档 §8.3 模拟云"法解除：把外部依赖（真云/真硬件/真云升级）抽象为**契约 + 本地 mock 骨架**，零真实依赖即可本地验证；真云池部署 / 硬件蓝牙 bench 留作接线点（契约不变即可替换）。
  交付：
  ① `core/ble-source.js`（M5）：`createBleSource` + `defaultDecodeFrame`（sensor+event → BREAK_SOURCES 帧解码契约，未知帧丢弃不污染归因）+ `createPendingReader`（硬件未布置占位，start 报 'hardware_not_provisioned'）+ `createChannelSwitch`（mock/ble 双通道**互斥**，ble 不可用**回落 mock**，页面只接一个 start/stop 与 runtime.setMockController 同签名）；零 wx.* / 零网络调用。
  ② `core/cognition.js`（M6）：`createCognition` 统一 `verdict(session)` 接口——EDGE（端侧/离线默认，本地 ABC 暂定带）vs CLOUD（M4 对比池校准带替换本地带，同 `efficiency.assess` 签名）；无云/无基准时**回落本地带**（离线模拟云，认知不中断）；零 wx.* / 零网络调用。
  ③ `tests/test_ble_source.js`（7 项：B1 解码映射 / B2 未知帧丢弃 / B3 同 schema 发射 / B4 占位 reader 未就绪 / B5 已布置 reader 流出 / B6 默认 mock + BLE 回落 / B7 BLE 运行+切回 mock 互斥）+ `tests/test_cognition.js`（7 项：N1 EDGE 零云裁定 / N2 与本地口径一致 / N3 云带改判档 / N4 无云降级 / N5 无基准降级 / N6 非法模式 / N7 先过中间离线优先）。
  ④ `tests/run_all.js` 接入两套件；`web/build.js` 把 cloud/ble-source/cognition 纳入 bundle 并扩展 smoke（EDGE 认知 verdict 验证）。
  验证：`node tests/run_all.js` = **79/79 全绿**（原 65 + ble_source 7 + cognition 7）；`node web/build.js` = 10 modules + smoke ok（focus→…→ABC=A，认知 EDGE=A）；`node --check` 全过；`grep -E "wx\.[a-zA-Z]"` core 零真调用（中立性守住）。
  待做（同一轮次外，独立任务）：P4 小程序页 + Web P4 面板（展示层，复用 cloud 契约）；真云池部署（bizflow 或独立服务）；硬件蓝牙 bench（thetomatolight 固件，本仓只到适配接口 + 双通道切换骨架）。
  **已提交（待用户授权推送）。**
- **2026-10-20（续6）**：**Web 测试台 P4 面板（M4/M5/M6 展示层）**（WorkBuddy）。
  触发：用户指令"处理web页面"（小程序专属页面先不做；真云池等云端再做；硬件能模拟先模拟占位）；最后跑 BLE 套件验证。
  交付：`web/index.html` + `web/app.js` 新增 P4 卡片三区——① 认知分级（Core.createCognition：EDGE 端侧/离线 vs CLOUD 云升级切换，verdict 同形状）；② 联网对比（Core.createCloud mock：提交本会话 + 拉取同学段匿名 ABC 校准带 / 断网缓存 pending / 模拟联网对账）；③ 双通道切换（Core.createChannelSwitch：BLE 无硬件→回落 mock，展示 channel/bleState/fellBack；可"用切换器接管事件源"使事件经双通道流入）。云用 mock 对比池、硬件用占位回落 mock，均不触真云/真硬件；真云池部署与蓝牙 bench 留后续接线点。
  验证：`node --check web/app.js` 通过；P4 DOM id 在 index.html 全定义；DOM 垫片烟雾加载 app.js + 触发全部 P4 按钮无异常；`node tests/run_all.js` 仍 **79/79 全绿**（含 test_ble_source 7/7 双通道切换、test_cognition 7/7 认知接口——即"测试蓝牙"验证通过）；`node web/build.js` 10 modules + smoke ok。
  **已提交（待用户授权推送）。**
- **2026-10-20（续7）**：**S1 见证链本地落档**（WorkBuddy）。用户从「M4/M5 真集成被硬件/云阻塞」中选 S1。
  触发：用户指令「检查下一步工作」后选 S1（MVP 不落档是 §5 已知风险；纯软件、无硬件/云依赖）。
  交付：
  ① `core/witness-store.js`（新）：`createWitnessStore({storage,hash})` 存储后端注入（{getItem,setItem}，wx/localStorage/内存同逻辑，零 wx.*）；
     `seal(record)` 计算 prev_hash（首条 GENESIS）链式追加；`all()`/`verify()`（重算 hash + 核 prev_hash，篡改定位 brokenAt）/`reset()`；
     `updateTail(record)` 重写链尾（markOutput 补打产出用，链仍连续）。哈希默认 FNV-1a 32 位，**明确标注本地防篡改链，不宣称防伪造/防劫持**（对齐红线）。
  ② `core/session-runtime.js`：`attachStorage(storage)` 创建链并 bootstrap 把已封印记录载入 `_sessions` 镜像；`finish` 时先 `seal` 进链再 push；
     `markOutput` 命中已归档 last 时 `updateTail`；`reset()` 清工作态但**保留历史链**；新增 `clearHistory()` 清链（测试/显式清历史）；`detachStorage()`。
     页面/schema 不动，向后兼容（无后端 finish 不抛错）。
  ③ `web/app.js` 注入 `makeLocalStorageBackend()` → `runtime.attachStorage(...)`（仅浏览器环境，node 不加载故安全）。
  ④ `tests/test_witness_store.js`（6 项：A 链连续/seq/prev_hash · B 篡改检测首/末条断裂索引 · C finish→封印→重启 bootstrap 重载 · D reset 清空 · E markOutput 链尾重写仍连续+重载后 output_mark 在 · F 无后端 finish 向后兼容）纳入 `run_all.js`。
  ⑤ `web/build.js` 加 witness-store 模块（13）+ 导出 createWitnessStore + `smoke-s1`（seal/all/verify/reset + runtime bootstrap 重载）。
  验证：`node tests/run_all.js` = **93/93 全绿**（11 套，原 87 + witness_store 6；web_glue 4/4 守住 bundle↔app.js 键对拍）；`node web/build.js` 13 modules + smoke-s1 ok；`node --check web/app.js` 过。
  **待提交（须用户授权）；README/TASKS 回灌本轮已完成。**
- 附注：续4/续5/续6（M4~M6 契约 + 骨架 + Web P4 面板）已于 `954e2f7` 推送、M7 已于 `fe4b49e` 推送——此前「待用户授权推送」标注均已兑现。
- **2026-10-20（续8）**：**扩展 Web 测试台回归——P4/P5 面板 DOM 回归**（WorkBuddy）。
  触发：用户指令「推送，并开始下一个任务 扩展 Web 测试台回归」（S1 之后）。
  背景：W1–W4 只覆盖 P0–P3 + focus onUnload；P4（认知分级 / 云对比 / BLE 双通道）与 P5（ESP32 习惯）面板的「按钮 → core 调用 → 渲染」接线是盲区——正是「按钮无反应」类 bug 滋生地（W1 bundle 失配、P4/P5 接线历史上两度踩坑）。
  交付：`tests/test_web_glue.js` 增补——
    ① bootApp 垫片增强：加 clearInterval 跟踪 + `liveCount()`（P5 启停防定时器泄漏断言）。
    ② W5 P4 面板：造一次「已完成 + 带知识点」会话 → 断言 btn-cog-edge/cloud 把对应认知模式渲染进 p4-cog、btn-cloud-submit 使锚点「一元二次方程求根」入 p4-cloud、seed/reconcile 不抛错、btn-ble-toggle 通道 mock↔ble 翻转、btn-ble-adopt 后 runtime.mockRunning=true。
    ③ W6 P5 面板：初始「尚无习惯记录」→ btn-esp32-focus 渲染 focus_start → btn-esp32-manual 渲染「持续 4s」→ btn-esp32-start 注册定时器（liveCount↑）、btn-esp32-stop 清除（liveCount 复原，无泄漏）。
  验证：`node tests/test_web_glue.js` = **6/6**（原 4 + W5/W6）；`node tests/run_all.js` = **95/95 全绿**（11 套）。仅改测试、未动产品代码——回归即证明现有 P4/P5 接线可用。
  **待提交（须用户授权）。**

- **2026-10-21**：**M8 PC 侧 proc 进程（S-A~S-D 软件半）**（WorkBuddy）。
  触发：用户需求「硬件传感器同时被 PC 与 ESP32 读取，PC 需独立 proc 进程，PID 进程形式双方认可」→ 提炼路线 1 逻辑双读 + 术语裁定 PID→proc。
  交付：
  ① `core/proc-model.js`（S-A）：PROC_REGISTRY v1 五 proc 冻结注册表 + 封套 {proc_id,seq,source,t,duration_s,recover_s,ts_device,trust} + `normalizeProcEvent` 白名单防御（含防串台）+ `wrapEvent` 派生 + `createProc` 生命周期/at 预约/自动编号；`tests/test_proc_model.js` 41 项。
  ② `pc/proc-daemon.js` + `pc/proc-worker.js`（S-B）：常驻守护 + transport 可插拔（mock-replay 默认零硬件 + 串口/WiFi/BLE NDJSON 字节流解码）+ 每 proc 一个 child_process（崩溃指数退避重启、os_pid 落日志）+ 每 proc 独立见证链封印 + 主进程 verifier 同源对拍 + 本地 SSE（`/status` + `/events`）；`tests/test_proc_daemon.js` 53 项。
  ③ `web/daemon-client.js` + `web/app.js` P5（S-C）：PC proc 进程面板（连 daemon 显每 proc 进程态/事件数/封印态/os_pid；无 daemon 回落本地 ESP32 习惯模拟）；`tests/test_web_glue.js` 扩 W7/W8。
  ④ 主仓设计文档 `aicu-ss/doc/D60-番茄灯PC侧proc进程与双proc架构.md` §6.4 线协议（NDJSON）+ 固件发流参考（S-D 软件半）。
  验证：`node tests/run_all.js` = **179/179 全绿**（12 套，原 95 + M8 96；归档后 focus 10 套移除、web_glue 8→6，历史 191 口径失效）；bundle 14 模块；真·child_process 端到端 + 真·HTTP /status 集成冒烟通过。
  提交：`41aa307`（本仓）+ `e5b83fe`（主仓设计文档）。**S-D 硬件 bench 受组织约束阻塞**（无本地固件仓 + 无硬件），线协议与固件发流参考已定稿，待硬件/固件到位直连验证。

- **2026-12-16**：**L 轮 · 一灯多 App 承载层**（豆包AI，apps 层首轮）。
  交付：`core/light.js`（光原语：感知亮度 ↔ 占空比 ↔ 10 bit 电平，gamma 2.2 + 死区；hold/ramp/sine/breathe/blink/step 六类曲线；`toCommand` 冻结下发协议形状）+
  `core/light-mixer.js`（合流：优先级 → 同层取 max → 交叉淡入 → 待机回落 → `trace()` 可追溯）+
  `core/app-presets.js`（12 个 App 声明式预设 + 硬件门槛反查）+ `apps/README.md`（意图与判据）。
  验证：`node tests/run_all.js` = **260/260 全绿**（15 套，W 轮 212 + L 轮 48：light 31 + light_mixer 17）；bundle 18 模块，4 项 smoke 全过。
  关键决策：① 灯定性为**可合成信道**而非排他引脚——引脚排他 ≠ 诉求排他（`03-资源占用` §2.1 的补充，不推翻）；
  ② 合流律取"优先级定层 → 同层 max → 交叉淡入"，**不默认 sum**（上限截断不可逆）；③ 三层的分工写死不许合并：`write-arbiter` 管谁有权写 / `light-mixer` 管怎么合成 / `light` 管多少占空比；
  ④ App 退化成声明式预设，零硬件可跑的 4 个（pomodoro/breathe/sedentary/kids）先作"换皮成立"的证据。
  知识回灌：`aicu-ss/knowledge/H-架构与组织/H21-N请求1执行器的合流与仲裁.md`（新篇，与 B13 构成 1→N / N→1 对偶）。
  遗留：① 占空比可见阈值与 PWM 频率需硬件实测后回填 `apps/README.md` §9；② RGB 色偏标定未做；③ `web/app.js` 尚未接线 mixer 面板（当前只到 core 层）。
  未提交（等用户授权）：本轮文件未 `git add`。
- **2026-12-16**：**L2 轮 · 传感器原始记录与采样时序**（豆包AI，按 `apps/RECORD-SPEC.md` 实施）。
  交付：`core/sensor-record.js`（定长 16 B + 三态 `VALID/INVALID/NOT_MEASURED` + `reason` 枚举 + crc16；**非法组合抛错，不返回降级对象**）+
  `core/record-buffer.js`（缓存域覆盖最旧 / 证据域拒收告警 + `droppedCount`/`gapRanges`/`gapBefore` 丢弃留痕）+
  `core/consent-gate.js`（只认数据主体授权 + `revokeByPhysical()` 独立入口 + 未同意记 `NO_CONSENT`）+
  `core/sample-arbiter.js`（采样窗口与调光窗口统一分配 + `superpose()` 让路钳制 + 每秒暗时长预算）+
  `core/light-mixer.js` 增 **modifiers**（`mul`/`ceil`，先乘后钳，对 idle 生效）+ `core/light.js` 的 `toCommand` 第三参 `modifiers` +
  `apps/RECORD-SPEC.md`（规格：字节布局 / 三态 / 两域 / 同意门 / 窗口 / 包络 / 验收映射）。
  验证：`node tests/run_all.js` = **305/305 全绿**（17 套，较上轮 +45：sensor_record 28 + sample_arbiter 9 + light_mixer 的 F 组 8）；bundle 22 模块，6 项 smoke 全过。
  关键决策：① 无效值**不许占位**——`0`/空/沿用上次值三种写法一律禁止，因为那会把"记录不实"变成"内容不实"（`H25` §2.3）；
  ② 满载策略由**写域**决定，不由"哪个数据珍贵"决定：缓存域覆盖最旧、证据域拒收告警；
  ③ 覆盖必须留痕（三字段 + 单条自带 `gapBefore`），否则下游分不清"空档"与"静默"（`H24` §3.1）；
  ④ 包络求值顺序**先 mul 后 ceil**——先钳再乘等于允许任意值越上限（`RECORD-SPEC` §6）；
  ⑤ 采样窗口与调光窗口必须同源分配，禁止"灯效自己跑、传感器自己采"（`H25` §2.5）。
  知识回灌：`aicu-ss/knowledge/H/H23`（断连续跑）· `H24`（两套账与满载留痕）· `H25`（三主体与"测不到"）。
  遗留：① 判读/告警**不做**（`B19` §4 已定），监护语义归 `watchdog4heart-bt`，域归属待用户拍板；
  ② T9 确定性指纹（年检基线）未实现，`B24` 的"无基线即无年检"仍只是约束；③ 硬件侧三项待实测（PWM 频率、低占空比可见阈值、RGB 色偏）。
- **2026-12-16**：**L3 轮 · 用户改造台与色板层**（豆包AI，按 `apps/CUSTOM-SPEC.md` 实施）。

  交付：`apps/CUSTOM-SPEC.md`（四层改造档 L0–L3 / 三条不可越的线 / 色盲换维度不换色相 / 抬底不抬终止态 / 配置即证据 / 分享三条红线）、`core/palette.js`（20 个语义 role + 5 块色板 normal/deuteranopia/protanopia/tritanopia/monochrome + WCAG 亮度对比 + 显式回落 + `lift()`）、`tests/test_palette.js`（16 项）。

  验证：`node tests/run_all.js` = **473/473 全绿**（23 套，本轮 +37：broadcast 35 + pairing 25 + dual_control +9 -32 旧口径）；`node web/build.js` = **23 模块**，6 项 smoke 全过。

  关键决策：①用户改的是"台本 + 色板 + 页面"，固件与记录格式一行不动；②色盲改造换的是**区分维度**（明度 > 时间 > 位置 > 色相），红绿坍缩下 abort 独占白 + 快闪，靠闪不靠色；③`lift()` 只抬进行中的态，**终止态不抬底**，否则"灯灭 = 结束"这个信号消失；④现有预设 20 个 hex 全部登记成 role，改色板不用改预设一行；⑤色觉色板只覆盖 8 个 CRITICAL 角色，其余**显式回落**默认（`coverage()` 报出）。

  遗留：①L2 沙箱（用户页面 + capability 白名单 + postMessage）未实现，需先定白名单；②`config-snapshot`（配置即证据）只写进规格、未落代码；③声音节奏只定声明形状，设备是否带蜂鸣器未定；④`web/app.js` 仍无色板选择面板。
- **2026-12-16**：**L3 轮补记 · 用户可用的"底层"是协议不是驱动**（豆包AI，讨论即落档）。

  核对现有固件（`fw/Firmware/now/v2.0.0`）后确认：接口早已存在，形态是 JSON-over-HTTP 三端点（`/api/aicu/events`、`/api/aicu/cmd`、`/ping`），合同在 `fw/.vendor/specs/aicu_bus_protocol.h`。故"给不给驱动"的答案是：**给协议头文件（明文、可公开），不给驱动实现，固件只给签名件**。手机侧 SDK（版本协商 + 能力查询）才是真正缺的东西。

  落档 `apps/CUSTOM-SPEC.md` §9（四种形态取舍 + 动词数量才是自由度边界）、§10（体积 0 / 速度 0 / **频率不是 0**，buffer 预算 4096·1024·512·64 B）、§11（**两套协议未合上**：总线协议懂 mode/threshold，`toCommand()` 的 curve 固件全仓 grep 无实现）。

  待办（阻塞 SDK）：①两套动词集选一个当权威，建议把 `curve` 加进 `specs/` 走修宪；②下行限流 ≤ 1 条/秒。'
- **2026-12-16**：**App 宿主落地**（豆包AI，S7 轮）。
  交付：`core/app-host.js`（install 原子替换 / run 单写者仲裁 / tick 逐帧 / abort 盖一切不清空 / feed 七 op + 三档限流 / recordFailure 三次回滚）、
  `web/page-bridge.js`（iframe `allow-scripts`、按 `ev.source` 认人、崩了给"最后已知状态"不白屏）、
  `web/index.html` P6 面板（装载/运行/停止/中断 + 逐帧读数 + trace）、`web/build.js` 补两模块（25 模块 6 smoke）、
  `web/serve.js` 放开 `/apps/` 前缀、`tests/test_app_host.js` 28 项。全仓 **501/501（24 套）**。
  关键决策：① **不复用 `write-arbiter`**——那是跨进程写权（租约 + seq + CAS），宿主内是单进程内存态，一次数值比较就够；
  ② **灯由宿主持有、页面只发意图**，页面崩了灯照跑（`H23` / CUSTOM-SPEC §18.1）；
  ③ `priority` 必须按数值仲裁，字符串比较会让 `active` 永远抢不动 `notice`。
  修两处口径漂移：P0 提示"focus=绿灯"（实为 `#ff6b3d`）、`index.html` footer 的 176/176·13 套（实为 501·24 套）。
  一条踩出来的纪律：**拒绝/失败提示不能写在会被渲染函数覆盖的地方**（`run()` 被拒后紧跟 `renderP6()`，提示被冲成"灯权空闲"）。已写进 `apps/README.md` §13.5。
  浏览器实测证据：preset `感知 33.6% / 占空比 9.1%`、宿主中断归零 + `#ff2d2d` + 1.6s 后自动续上、低优先拒 `E_BUSY`、hybrid iframe 页面自发 `config.get` 并点按钮改灯。
  提交：见 `git log`（未 push，按纪律等用户授权）。
- **2026-12-16**：**错误目录与错误通道落码**（豆包AI，S8 轮，接 S7）。
  交付：`core/err-catalog.js`（26 条码五段 + `evaluate` 三档求值 + `audit` 自检）、
  `core/err-channel.js`（先封印后发送 / 去重窗口 / FATAL 独立队列 / `drain`-`ack`-`retry` / 下行 `ref_uid` + nonce / CORRECT 待决）、
  `tests/test_err_channel.js` 31 项、`web/build.js` 补两模块（27 模块 6 smoke）。全仓 **532/532（25 套）**。
  关键决策：① **账本坏了，通道要能绕过账本喊**（`onDirect`），否则 `ledger-unavailable` 被"先落账本"卡死；
  ② **FATAL 独立容量**，普通区满丢最旧留痕、FATAL 满宁可超容量（B38 N9）；
  ③ **`drain` 只标记、`ack` 才移除**——第一版"取走就删"在网络失败时是静默丢失；
  ④ `slot-busy`/`ttl-timeout`/`app-preempted`/`app-rate-dropped` 判 INFO（预期拒绝不是故障，进上行会淹掉真错误）。
  `ctx_hash` 明确**不是密码学摘要**（16 字节稳定指纹 + 版本字节），要抗碰撞换固件侧 SHA-256。
  新增错误只改 catalog 一行 + 一个谓词 + 一条测试，不改 `dual-control.js`（08 §5 T6）。
  08 号文档状态由「规约（未落码）」改为「已落码 v1.1」，并补 §1.1 落码时定下的四条。
- **2026-12-16**：**CUSTOM-SPEC §20 三问拍板并落码**（豆包AI，S9 轮）。
  ① `sensor.read` 默认给（声明一条即得非红档全部类型）；② 生理数据红档 `hr/spo2/bp/ecg` 只有签名 App 可读，
  基名不覆盖 + 点名即整份拒收（`E_CAP`）+ `trust` 只认 `user`/`signed`；③ 声音三通道字段暂不加，但演进路径定死
  （可选字段 + 缺省 `'buzzer'` + `schemaVersion` 升 2，前提是校验器对未知顶层字段不报错）。
  顺手修：`MERR` 缺 `CAP` 导致 `checkCaps` 长期产出 `code: undefined`，而测试两边同为 undefined 恒真、把 bug 藏住 →
  补 `MERR.CAP='E_CAP'` + 加 M16「码表每个值必须是非空字符串」。`test_app_manifest.js` 24→29，全仓 **537/537（25 套）**。
- **2026-12-16**：**信任根落码**（豆包AI，S10 轮，接 S9）。`core/app-trust.js`：`AICUPKG` 包布局（文件按 utf8 字节序排序，
  签名覆盖整包减签名段）+ 真 ECDSA P-256 验签 + 两级信任（claimed 只提示 / verified 才授权 / effective≡verified）。
  宿主 `install(manifest, {trust})` 成红档唯一入口：要红档未验→整份拒收，自称 signed 未验→装得上但给 `E_TRUST` 告警 +
  `install.trust-downgraded` 留痕。`tests/test_app_trust.js` 20 项（真验签，非 mock）+ 宿主 5 项闸门断言，
  全仓 **562/562（26 套）**；错误表加 `app-trust-downgraded`（27 条）。
  关键：① 签字节流不签对象（`stableStringify` 在这里是反的）；② **验签不进浏览器 bundle**（同步 node:crypto + 不能让被验方自证），
  已从 MODULES 移除；③ 红档在 install 再核一次，因为它是公开入口。
  天花板：物理接触=可改白名单，本地方案不防拆机——已写进 CUSTOM-SPEC §21.6。
  固件侧待硬件，接口与 keyring 结构已固定，ABI 不动。
- **2026-12-16**：**文档治理 + 改造台信任级别可见**（豆包AI，S11 轮）。
  新增 `doc/待决事项一览.md`：按阻塞类型重排全部未决项（🧩 软件可做 S1–S7 / 🔌 待硬件 H1–H6 / 已闭环），
  维护约定写明「拍板项不落文档、逐轮对话处理」。三处 `待拍板` 节加分类指针。修 `doc/README.md` 的 08 行过时声明
  （"待建" → 已落码 27 码 + 31 项）。修 `05` §10/§344 的 `fw/.../` 省略号占位路径为真实路径
  `fw/Firmware/now/v2.0.0/c6/*`，检查器 15→**11 项**。软件侧：P6 列表加 `未签名/已签名` 标签（`renderP6`）+
  界面说明「本页装载一律未签名，浏览器不做验签」；浏览器实测通过（两份样例显示未签名，trace 记 trust=user）。
- **2026-12-16**：**文档检查器清账 13→3 项**（豆包AI，S11 续）。修 10 处实错：省略号占位路径 4、路径缺前缀 5、
  一个路径塞两文件名 1（`sim/sha256.c/h`，两文件均真实存在）；`02-模拟器说明书.md` 的「179 断言分布」整表按实测
  重写为 **26 套件 / 562 断言**（旧表 12 套件 / 179，逐套件数字全错）。剩 3 项（DHT11/DHT22 术语歧义、两组并列数字）
  判读写进 `doc/待决事项一览.md` §4，不改文档——检查器价值是报告不是清零。
- **2026-12-16**：**S1+S2 覆盖层与配置留痕落码**（豆包AI，S12 轮）。
  `core/config-layers.js`（20 项）：`SEALED` 清单在编辑入口挡语义/授权字段（含子树写法）、`diffOf` 单条 diff、
  `editsToDiffs` 净变化、`resolveAll` 全量合流 + 出处、`createEditLog` 带 layer+seq（被拒不占号）。
  `core/config-snapshot.js`（16 项）：`record()` 先落账本再返回 ok（账本挂了就 `ledger-unavailable`，编辑不生效）、
  `session` 层明确拒收、`verifyChain()` 查 prevHash + 内容摘要 + **seq 连续**、`current()` 从留痕重放、
  容量 512 丢最旧并给链首打 `chainTruncated`。全仓 **598/598（28 套）**，bundle 29 模块。
  四个坑：① `priority` 两套表示法（名字 vs 数值），名字进 `Math.max` 得 NaN → 单独分支先比数值再转名字，
  断言也得断名字不是断 50；② `diffOf` 必须按值比数组，否则 `diffOf(x,x)` 非空；③ `chainOf()` 返回新数组
  push 完就丢（R 全过、C/P/L 全挂，暴露"只测返回值"盲区）；④ `history()` 返回副本 → `verifyChain()` 抽成导出函数
  （固件侧验的必须是读回来那份，不是内存缓存）。
  口径纠正：§16「生效但留痕」= 不因改得更松而拒绝，**不是**"先生效有空再记"；留痕是生效前提，与「先封印后发送」同构。
- **2026-12-16（同日续）**：**覆盖层接进宿主**。`install(manifest, {layers})` 装载即合流，存 `app.effective`，
  新增 `configOf(id)`，`run()` 改读 `effective` 不再直接读 `manifest`。宿主 33→**37 项**（G6 无覆盖层同值 /
  G7 改更松仍取严且有 sources / G8 写 id 不拒装但报 `E_SEALED` / G9 run 读 effective 真能改到灯），
  config_layers 20→**21 项**（M7 嵌套与点路径等价），全仓 **603/603**。
  **接线当场炸出真 bug**：`mergeLayer` 是叶子级函数，`resolveAll` 只遍历顶层键 → path='phases' 命中兜底
  `return b`，整个 phases 被替换、curve 丢了，`run()` 报"没有可执行的曲线"。修法 `leafPaths` 展开到叶子；
  且必须同时认嵌套对象（表单产出）与点路径（编辑日志产出），否则"界面上改"和"从日志重放"得到两种灯。
  数组不展开整体替换（按下标合流会把"三段曲线改第二段"变成"只留第二段"）。
- **2026-12-16（同日续二）**：**S5 空闲窗口落码**。`core/idle-window.js`（11 项：静默段识别 4 / 借位计划 5 / 不变量 2），
  宿主 `planAgainstCurrent` / `idleSegmentsOf`，`run()` 被拒时带 `window` 给出路（H10–H12），宿主 37→**40 项**，
  全仓 **617/617（29 套）**，bundle 30 模块。`state().current` 补 `startedAt`/`duration`/`remaining`（原先说不出一盏灯还要亮多久）。
  规约进 `CUSTOM-SPEC` §22（三条硬约束 + 四种 mode + 五个易错点）。
  判断：算窗口必须用**运行实例**的曲线（patch 改过就对不上）；副 App 自身 duration 决定能否借（25 分钟正念塞不进 5 分钟静默段，
  那是它该等，不是窗口问题）；判据不依赖新硬件（亮度是曲线的函数，光敏到位只换阈值来源）。
  格式坑两个：曲线类型是 `'step'` 不是 `'steps'`；steps 的 `at` 是比例 0–1、亮度字段是 `value`。
- **2026-12-16（同日续三）**：**S6 环境光包络落码**。用户拍板：判据=时间表+天气，作用=上限+色温。
  `core/daylight.js`（15 项：日出日落 4 / 环境光 3 / 包络 3 / 降级 3 / 接线 2）：
  `sunTimes` NOAA 简化式（北京夏至 4:46/19:46、冬至 7:33/16:53，误差<10 分钟，极昼极夜返回 polar 不返回 NaN）；
  `envelopeAt` → `amb-mul` / `night-ceil`(`25+0.75e`) / `night-warm`(`1−e/100`, 封顶 0.7)。
  `light-mixer.js` 新增 `warm` 类型（接受但不参与 modulate）。全仓 **632/632（30 套）**，bundle 31 模块。
  四个判断：不用太阳高度角用正弦拱起（日出日落 e 连续为 0，没台阶）；`warm` 必须同一套 modifier（旁路断连后
  亮度色温两份快照对不上），但不参与亮度求值；降级系数 0.8（1.0 黄昏偏亮违背不伤眼、0.45 晴天发闷）；
  极昼极夜返回 polar。顺带纠正 `04` §8「mixer 缺 modifier 层」的过时说法（`RECORD-SPEC` §6 早 Implemented）。
- **2026-12-16**：**P0 冲突标记清除 + mock-bus 补测 / 构建清单审计与 --check**（doubao-subagent-tomato）。
  任务 A（fw）：① `fw/.vendor/specs/aicu_bus_protocol.h` 按主仓母版 `aicu-ss/specs/aicu_bus_protocol.h`（93ae601 渠道分区枚举版）逐字回抄，清除 4 组冲突标记；
  ② `shared/ISensor.h` 的 `S-DHT-D-01` 裁决取 `SRC_DHT`（0x11，母版注释「DHT22 / DS18B20 温湿度」；`SRC_GPIO_N`=0x10 通用 GPIO 占位）；
  ③ `shared/RCIntegrator.{h,cpp}` 保留 HEAD 侧 Phase 3 渠道权重（0x20–0x2F 通信渠道 0.7，其余 1.0），补回 `.cpp` 内 4 组漏列冲突块；声明/定义/调用点（c6/、sim/）一致性静态核对通过。
  任务 B（html）：① 新增 `tests/test_mock_bus.js`（21 项：枚举对齐 / 下行指令 / 武装守门 / 封印哈希链 / 在线推送 vs 断网留存 / 对账 / 时钟与调试开关 / 生命周期）；
  ② `core/` 盘点：app-presets / consent-gate / record-buffer / err-catalog / mock-source 均已被既有套件覆盖，本轮不重复补测；
  ③ `web/build.js` 改造：core 目录动态发现 + 清单审计（新增 core 文件必须显式归入打包或不打包，否则构建报错）；新增 `--check` 模式（重生成到内存与磁盘 bundle 比对，不一致打印前 10 处差异并非 0 退出）；
  ④ 顺手修 `core/mock-bus.js` 既有缺陷：`clockScale` 误声明 `const` 导致 `setClockScale` 赋值抛「Assignment to constant variable」，改为 `let`。
  验证：`node tests/run_all.js` = **683/683 全绿（32 套）**（基线 662/662，31 套）；`node web/build.js` 33 模块 + 6 项 smoke 全过；`node web/build.js --check` 一致通过（篡改 bundle 负向用例 exit 1，重生成后恢复）。
  遗留：`fw/.vendor/impl.lock` 与主仓 `impl/MANIFEST.txt` 记录的母版哈希 6278e587… 为 93ae601 之前旧版口径；当前母版 LF 归一化 sha256=637f54e8…，待主仓侧另一个 agent 更新 MANIFEST 后统一 `vendor_impl.ps1 -Command sync` 重写各仓 lock（本仓未手改 lock）。
- **2026-12-17**：**msys2 实机编译验证 sim 模拟器**（doubao-subagent-tomato）。工具链 g++ 16.2.0 / GNU make 4.4.1（UCRT64）；`make clean && make` 编译链接零错误零警告；`make test-api` = **PASS 47 / FAIL 0**（exit 0，12 条 SHA-256 KAT 全过：empty/abc/quickbrownfox/aicu-ss/55/56/63/64/65/119/120/1000）；`./aicu-sim --test --duration 10 --clock 60` 10 秒场景正常退出无崩溃。
  本轮冲突修复后的 `shared/RCIntegrator.{h,cpp}`、`shared/ISensor.h`、`fw/.vendor/specs/aicu_bus_protocol.h` 均通过真实编译；**无源码修复**（未发现真实编译/链接/运行错误）。产物已 `make clean` 清理。
  口径回灌：`fw/README.md` 快速验证段 45/45 → 47/47，并补 2026-12-17 实机复跑记录；`fw/doc/sim-test-report.md` 为 2026-12-14 第二轮历史报告（当时 45 断言），按历史记录保留未改。
- **2026-12-17**：**§0 陈旧「进行中」条目清账**（doubao-subagent-tomato）。逐条 `git log` + 工作区文件/现行基线核对，七条对应工作均已在历史提交完成、测试落在现行 32 套 683 项基线内，归档如下：
  1. 旋钮档位表（`core/knob.js` · `core/knob-binding.js` · `tests/test_knob.js` · `core/app-host.js` · decision 10）→ `04099cf` + `62da25f`；test_knob 30 项。
  2. 双开双控（`core/dual-control.js` · `tests/test_dual_control.js` · decision 05 §11–17）→ `f9a5c52` + `63ece02`；test_dual_control 45 项。
  3. 双灯无缝接续（`core/handoff.js` · `tests/test_handoff.js` · decision 05）→ `a7d27b7`；test_handoff 23 项。
  4. IO 占用与复用清单（`doc/🔵-physical/04-IO占用与复用清单.md` · `html/apps/README.md` §14）→ `71ddef3`。
  5. 改造台二版（`core/app-manifest.js` · `tests/test_app_manifest.js` · `tools/check-app.js` · `apps/user/` 两样例 · CUSTOM-SPEC §12–20）→ `42c5514`；后续 S9/S10 见本条目录前述记录；test_app_manifest 29 项。
  6. 写权仲裁（`core/write-arbiter.js` · `tests/test_write_arbiter.js` · `pc/proc-daemon.js`）→ `dc328ca`；test_write_arbiter 33 项。
  7. C6 pinout 口径重排（`doc/🔵-physical/pinout-C6.json` · `01-pinout.md` 告警块）→ `85b6076` + `1feb24b`。
  无存疑保留条目；§0 仅保留历史说明注记（web 测试台回归 / 看门狗仓范围）。

- **2026-12-17**：**c6 / ESP32 平台层编译可行性实试（结论：编不过，缺陷已定位，未改仓库代码）**（doubao-subagent-tomato）。
  工具链：PlatformIO Core 6.2.0（豆包沙盒自带 `pio`）+ pioarduino `espressif32@9.0.0`（含 `framework-arduinoespressif32` 4.0.0、`toolchain-riscv32-esp` 15.2.0、`framework-arduinoespressif32-esp32c6-libs`）可正常拉取并跑完依赖安装、库解析、`main.ino → main.cpp` 转换，**工具链不再是阻塞项**；官方 `espressif32@7.1.3` 的 C6 板型只声明 `espidf`，`framework = arduino` 会在 BuildFrameworks 阶段被直接拒绝（`This board doesn't support arduino framework!`），因此 Arduino 路线必须走 pioarduino 9.x。
  为不把探针污染进仓，编译在仓外影子工程 `…\agent_mode\workspace\pio_c6probe`（拷 c6/ + shared/ + `.vendor/specs/aicu_bus_protocol.h`）进行，仓库 `fw/` 零改动。实跑得到三类确定缺陷（按发现顺序）：
  1. **include 路径多一级**（15 处，首次编译即止步）：`c6/main.ino` 用 `"../../../shared/X.h"`、`c6/{ButtonSensor,Buzzer,PirSensor,WS2812LED}.cpp`、`{ArduinoTimeProvider,NVSConfigStorage,NVSStorage}.h` 用 `"../../shared/X.h"`；而现布局 `v2.0.0/{c6,shared}` 是兄弟目录，应为 `"../shared/X.h"`（路径解析到 `Firmware/shared`、`now/shared`，均不存在）。
  2. **`c6/NVSStorage.h:12` `#include ../../shared/IEventStorage.h` 缺引号**：整行是非法预处理行（`'#include' expects "FILENAME"`），连带 `IEventStorage` 未声明、`aicu_evt_record_t` 一系列 `override/未声明` 级联报错。
  3. **代码未跟上协议改名**（第二轮，仅 `ButtonSensor.cpp` 一个 TU 失败）：`SensorMeta` 里仍写 `BUTTON`，现行 `aicu_bus_protocol.h` 已改 `SRC_BUTTON`（编译器提示 "did you mean 'SRC_BUTTON'"）；同文件 `INPUT` 等标识与 Arduino core 4.x `esp32-hal-gpio.h` 的 GPIO 宏同名，hal 头在 `#define INPUT 0x01` 处报 `expected unqualified-id before numeric constant`，需改名或改用限定枚举。其余 3 个 TU（Buzzer / NVSConfigStorage / NVSStorage）在补齐前两条后已编过。
  另记 **`fw/Firmware/now/v2.0.0/c6/platformio.ini` 四处与现行规范/平台不符**（未改，留结构决策）：`src_dir` 与 `build_src_filter` 写在 `[env:]` 段（`src_dir` 只认 `[platformio]`，被静默忽略；且值 `c6` 相对它自身目录不成立）；`build_flags +=` 为未知写法（pio 报 unknown option 后忽略，`CONFIG_ARDUINO_LOOP_STACK_SIZE` 实际未生效）；`-I ../../../../../aicu-ss/specs` 是**跨仓 include**（违反零代码依赖硬约束，仓内已有 `fw/.vendor/specs/aicu_bus_protocol.h` 可指）；`platform = espressif32@^7.0` 见上，C6+Arduino 需换 pioarduino 平台。
  **口径**：以上均为本机 msys2/Windows 实测输出，非推断；「编不过」指平台层当前状态，不代表 sim 侧（47/47）或 html 侧（32 套 683 项）有任何回退。是否继续走 Arduino 路线、按上表修 include/改名/换平台属结构决策，等用户拍板。同时把 `.pio/` 加入 `.gitignore`（工具链缓存不入库）。

- **2026-12-17**：**番茄工作法母体—子体开发计划写入各级 README**（Doubao，本地 commit，未推送）。
  依据主仓 `knowledge/H-架构与组织/H37-母体与子体-番茄工作法如何经抽象端口协调番茄灯等执行子体.md` 讨论稿，把开发计划（P1 状态机与事件表 → P9 专注力缩放）写入：仓根 `../README.md`（定位 + 9 步总表 + 未决不写死）、`README.md`（本目录：P1–P9 落点/验收）、`../fw/README.md`（固件只留 P8 + 子体边界：不存任务/不判 25-5/不判习惯完成）、`../doc/README.md`（业务层表补 H37 行）、`apps/README.md` §11（相关知识表补 H37 行）。未改代码；P1–P9 均未开始。

- **2026-12-17**：**番茄工作法母体 P1–P9 落地（core/method-* 八模块 + Web 调试台 P7 面板 + 24 条新断言）**（Doubao，本地 commit，未推送）。
  落点：既有仓 `aicu-app-tomato/html/core/`（新模块前缀 `method-*`），不新建仓、不依赖 aicu 组外目录；`html` 即番茄灯 app 锚点，跨仓零代码依赖。
  新增模块（8 个，core 39→47 个 .js）：
  1. `core/method-state.js`（P1）：阶段/事件/迁移状态机（init/ready/focus/pause/shortBreak/longBreak/done/aborted/exception），每次迁移记 `seq/at/event/from/to/actor/reason`；长休节拍、计划完成、skip 不计番茄、reset 清计数；policy 可注入（默认 25/5/15 每 4 个长休为草案默认值）。
  2. `core/method-ports.js`（P2）：六端口契约（Light/Sound/Notification/HabitRecord/ProgressView/DeviceRegistry）+ 五种语义场景（workFocus/break/pause/complete/alert），场景入参含 rgb/pwm/gpio/frame 等硬件字段直接拒绝。
  3. `core/method-focus.js`（P9）：三档专注力（full/focused/minimal），只缩放灯光强度/脉动、声音音量与开关、通知开关、记录展示粒度；不改计时/记录/进度。
  4. `core/method-mock.js`（P3）：本地模拟灯光（可离线/failNext）、声音、通知（发送→回执→ACK 可手动推进）、内存设备登记。
  5. `core/method-records.js`（P5）：习惯记录四来源（manual/state_machine/device/external），默认仅 manual+state_machine 自动确认，设备/外部先候选；规则可注入；stats.valid 只算 confirmed。
  6. `core/method-progress.js`（P6）：任务/会话存储（暂停区间、中断记录、actualMs 扣除暂停），查询按区间重叠，`buildGantt` 与查询读同一份数据；`createProgressView` 适配 ProgressViewPort。
  7. `core/method-coordinator.js`（P4/P7/P8/P9）：母体编排——三层状态分开记（domain/dispatch/device）；阶段迁移→进度记账→生成灯光/声音/通知/习惯动作→各端口独立投递；通知回执链（未回执不许 ACK、超时重试、耗尽进错误通道）；设备事件去重成候选、对账（离线/冲突只记错误不回滚业务）；专注力档位切换。
  8. `core/method-light-adapter.js`（P8）：唯一把语义场景翻译为 `light.js` 光对象与 `toCommand` 协议形状的适配器（colorRole/priority 映射为草案默认值），transport 可注入。
  Web 调试台：`web/index.html` + `web/app.js` 新增 **P7 番茄工作法母体** 面板（准备/开始/暂停/恢复/跳过/结束/中止/重置、模拟回执/ACK、灯光离线切换、对账、超时扫描、任务添加、三档专注力、投递/设备/习惯/甘特/错误通道展示）。
  构建：`web/build.js` 登记 8 个模块进 bundle（41 模块）+ 导出 + `smoke-method`；`web/core.bundle.js` 已重生成且 `--check` 一致。
  测试：新增 `tests/test_method_core.js`（19 项，覆盖 P1–P9 行为）+ `tests/test_method_static.js`（5 项：八模块导出 / 中立性 / 硬件词只许在 ports 与 adapter / 母体不依赖具体适配器 / build 与 run_all 登记）；`run_all.js` 登记 → **707/707 全绿（34 套）**。
  未决项（H37 §11）：权威计时位置 / 多灯协同 / 声音来源 / 习惯确认规则 / 离线恢复 / 甘特图粒度 / 专注力档位 / 错误恢复入口——代码里统一用可注入 policy/默认值 + 注释标明「草案」，未写死。P8 真机 transport 留注入点（现用适配器默认本地 sink 与 mock 灯光），未接真实总线。

- **2026-12-17**：**番茄工作法母体做成可跳出的自包含包（P10：灯适配器移出母体边界 + 宿主计时/持久化接口）**（Doubao，本地 commit，未推送）。
  背景：用户指出番茄工作法可脱离番茄灯单独使用、未来独立运营时应能跳出 aicu 组；经对话拍板「先做成随时可跳出的自包含包，暂不搬目录」。
  落点：`html/core/` 仍为本仓落点（暂不搬目录）。
  - **母体八模块自包含**：`method-state` / `method-ports` / `method-focus` / `method-mock` / `method-records` / `method-progress` / `method-coordinator` / **新增 `method-host.js`**；八模块只互相 require、零外部依赖、零宿主全局（静态检查 S2/S4）。`method-state/records/progress/coordinator` 新增 `exportState()/importState()`（纯数据导出/恢复，先校验后落值）。
  - **灯适配器移出母体边界**：`method-light-adapter.js` → `tomato-light-adapter.js`（唯一 require `core/light.js`、唯一调用 `toCommand` 的文件，属番茄灯侧子体；不启动番茄灯时母体不需要它，默认 mock 子体即可独立用）。
  - **宿主接口 `method-host.js`**：`createClockDriver({ mother, now, schedule, cancel, sweepEveryMs })`（注入式到点 tick + 周期 sweep，手动模式 `pump(at)`）；`createPersistence({ mother, storage, key })`（`getItem/setItem/removeItem` 存储契约 + `createMemoryStorage`，`save/load/clear/has`，负载 `{format:'pomodoro-method',version:1,data}`）；只落领域数据（阶段/历史/任务/会话/习惯记录/专注力档位），调度/设备状态易失不落盘。
  - Web/构建：`web/build.js` 模块表改登记 `method-host` + `tomato-light-adapter`，bundle 导出 `methodHost` / `tomatoLightAdapter`（共 42 模块），`smoke-method` 通过。
  - 测试：新增 `tests/test_method_host.js`（5 项：H1–H5）；`test_method_static.js` 升级为 6 项（八模块导出 / 中立性+require 闭包 / 硬件词只许 ports+边界适配器 / 不依赖适配器 / build+run_all 登记 / **S6 临时目录复制八文件独立运行+持久化**）；`test_method_core.js` 改用 `tomato-light-adapter`；`run_all.js` 登记 → **713/713 全绿（35 套）**。
  - 文档回灌：仓根 `README.md`、`html/README.md`、`doc/🟠-decision/11-番茄工作法母体状态机与端口规约.md`（§1/§9 改名 + 新增 §10 宿主接口、§11 可跳出边界）、`doc/README.md`、`doc/🔵-physical/02-模拟器说明书.md`；主仓 `H37` §9/§10 同步 P10。
  - 口径：`method_*` 模块数 8（47→48 个 core .js）；`web/core.bundle.js` 为生成物不入库。

- **2026-12-17**：**番茄工作法母体平台化：Integration API v1 + Authoring API v1 + PC 局域网宿主（P11/P12）**（Doubao，本地 commit，未推送）。
  背景：用户要求母体具备对应固件「多 APP 级呼叫和唤醒」的编辑能力，提供两套接口——「正儿八经自行去接入」的标准接入接口与「自行开发」的扩展开发接口；运行形态为局域网 WiFi + PC 常驻宿主；并先写入知识库再落码、回灌各级 README。
  - 知识库：`aicu-ss/knowledge/H-架构与组织/H37-...md` 新增 §10 P11/P12 计划行与 §14「平台型母体：两套对外接口」（commit `7bae3d1`，未 push）。
  - `core/method-state.js` / `method-coordinator.js`：新增 `setPolicy`（与现有 policy 合并规范化，只影响后续迁移，不改当前阶段 `stageEndsAt`）。
  - `core/method-integration.js`（Integration API v1 网关）：`event / task.add / task.update / focus.set / notice.receipt / notice.ack / device.event / device.reconcile / device.bind`；允许外部事件 `prepare/start/pause/resume/skip/finish/abort/recover/reset`，禁 `stage-timeout`/`fault`；令牌 + `clientId/seq` 幂等；查询 snapshot/history/deliveries/records/gantt/tasks/sessions/devices/errors；设备事件时间由宿主覆盖。
  - `core/method-authoring.js`（Authoring API v1）：manifest `user.<author>.<name>@<major>`、`schemaVersion:1`、`kind:'rules'`；槽位 `policy / focusLevel / sceneOverrides / noticeTemplates`、观察钩子 `beforeCommand/onTransition/onDeliver/onRecord/onDeviceEvent`（v1 只留痕）；递归封禁状态机字段（`E_SEALED`）与硬件字段（`E_L3`）；alert 不可降级（`E_ALERT`）；`wrapLightPort`/`wrapNotificationPort` 在投递边界投影；按 `order` 叠加；替换/导入先全量校验后原子替换；生命周期 install→enable→disable→uninstall，持久化恢复。
  - `pc/method-daemon.js`（PC 局域网宿主）：零依赖 Node HTTP，`--port/--host/--token/--data-dir`；母体 + 真实 `setTimeout` 时钟驱动 + 文件持久化（`pc/data/` gitignore，原子写）+ SSE `/api/stream`；同端口托管 `html/web/` 与 `/apps/`；CLI 打印局域网 URL、令牌与控制台地址。
  - `web/method-client.js`（UMD 轻客户端）+ `web/method-api.html/js`（静态 API 控制台：事件按钮、任务/专注力、查询、扩展校验/安装/启停、SSE 刷新、日志）。
  - 构建/测试：`web/build.js` 将两个平台模块登记为 UNBUNDLED（bundle 仍 42 modules）；新增 `tests/test_method_platform.js`（5 项 P1–P5）并登记 `run_all.js` → **718/718 全绿（36 套）**；`node web/build.js` 与 `--check` 一致。
  - 文档回灌：`doc/🟠-decision/11`（新增 §12 Integration API / §13 Authoring API / §14 PC 局域网宿主 / §15 测试与落点）、`doc/README.md`、仓根 `README.md`（P11/P12 行 + 进度）、`html/README.md`（计划/已落地/平台化用法/目录/基线）、`html/web/index.html` footer（718 断言 36 套 + API 控制台入口）。本文件 §0 收工转 §6、§2 基线更新。
  - 未做/留后续：Authoring v1 仅 JSON 规则包，页面级扩展沙箱未做；PC 宿主未接真实番茄灯 adapter/transport（可注入 mock 端口）；P8 真机 transport 与 H37 §11 八项未决仍未拍板。

- **2026-12-17**：**母体独立运行工作流置顶 Web 控制台 + 使用说明（工作流 / 传感器 / 高效工作）**（Doubao，本地 commit，未推送）。
  - `html/web/method-api.html`：开头新增「母体独立运行 · 主要工作流」区（五步：启动宿主 → 连接母体 → 建任务/定表达 → 跑一轮番茄 → 复盘与调整），默认说明无需番茄灯、自带模拟灯光/声音/通知子体；同页可展开「使用说明：工作流 · 传感器 · 如何工作更高效」（含 PIR/MIC/TOUCH/BUTTON 与独立运行模拟子体、设备事件候选/对账规则、高效工作建议）。
  - `html/web/method-api.js`：按连接状态、是否有任务与快照阶段驱动五步高亮（待准备/专注中/暂停/短休/长休/完成/中止/异常）与顶部阶段徽标。
  - 新增 `doc/🟣-产品/02-母体独立运行使用说明.md`：启动与连接、五步工作流与阶段/事件/专注力表、传感器（真机 + 模拟子体 + 设备事件规则）、高效工作方法、规则扩展示例、限制与排障、文件/接口速查。
  - 文档回灌：`doc/README.md`（🟣 产品层新增 02 行）、`html/README.md`（平台化节补工作流与文档入口）、仓根 `README.md`（文档入口新增使用说明）。
  - 测试：`tests/test_method_platform.js` P5 增加静态检查（工作流存在且位于连接区之前、使用说明覆盖传感器/高效工作、脚本驱动工作流高亮、说明文档存在），不改变套内测试项计数；`node tests/run_all.js` 仍为 **36 套 718/718 全绿**，`node web/build.js --check` 一致（42 modules）。

- **2026-12-17**：**使用说明移入 HTML 页面末尾（顶部只留最小工作流 + 末尾跳转）**（Doubao，本地 commit，未推送）。
  - 按用户澄清：用户打开 `html/web/method-api.html` 先看到置顶的主工作流五步，不需要先读长说明；使用说明（工作流 / 传感器 / 如何工作更高效）从原文首折叠块移到页面末尾 `<section id="usage-guide">`，顶部工作流区保留锚点链接 `#usage-guide`。
  - `html/tests/test_method_platform.js` P5 补静态检查：使用说明位于连接区之后、顶部存在 `href="#usage-guide"` 锚点；`node tests/run_all.js` **36 套 718/718 全绿**，`node web/build.js --check` 一致。
  - 同步 `html/README.md` 描述；本文件 §0 收工转 §6。

- **2026-12-18**：**BLE observe 通道 A 方案决策档落码**（Doubao，纯文档，未动固件/核心代码）。
  变更文件：`doc/🟠-decision/12-蓝牙观察通道-A方案边界.md`（新建）、`doc/README.md`（入口表补 12 行）、仓根 `README.md`（文档入口补 12 行）、本文件（§0 登记→收工）。
  入档两项拍板：① BLE 形态——先纯广播、预留连接，GATT 骨架留只读、不开写，控灯一律走 Wi-Fi；② 状态来源——母体经 Wi-Fi 下发档位，固件缓存后广播，离 Wi-Fi / 未下发退 `unknown`（不显示 `free`）。
  边界：广播只带档位枚举 + 名字 + 服务 UUID，不带 `sessionId` / 倒计时 / 环境光；四档 BAND 复用 `html/core/broadcast.js`；环境光仅本机短科普、不上 BLE。BLE 固件实现（广播初始化 / 档位缓存 / 广播装配 / GATT 骨架）列为 M1 待办，未落码。

- **2026-12-18**：**B15 能量收集教案 + 决策档 12 无源上行通道边界**（Doubao，纯文档，未动固件/核心代码）。
  变更文件：主仓 `knowledge/B-电子工程/B15-能量收集与无源自供电节点.md`（新建）、本仓 `doc/🟠-decision/12-蓝牙观察通道-A方案边界.md`（补 §7A + 判据表 2 条 + 不做项 1 条）、`doc/README.md` 与仓根 `README.md`（挂 B15 引用）、本文件（§0 登记→收工）。
  结论：无源门铃属事件取能（按压/冲击发电，动作即供能即发射），与持续取能（光/热/射频，需储能）区分；主灯执行器峰值数十至上百 mA 且为持续负载，能量收集高若干数量级，**主灯供电模型不变（USB-C → AMS1117 常供电）**。
  后置候选边界：未来无源按钮节点走 BLE 上行事件广播，仍不开写；只准入触点/振动/压电触发件，PIR/光敏/麦克风/摄像头不进无源节点；事件帧预留设备类型 + 事件码 + 一次性序号。MVP 不引入 harvesting 硬件，不评估 BOM。

- **2026-12-18**：**B16 无线范式横评教案落档**（Doubao，纯文档，未动固件/核心代码）。
  变更文件：主仓 `knowledge/B-电子工程/B16-无线范式横评-从BLE4.0到WiFi-Zigbee-Thread.md`（新建）、本仓 `doc/README.md` 与仓根 `README.md`（挂 B16 引用）、本文件（§0 登记→收工）。
  结论：以书 2.11 的 BLE 4.0 服务范式（Client/Server、Service/Characteristic、合约抽象、组合状态、无连接模型）为基线，梳理 5.0–6.1 演进（多 PHY、扩展广播、等时信道、AoA/AoD、subrating、PAwR、加密广播、Channel Sounding、决策式过滤）；六维对照 Wi-Fi / BLE / Zigbee PRO / Thread，Matter 定位为应用层。
  场景判据：控制面走 Wi-Fi（常供电、指令要回执），observe 面走 BLE（不依赖家庭网络、短帧广播）；单机番茄灯不上 Zigbee/Thread，未来多灯组网再评估 Thread/Matter/Bluetooth Mesh；无源按钮节点匹配事件级 BLE 广播帧。版本与量级口径以蓝牙核心规范版本历史与芯片数据手册为准，教案内不替工程实测下结论。

- **2026-12-18**：**番茄灯 MVP 的 PC 原生 exe 形态落仓**（Doubao，新增 `pc/tomato-light-mvp/`，未动 core/web/fw）。
  形态：纯 Win32 + GDI + PlaySound 单文件 48 KB，零依赖零网络；四态磨砂玻璃、无边框自研拖动与八向缩放、开始后不绘制任何控件（仅光晕 + 计时，三枚角标半隐可用）、贴屏幕任一边收灯条（计时 / 状态色 / 呼吸继续）。
  本轮新增**附着**：灯条可贴任意窗口标题栏（挤在 `- □ ×` 左侧；宽度不足自动缩迷你灯「色点 + 剩余分钟」，再不够竖挂右上）、任务栏上沿、屏幕四边；附着窗口不在前台时淡到 30%。真嵌入（跨进程 `SetParent`）会废掉分层窗口的半透明与毛玻璃，故采用「DWM 定位 + 保持独立顶层分层窗口」的跟随方案；Win11 26200 + WinUI 记事本实测可用。
  变更文件：`html/pc/tomato-light-mvp/`（`main.c` / `build.cmd` / `README.md` / `attach.ps1` / `collapse.ps1` / `shot.ps1` / `test/targethost.c`，均新建）、`html/README.md`（目录树补一行 + 新增「PC 端原生 exe」小节）、仓根 `README.md`（目录分工与常用入口各补一行）、本文件（收工记录）。
  边界：当前不接母体、不走总线（下一版接 `LightPort`，端口契约在 `core/method-ports.js`）；附着窗口被遮挡时灯条仍浮在其上（不做遮挡判定）；任务栏只能浮贴上沿（Win11 XAML 任务栏下 DeskBand 已失效、托盘 16×16 不适用）。exe 不入库，`build.cmd` 现场编。
