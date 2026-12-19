# aicu-app-tomato-html · 番茄灯 HTML 本地调试台

> **想接入 AICU-SS？**
> 1. 读协议：`aicu-ss/doc/bus-protocol.md`（三张表）
> 2. 无硬件调试：`aicu-app-tomato/html`，`node web/serve.js`，选 mock 通道
> 3. 有硬件烧录：`aicu-app-tomato/fw`，bin 文件 + 三张表
> 4. 做新业务：写 `core/business-你的业务.js`，固件不改

> 🏷️ **已降级**（2026-12-14）：原微信小程序端**归档到 `_archive/wechat-miniprogram/`**（pages/ + app.json + app.wxss + project.config.json + test_focus.js）。
> 本仓现为 **core/ 中立内核 + web/ 本地调试台 + apps/ 多 App 承载层（含可运行宿主）+ pc/ 平台宿主 + 36 个 Node 测试全绿（718 项）**。
> 📁 **本地归组**：`aicu-app-tomato/html`（远端仓名仍为 `aicu-app-tomato-wechat`，clone URL 不变）。

> 📌 **固件 v2.0.0 新结构对齐**（2026-12-14 同步）：
> 固件现已重构为**通用物理事件服务器**——业务逻辑全部移到 HTML 侧，固件只认协议不认番茄钟。
> 🔗 协议：`aicu-ss/specs/aicu_bus_protocol.h`（source 枚举 PIR/MIC/TOUCH/BUTTON/GPIO_N）
> 🔗 分级编号：`shared/ISensor.h` 的 `kSourceTable[]`（S-PIR-D-01 / A-LED-W-01 / ...）
> 🔗 mock-bus.js：协议级模拟器（不是假番茄钟，是**假固件**），带 `--offline` / `--inject N` / `--clock 60x` 调试开关
> 🔗 公版 vs 专属：固件 shared/ 层跨平台共用，c6/ 层是 ESP32 C6 专属实现（可以蜕皮优化）
> 🔗 自检：固件仓写完 3 条 grep 必须全绿 → `../doc/🟠-decision/04-自检清单规约.md`（tomato 根目录 doc/ 三层截断）

**定位**：从「测专注的番茄钟」重构而来——手机/浏览器作为中间层承担本地认知、确定性执行与离线兜底，经蓝牙联动 C6 番茄灯（采集封印 / 归因 / 勿扰灯），对外只给 **A/B/C 粗档**，不给百分比 / 分值 / 排名。

> 上游设计（主仓 `aicu-ss/doc/`）：《小程序全新构架改造计划-2026-10-20》《番茄灯归因前端与ESP32任务模型设计-2026-10-20》《新工作法-效率评价与ABC分档-2026-10-20》。
> 与硬件产品仓 `aicu-app-tomato-fw`（本地归组 `aicu-app-tomato/fw`）独立版本 / 独立分支 / 独立发布；当前零网络请求、零 AICU-SS 标准代码引用。
> 历史变更记录见 [CHANGELOG.md](CHANGELOG.md)；任务状态见 [TASKS.md](TASKS.md)。

---

## 🎯 三层截断（tomato 版）

与 cane 产品线的**行为分层**（物理/判决/认知）不同，tomato-html 是**数据/业务/认知**的职责分层：

| 层 | 职责 | core/ 模块 |
|---|---|---|
| 🔵 基础层 | 传感器数据契约 + 多源统一输入 | schema.js · sensor-source.js · ble-source.js · mock-source.js · esp32-habit.js |
| 🟠 业务层 | 会话生命周期 + 确定性执行 + 见证封印 | session-model.js · session-runtime.js · proc-model.js · witness-store.js · write-arbiter.js · attribution.js |
| 🟣 认知层 | 效率 ABC 分档 + 认知分级 + 联网对比 | efficiency.js · output.js · cognition.js · cloud.js |

## 🌿 节律评估（RhythmPort / AdvicePort · 2026-12-18 立规）

**定位**：只做**行为节律与专注状态**的环境—行为耦合评估，**不做生理昼夜节律推断、不做健康或疾病判断**。App 级番茄钟接触的传感器少，不妨碍分析成立，但结论形态只能是「观察 + 可能原因 + 可选试验 + 待确认」，不能是诊断，也不能是自动调控。

### 三条边界（2026-12-18 用户拍板，改前先改本节）

| # | 决策 | 含义 | 落点 |
|---|---|---|---|
| 1 | **入口只抽象为模块接口** | 一期只收**光照、温度、番茄行为**三类数据，不采集睡眠等敏感信息；数据来源不绑定单一载体（固定设备 / 手机 / 独立环境传感器都可上报），模块只认统一入口 | `RhythmPort` 入站契约：一条样本带 `source`（device/phone/external/manual）+ `quality`（ok/degraded/not_measured）+ 时间戳；上层分析不区分载体 |
| 2 | **环境真实性待验证，写入 README 备案** | 读数是否代表用户真实所处环境，取决于安装位置、遮挡、人工照明、空调、设备移动；当前**不预设任一路更可信**，需补充信息 + 真机对照测试后才能定权 | 见下「验证项（未完成）」；未验证前，耦合结论只作假设，不得对外表述为事实 |
| 3 | **出口只给建议，不给执行** | 评估结果作为抽象模块的**交互出口**；模块本身没有调整番茄时长、休息、灯光的权限 | `AdvicePort` 出站契约：`{ observed, hypothesis, trial, needConfirm }`；**不提供 `actuate()` / 不直接调用灯端口** |

> 自动调整（时长、休息、灯光）属**另一条控制链路**：必须先走用户显式许可与确认流程，再由控制侧（母体 + 灯适配器）执行。评估模块只产出建议条目，永远不是执行者。

### 数据契约（一期最小集）

| 类别 | 字段 | 一期 |
|---|---|---|
| 时间 | 时间戳、时区、星期、工作日/周末、日出日落（`daylight.js` 离线可算）、节气（**仅作先验**） | 采 |
| 光照 | 照度 + 变化趋势 + 是否人工照明（用户标注）；色温有则采，无则 `not_measured` | 采 |
| 温度 | 温度 + 变化率；湿度留槽位 | 采 |
| 番茄行为 | 计划/实际时长、开始与结束、完成/中止/中断、暂停区间、休息时长、连续完成数、任务标签与切换 | 采 |
| 用户操作 | 开灯/关灯/调灯、调温、换位置、改时长、跳休或延长休息 | 采（这条最关键：只记环境不记干预，分不清是"适应了"还是"采取了措施"） |
| 自评 | 专注、精力、舒适度、是否受噪声影响（低频、可选） | 采 |
| 睡眠、心率、血氧、位置轨迹 | —— | **不采** |

### 分析口径

- **先描述，后归因**：按时段/星期/季节统计启动次数、完成率、中止率、中断次数、专注时长、休息时长、恢复速度 → 建个人基线 → 排除混淆（人工照明、空调、任务类型、设备位置、作息变化）→ 再谈环境耦合。
- **只做相关，不出因果**：允许"傍晚环境光下降后连续完成数减少"这类并行变化描述；不写"因为光暗所以专注下降"。
- **节气只当先验层**：节气 + 经纬度可算日照先验，但室内开灯时实际光照曲线可与节气对应日照明显不一致；先验不能替代实测，两者不符时以实测为准并标注原因。
- **调整行为单独统计**：统计用户在什么条件下改灯/改温/改位置/改时长/跳休，以及调整后完成率与恢复速度是否改善——这是评估的核心信号，不是附属字段。
- **反馈固定四段式**（观察 / 可能原因 / 可选试验 / 待用户确认），禁用"不自律""节律紊乱"等定性措辞；对外仍守**只给 A/B/C 粗档，不给百分比、分值、排名**（同 §定位）。

### 验证项（未完成，禁止当结论引用）

| 项 | 现状 | 解除条件 |
|---|---|---|
| 环境代表性（读数 = 真实环境？） | ❌ 未验证 | 真机对照测试：同一时段设备 / 手机 / 外置传感器读数比对 + 安装位置与遮挡标注 |
| 光照—专注耦合 | ❌ 假设级 | ≥2 周连续记录 + 人工照明标注 + 一次单变量试验（只调一项） |
| 温度—专注耦合 | ❌ 假设级 | 同上，且需区分自然温变与空调/风扇干预 |
| 节气先验的有效性 | ❌ 未测 | 跨季节数据（≥2 个节气段）对照，看先验是否真有增益 |
| 建议采纳度 | ❌ 未测 | 用户确认/否认留痕统计；否认即视为「未验证」而非「已改善」 |

### 端口与落点（待实现，本文不落代码）

- `core/rhythm-*.js`：入站 `RhythmPort` + 出站 `AdvicePort`，沿用 `method-ports.js` 口径——**硬件字段（gpio / pwm / rgb / frame）进契约直接拒绝**，领域核心零协议 / 型号 / 引脚依赖。
- **不碰状态机**：`method-state` 不因评估结果自动迁移；评估只读会话与记录，写只写「建议条目」。
- **不重复造采样契约**：数据形状复用 `sensor-record.js` / `esp32-habit.js` / `consent-gate.js`（未同意一律 `NOT_MEASURED + NO_CONSENT`）。
- 采集开关按时间 / 地点 / 数据类型分档，支持查看、导出、删除，并区分「仅本机」与「上传汇总」。

## 🍅 番茄工作法母体（手机端主体）开发计划（2026-12-17 立）

本目录是番茄工作法**领域母体**的落点：`core/` 放领域核心与抽象端口（零协议/型号/引脚依赖），`web/` 是本地宿主与页面，`tests/` 提供断言。番茄灯、声音、通知、习惯记录、甘特图作为**执行子体**经端口接入；番茄灯固件（`../fw/`）只执行通用能力，不内置 25/5 规则。原理见主仓 [`H37-母体与子体`](../../aicu-ss/knowledge/H-架构与组织/H37-母体与子体-番茄工作法如何经抽象端口协调番茄灯等执行子体.md)。

| 序 | 阶段 | 本目录落点 | 验收 |
|---|---|---|---|
| P1 | 状态机与事件表 | `core/`（母体核心，新文件）+ `../doc/` 规约 | 阶段/事件/迁移可断言（初始、准备、工作中、暂停、短休、长休、完成、中止、异常）；每次迁移记原因/时间/操作者 |
| P2 | 端口契约 | `core/`：`LightPort` / `SoundPort` / `NotificationPort` / `HabitRecordPort` / `ProgressViewPort` / `DeviceRegistry` + `WorkFocusScene` 等场景对象 | 领域核心零协议/型号/引脚依赖（静态检查） |
| P3 | 本地模拟灯光/声音 | `core/` mock 子体适配器 + `web/` 调试台 | 无硬件也能跑通整套流程 |
| P4 | 手动开始、暂停、完成 | `core/` + `web/` | 开始/暂停/恢复/跳过/中止/阶段到时由事件驱动；“完成一个番茄”由母体状态机判定 |
| P5 | 习惯记录 | `core/`（记录存储/确认） | 来源四分类（手动/状态机自动/设备事件/外部导入）；设备上报只形成候选，规则确认后才计入 |
| P6 | 查询与甘特图 | `core/` 查询 + `web/` 视图 | 甘特图读同一份任务/会话数据（含暂停/中断区间），不另建独立进度源 |
| P7 | 通知回执链 | `core/`（通知端口与投递状态） | 发送 → 回执 → ACK；超时进重试/错误通道；重复事件可去重 |
| P8 | 真机灯光接入与对账 | `core/` 灯光适配器 + `../fw/` 现有协议 | 设备离线/回执丢失/状态冲突可对账，业务不回滚 |
| P9 | 专注力缩放 | `core/`（专注力策略） | 只缩放表达与反馈（灯光/声音/通知/记录展示），不改计时、记录与任务进度 |
| P10 | 自包含包（可跳出） | `core/method-*.js` 八模块（含 `method-host.js`）+ 灯适配器 `core/tomato-light-adapter.js` 移出母体边界 | 八模块零外部 require、原样复制到临时目录即可独立运行 + 持久化；未来独立运营可整体迁出（暂不搬目录） |
| P11 | 平台型母体·标准接入接口 + PC 局域网宿主 | `core/method-integration.js` + `pc/method-daemon.js` + `web/method-client.js` + `web/method-api.html/js` | 固定契约：令牌、`clientId/seq` 幂等、允许/禁止事件表、查询 + SSE、设备回执/对账/绑定；PC 常驻宿主文件持久化，重启恢复 |
| P12 | 平台型母体·扩展开发接口 | `core/method-authoring.js` | 用户 JSON manifest 声明规则扩展（policy/focusLevel/sceneOverrides/noticeTemplates/hooks），校验后原子安装，启停/卸载生命周期；不可改状态机、不可碰硬件字段、alert 不可降级 |

**可跳出自包含包（2026-12-17，P10）**：
- **母体八模块**（`method-state / method-ports / method-focus / method-mock / method-records / method-progress / method-coordinator / method-host`）**只互相 require、零外部依赖**；`test_method_static.js` S6 把八个文件原样复制到临时目录后跑通「任务→专注→短休→完成 + 持久化恢复」。
- **番茄灯适配器移到母体边界外**：`core/tomato-light-adapter.js`（原 `method-light-adapter.js`）是唯一 require `light.js`、调用 `toCommand` 的文件，属番茄灯侧子体；不启动番茄灯时母体不需要它，默认用 `method-mock.js` 模拟子体即可独立使用。
- **宿主接口**（`method-host.js`）：① 计时驱动 `createClockDriver({ mother, now, schedule, cancel, sweepEveryMs })`——宿主注入调度函数（不传则手动 `pump(at)`），到点自动 `tick` + 周期 `sweep`；② 持久化 `createPersistence({ mother, storage, key })`——`storage` 同 Web Storage 形状（`getItem/setItem/removeItem`），母体 `exportState()/importState(data)` 导出/恢复领域数据（阶段/历史/任务/会话/习惯记录/专注力档位；投递与设备状态为易失不落盘）。

**平台化（2026-12-17，P11/P12）**：母体对外提供两套信任隔离的接口，规约见 `doc/🟠-decision/11` §12–§15。
- **Integration API v1（`core/method-integration.js` 网关）**：供前端/执行子体/第三方硬件接入。写入口统一 `{clientId, seq, op, payload}`，支持 `event / task.add / task.update / focus.set / notice.receipt / notice.ack / device.event / device.reconcile / device.bind`；外部只能发 `prepare/start/pause/resume/skip/finish/abort/recover/reset`，`stage-timeout` 与 `fault` 仅宿主时钟/系统可发；`clientId+seq` 幂等；另提供快照/历史/投递/记录/甘特/任务/会话/设备/错误查询。
- **Authoring API v1（`core/method-authoring.js` 扩展宿主）**：用户/开发者用 JSON manifest（`user.<author>.<name>@<major>`、`kind:'rules'`）声明 `policy / focusLevel / sceneOverrides / noticeTemplates` 与观察钩子 `beforeCommand/onTransition/onDeliver/onRecord/onDeviceEvent`（v1 只留痕）。校验后编译生效，`install → enable → disable → uninstall`；不能改状态机、不能出现硬件字段、alert 场景不可降级；同 id 替换与导入导出先全量校验后原子替换；按 `order` 叠加，场景/通知在端口包装器（`wrapLightPort` / `wrapNotificationPort`）投递边界投影。
- **PC 局域网宿主（`pc/method-daemon.js`）**：零依赖 Node 常驻服务，持有母体 + 真实时钟驱动 + 文件持久化（`pc/data/`，gitignore）+ 两套接口；同端口托管 `web/` 与 `/apps/` 静态页与 SSE `/api/stream`。启动：
  ```bash
  cd html
  node pc/method-daemon.js [--port 8787] [--host 0.0.0.0] [--token 令牌] [--data-dir 目录]
  ```
  不带 `--token` 会随机生成并打印局域网 URL 与令牌；浏览器打开 `http://<PC局域网IP>:8787/method-api.html?token=...` 即 API 控制台（状态机按钮、任务/专注力、查询、扩展校验/安装/启停、SSE 刷新）。`web/method-client.js` 是配套轻客户端（UMD，浏览器 `MethodClient` / Node 可 require）。
- **平台层不进母体八模块**：`method-integration` / `method-authoring` 属宿主侧平台层（`web/build.js` 的 UNBUNDLED 登记）；母体 `method-state/coordinator` 增加 `setPolicy` 供扩展策略生效（只影响之后迁移），八模块自包含边界不变。
- **母体独立运行主工作流**：API 控制台 `web/method-api.html` 开头置顶「母体独立运行 · 主要工作流」五步（启动宿主 → 连接 → 建任务/定表达 → 跑一轮番茄 → 复盘）并按快照阶段高亮当前步骤；使用说明（工作流 / 传感器 / 高效工作）放在页面末尾，顶部提供跳转锚点，用户先看到工作流、需要时再翻到末尾查阅。完整文档见 [`doc/🟣-产品/02-母体独立运行使用说明.md`](../doc/🟣-产品/02-母体独立运行使用说明.md)。

> 三层状态分开记：**领域状态 / 调度状态 / 设备状态**；阶段迁移不回滚去等灯光确认，设备上报只形成候选记录。未决 8 项（权威计时位置 / 多灯协同 / 声音来源 / 习惯确认规则 / 离线恢复 / 甘特图粒度 / 专注力档位 / 错误恢复入口）见 H37 §11，**拍板前不写死**。

### 🖥️ PC 端原生 exe（`pc/tomato-light-mvp/`，2026-12-18）

**定位**：PC 端的**原生桌面形态**，不是母体的一部分。它把 `fw/Firmware/archive/v0.0.0-mvp/TheTomotaLightTimer` 那版
固件内嵌 Web 页的显示与状态机原样搬到 Windows 桌面（纯 Win32 + GDI + PlaySound，单文件 48 KB，零依赖、零网络），
用来验证"这盏灯长在桌面上是什么样"。当前**不接母体、不走总线**，四态自持；要接母体（`LightPort`）属下一步，接口在 `core/method-ports.js`。

| 维度 | 实现 |
|---|---|
| 视觉 | 四态同一套磨砂玻璃（`WS_EX_LAYERED` + 逐像素预乘 ARGB）；专注=玻璃 + 0.3Hz 呼吸光晕，休息=玻璃 + 半透明暖黄，完成=橙 |
| 交互 | 无边框、自研拖动与八向缩放（最小 200×160）；开始后不绘制任何控件，只剩光晕与计时，三枚角标半隐可用 |
| 收条 | 拖到屏幕任一边松手 → 收成灯条（横 300×46 / 竖 46×300），计时、状态色、呼吸全部继续；点一下展开回原尺寸 |
| 附着 | 灯条可贴到**任意窗口标题栏**（挤在 `– □ ×` 左侧）、**任务栏上沿**、屏幕四边；宽度不足自动缩迷你灯（色点 + 剩余分钟），再不够竖挂右上；附着窗口不在前台时淡到 30% |
| 音频 | 启动投币音、完成过关音运行时合成（不落地音频文件），节奏与固件一致 |

细节、坑位与验收脚本见 [`pc/tomato-light-mvp/README.md`](pc/tomato-light-mvp/README.md)。
**exe 不入库**（仓根 `.gitignore` 的 `*.exe`），`build.cmd` 现场编。

### 📱 Android 端原生悬浮灯（`android/tomato-light/`，2026-12-18 方案 → 代码已落）

**代码已落并在 Android 12/15（API 31/35）模拟器实测通过。2026-12-19 拆成两个 flavor 出双包：正式版 `app-hw-release.apk`、MVP 演示版 `app-mvp-release.apk`（`com.aicu.tomato.mvp`，**不含任何连硬件代码**），包名不同可同机共存；v0.2.1 起同时承载**线 A P0（熄屏降频 / 崩溃日志 / 渲染看门狗 / 通知暂停继续）**与**线 B 手机侧灯控端口**，实测体积 正式版 **104,959 字节（102.5 KB）** / MVP **90,577 字节（88.5 KB）**（v0.2.0 的 73.1 KB 口径已作废：新增两个 API 面把 Kotlin stdlib 拉宽，且 MVP 仍打包 7.9 KB 的 `protocol.html`，B1 瘦身后可回收）。**本轮另补两项实机证据**：`adb shell am crash` 后崩溃日志落盘 793 B、通知「继续」键把 `专注已暂停 · 24:29` 推回 `专注中 · 24:20`；熄屏 30s 进程 CPU 从 590 jiffies 掉到 0。详见该目录 README 与 `doc/🟠-decision/17` §2.5**。

**2026-12-19 线 B 手机侧最小闭环落地**：`hw` flavor 增加灯地址设置 + HTTP 控灯（`LightPort` 端口双 flavor 实现，`hw` 真 HTTP / `mvp` no-op 桩），完成 A1 手填 IP 发 SET_MODE、A2 `/ping` 能力协商（无 caps 退 v1 最小集）、A3 限流 1 条/秒 + 同 mode 合并 + 重试复用 id、A6 超时标离线 60s 后重试 + 小点降级；网络全在独立线程、100ms 主循环零网络。`gradle assembleHwDebug assembleMvpDebug` 双包通过，flavor 隔离经 javap 反编译确认（mvp 桩无 `java.net.*`）。**灯要真亮仍需固件 v2.1.0 + 灯珠对版（另案）**；详见 `doc/🟠-decision/17` §4.1 与该目录 README。

| 维度 | 结论 |
|---|---|
| 形态 | `TYPE_APPLICATION_OVERLAY` 悬浮窗（PiP / 气泡 / 小组件均不满足"自绘 + 始终最前 + 无宿主 UI"） |
| 授权 | `SYSTEM_ALERT_WINDOW` 只能用户去系统设置开 → 一期必须有**引导页**（悬浮窗 / 电池不优化 / 自启动三项） |
| 常驻 | 前台服务 + 常驻通知；Android 14+ 必须声明 `foregroundServiceType`（**移植期第一大崩溃源**）；计时用 `elapsedRealtime()` |
| 模糊 | 两级降级：L1 伪磨砂（默认唯一主力，与 PC `draw_glass()` 同参数）+ L2 纯半透明（不透明度 <60% 或省电模式）。**系统 blur（L0）经用户拍板不做**，因此不接 `isCrossWindowBlurEnabled`；**不采屏**（不用 MediaProjection） |
| 版本 | **minSdk 31（Android 12）**——不是为吃系统模糊，而是砍掉旧版通知/前台服务双分支 |
| 与 PC 差异 | 贴边收条**改为收灯条**（左右→46dp 竖条、上下→横条，保留玻璃/状态色/呼吸，点一下回面板，拖离 30dp 还原）；红黄绿角标语义重映射为 静音 / 缩圆灯 / 关闭本轮，角标视觉 36dp、命中 48dp；**长按关闭角标 = 彻底收灯**；右下角抓手单指缩放（双指捏合同样保留） |
| 工程 | Kotlin 单模块、零第三方依赖、不引 Compose，实测 release APK **73.1 KB / 74,811 字节**（v0.2.0 `hw`，R8 + shrinkRes 后；MVP flavor 74,839 字节）；一期离线自持（`SharedPreferences`），不接母体，二期接 `LightPort`（协议见 `doc/🟠-decision/14`，权限边界见 `doc/🟠-decision/15`，下一版候选见 `doc/🟠-decision/16`） |
| 工程 | Kotlin 单模块、零第三方依赖、不引 Compose，实测 release APK **73.1 KB / 74,811 字节**（v0.2.0 hw，R8 + shrinkRes 后；MVP flavor 74,839 字节）；一期离线自持（`SharedPreferences`），不接母体，二期接 `LightPort`（协议见 `doc/🟠-decision/14`，权限边界见 `doc/🟠-decision/15`，下一版候选见 `doc/🟠-decision/16`，下一版候选见 `doc/🟠-decision/16`） |

**构建前置（已就位，2026-12-18 实测）**：JDK 17.0.21.1（Temurin）、commandline-tools 13114758、`platforms;android-35` / `build-tools;35.0.0` / `platform-tools`、Gradle 8.9，全在 `C:\Users\load\Android\`。`build.cmd` 自带这些路径，双击出 `app\build\outputs\apk\hw\release\app-hw-release.apk` 与 `...\mvp\release\app-mvp-release.apk` 两个包（增量约 27s，冷启约 1.5min；改单包用 `assembleHwRelease` / `assembleMvpRelease`）。**不要求 Android Studio**。
**已拍板项**（2026-12-18）：Q1 本机出 APK / Q2 minSdk 31 / Q3 不做系统真模糊。Q4–Q6 按倾向先实现（圆灯 72dp、下限 56dp；关闭=只关本轮回待机；knowledge 教案另开一轮）。

### ✅ 已落地（2026-12-17，P1–P9 核心层 + Web 调试台 P7）

| 序 | 模块（`core/`） | 能力 | 验收证据 |
|---|---|---|---|
| P1 | `method-state.js` | 阶段/事件/迁移状态机；每次迁移记 `seq/at/event/from/to/actor/reason`；长休节拍、计划完成、skip 不计番茄 | `test_method_core.js` P1a–P1c |
| P2 | `method-ports.js` | 六端口契约 + 五种语义场景；硬件字段（rgb/pwm/gpio/frame…）入场景直接拒绝 | P2a–P2b + `test_method_static.js` S3/S4 |
| P3 | `method-mock.js` | 模拟灯光（离线/failNext）/声音/通知（三段推进）/内存设备登记；无硬件跑通全流程 | P3a–P3c、P4 |
| P4 | `method-coordinator.js` | 准备/开始/暂停/恢复/跳过/结束/中止/重置；迁移→进度→动作→各端口独立投递；`web` P7 面板可点 | P4 + `web/app.js` P7 |
| P5 | `method-records.js` | 四来源记录；默认 manual+state_machine 自动确认，设备/外部先候选；规则可注入；`valid` 只算 confirmed | P5 |
| P6 | `method-progress.js` | 任务/会话（暂停区间、中断、actualMs 扣暂停）；区间重叠查询；`buildGantt` 与查询同源；`createProgressView` 端口适配 | P6、P4 甘特断言 |
| P7 | `method-coordinator.js` | 通知回执链：发送→回执→ACK（未回执不许 ACK）；超时重试、重试耗尽进错误通道 | P7、P7b |
| P8 | `tomato-light-adapter.js`（边界外）+ coordinator 对账 | 场景→`light.js` 光对象→`toCommand` 协议形状（唯一适配器，属番茄灯侧）；离线/状态冲突只对账不回滚；设备事件去重成候选 | P8a–P8d、`test_method_static.js` S4 |
| P9 | `method-focus.js` | 三档（full/focused/minimal）只缩放灯光/声音/通知/记录展示，不改计时、记录、进度 | P9a–P9b |
| P10 | `method-host.js` + 八模块自包含边界 | 计时驱动（注入式 schedule/cancel + 手动 pump）；持久化（exportState/importState + storage save/load/clear）；母体八模块零外部 require、可原样搬出 | `test_method_host.js` H1–H5、`test_method_static.js` S2/S6 |
| P11 | `method-integration.js` + `pc/method-daemon.js` + `web/method-client.js` + `web/method-api.html/js` | **Integration API v1**：令牌鉴权、`clientId/seq` 幂等、事件白名单（禁 `stage-timeout`/`fault`）、任务/专注力/通知回执/设备事件、GET 查询、SSE、静态控制台；PC 局域网宿主零依赖 Node，文件持久化 + 重启恢复 | `test_method_platform.js` P1/P4/P5 |
| P12 | `method-authoring.js` | **Authoring API v1**：manifest 校验（schema/id/version/kind/槽位/order/钩子）；封禁状态机字段（`E_SEALED`）与硬件字段（`E_L3`）；alert 场景不可降级（`E_ALERT`）；`wrapLightPort` / `wrapNotificationPort` 投递边界投影；启停按 order 叠加；替换/导入原子校验；钩子 v1 只留痕 | `test_method_platform.js` P2/P3/P4 |

> 草案默认值：时长 25/5/15 每 4 个长休、`colorRole→色` 色板、`priority→数字`、三档缩放系数、默认确认来源——均为 H37 §11 未决项的**可覆盖默认值**（经 `policy` / `rules` / `focusLevel` / 适配器 opts 注入）。P8 真机 `transport` 留注入点，当前默认本地 sink，未接真实总线。

## 💡 一灯多 App（`apps/`，2026-12-16 新增）

一盏灯同一时刻只有一个亮度，但可以同时是多个 App 诉求的函数。这条能力分三层落地，
判据见 [apps/README.md](apps/README.md)（灯是**可合成信道**，不是排他引脚）：

| 层 | 文件 | 职责 |
|---|---|---|
| 原语 | `core/light.js` | 感知亮度 → 占空比 → 10 bit 电平（gamma 2.2 + 死区）；六类曲线求值 |
| 合流 | `core/light-mixer.js` | N 路诉求 → 1 路：优先级 → 同层取 max → 交叉淡入 → `trace()` 可追溯 |
| 预设 | `core/app-presets.js` | 12 个 App 的声明式配置（曲线 + 时长 + 优先级 + 硬件门槛） |
| 包络 | `core/light-mixer.js` 的 modifiers | 整体乘系数（`mul`）/ 整体钳上限（`ceil`），**先 mul 后 ceil**；对 idle 同样生效 |
| 记录 | `core/sensor-record.js` | 定长 16 字节记录 + 三态无效值（`VALID`/`INVALID`/`NOT_MEASURED`），非法组合直接抛错 |
| 缓冲 | `core/record-buffer.js` | 缓存域（覆盖最旧）/ 证据域（拒收告警）+ 丢弃留痕（`droppedCount`/`gapRanges`/`gapBefore`） |
| 同意 | `core/consent-gate.js` | 只能由数据主体授权；物理撤回独立入口；未同意记 `NOT_MEASURED + NO_CONSENT` |
| 时序 | `core/sample-arbiter.js` | 采样窗口与调光窗口统一分配（`B11 §3.4` 代码化）+ 让路钳制 `superpose()` |
| **覆盖层** | `core/config-layers.js` | 谁能改什么（`SEALED` 清单）/ 单条 `diff` / 数值取更严者 / 叶子级合流（嵌套与点路径两种写法）/ 编辑日志带 `layer`+`seq`；宿主 `configOf()` 已接线 |
| **环境光包络** | `core/daylight.js` | 日出日落（NOAA 简化式，离线可算）+ 天气系数 → `ceil` 压上限、`mul` 整体收、`warm` 偏暖；拿不到天气显式标降级 |
| **空闲窗口** | `core/idle-window.js` | 主 App 长占用期间，副 App 借它暗下去的静默段；不推迟主 App 结束、不改主 App 曲线、借不到就给时刻 |
| **配置留痕** | `core/config-snapshot.js` | 先封印后生效、hash 链 + `seq` 连续校验、从留痕重放、容量截断显式标记 |
| **信任** | `core/app-trust.js` | 包字节布局 + 真 ECDSA 验签 + 两级信任（claimed 只提示、verified 才授权）；红档的唯一入口 |
| **错误** | `core/err-catalog.js` | 26 条码收拢成数据表（会话/配对/广播/宿主/通道五段）+ `evaluate(ctx)` 全量求值出三档 |
| **通道** | `core/err-channel.js` | 先封印后发送、去重窗口、FATAL 独立队列、下行 `ref_uid` 配对、`CORRECT` 进待决不直接生效 |
| **宿主** | `core/app-host.js` | **把 manifest 装成会亮的灯**：全量校验→原子替换→按 priority 仲裁灯权→逐帧产出 `toCommand`；宿主中断盖一切；失败 3 次自动回滚 |

**与写权仲裁的分工**：`write-arbiter` 决定"谁有权提交诉求"，`light-mixer` 决定"诉求怎么压成一条"，`light` 决定"这条是多少占空比"。三层不许合并。

**`app-host` 是第四个不同的问题**：它决定"这一帧是谁在跑"。`write-arbiter` 管的是跨进程/跨终端的写权（租约 + seq + CAS），`app-host` 管的是单进程内存里"谁拿着灯"——**两者刻意不复用**：把租约和 CAS 塞进宿主内，只会让一个本来确定的比较变成一堆时序问题。

**宿主已能真跑**：`web/index.html` 的 P6 面板装载 `apps/user/*/manifest.json`，preset 型直接跑（不写一行 JS），page/hybrid 型进 `sandbox="allow-scripts"` 的 iframe 走 postMessage。七类运行期证据都在 trace 里：`install` / `run` / `run.preempt` / `run.refused` / `abort` / `expire` / `auto_rollback`。
知识依据：`H21`（合流）· `H23`（断连续跑）· `H24`（满载留痕）· `H25`（三主体与"测不到"）· `B11 §3.4`（采样窗口）。记录与采样时序的完整规格见 [apps/RECORD-SPEC.md](apps/RECORD-SPEC.md)；用户可改造到哪一层、色盲怎么改，见 [apps/CUSTOM-SPEC.md](apps/CUSTOM-SPEC.md)。

## 📚 关联知识教案

全部来自 `knowledge/I-项目专题/TM-TheTomatoLight4Wechat/`（6 份）：

| 教案 | 对应 core | 层级 |
|---|---|---|
| TM-COG01 注意力残留与任务切换代价 | cognition.js | 🟣 |
| TM-COG02 番茄工作法与超日节律 | session-model.js | 🟠 |
| TM-MEAS01 效率指标的效度与古德哈特定律 | efficiency.js | 🟣 |
| TM-SENSOR01 事件帧解码与离线缓存同步 | ble-source.js | 🔵 |
| TM-STAT01 ABC 分档的统计口径 | efficiency.js | 🟣 |
| TM-WIT01 本地优先与端侧见证链 | witness-store.js | 🟠 |

---

## 🚀 本地调试

```bash
# 1. 启动零依赖静态服务器（Node 原生 http）
node web/serve.js [port]    # 默认 8080

# 2. 浏览器打开 http://localhost:8080/

# 3. 跑 36 个 Node 测试（718 项断言全绿）
node tests/run_all.js

# 4. 重新打包 core/ → web/core.bundle.js
node web/build.js
#    或只比对 bundle 是否与源码一致（不一致非 0 退出，CI/改 core 后自检）
node web/build.js --check

# 5. PC 局域网宿主（母体 + Integration/Authoring API + API 控制台）
node pc/method-daemon.js --port 8787
#    启动后打开打印的 http://<局域网IP>:8787/method-api.html?token=...
```

---

## 🗂️ 目录

```
tomato/html/
├── core/           ← 🔵🟠🟣 三层中立内核 + 番茄工作法母体八模块 method-* + 平台层 method-integration/authoring + 边界外适配器 tomato-light-adapter（50 个 .js，零 wx.* 依赖）
├── tools/          ← check-app.js：自制 App 离线校验（CUSTOM-SPEC §17 步骤 3）
├── apps/           ← 一灯多 App 承载层：意图说明 + 预设入口 + 记录规格 + 改造边界（README.md / RECORD-SPEC.md / CUSTOM-SPEC.md）
├── web/            ← 本地 HTML 调试台（index.html + app.js + page-bridge.js + serve.js + build.js）+ 平台 API 控制台（method-api.html/js + method-client.js）
├── pc/             ← proc-daemon + proc-worker（PC 端进程守护）+ method-daemon.js（番茄工作法母体 PC 局域网宿主；运行数据 pc/data/ 不入库）
├── android/        ← 📱 安卓端**原生悬浮灯**形态（与 pc/ 同级；Kotlin 单模块零依赖，release APK 73.1 KB，`hw` / `mvp` 双包可共存，图标 / 协议页 / 版本号齐备，见 doc/🟠-decision/13）
├── android/        ← 📱 安卓端**原生悬浮灯**形态（与 pc/ 同级；Kotlin 单模块零依赖，release APK 73.1 KB、hw/mvp 双包可共存，图标/协议页/版本号齐备，见 doc/🟠-decision/13）
│                       └ tomato-light/ ← 悬浮窗 + 自绘玻璃 + 前台服务 + 授权引导页；不接母体，二期接 LightPort
├── tests/          ← 36 个 Node 测试套件（718 项全绿）
│                       └ dual-control / handoff / broadcast / pairing 的"为什么"见主仓 knowledge/H26（复制呈现）、H27（目标态双控）
├── _archive/wechat-miniprogram/ ← 🏛️ 原微信小程序（pages/ + app.json + test_focus.js）
├── app.js          ← 保留（无 wx.* 引用）
└── CHANGELOG.md / README.md / TASKS.md / LICENSE / .gitignore

> 历史说明：原 `doc/` 和 `_reference/` 目录已于 2026-12-15 统一归档到 tomato 根目录 `doc/` 三层截断 + 外部归档 `_archive/tomato-history/`。
```
