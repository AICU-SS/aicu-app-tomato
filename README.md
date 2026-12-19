# aicu-app-tomato — 番茄灯应用仓（app 级子仓）

> 结构规约：**app 目录本身就是 git 根**。本仓包含该 app 的全部代码，不再拆成
> `-fw` / `-wechat` 多个独立仓。
> 立档：2026-12-15（文档治理 Phase B 前置 · 仓结构归并）。

## 1. 目录分工

| 目录 | 内容 |
|---|---|
| `fw/` | 番茄灯固件 + C6 通用固件（Level 1 起步），含 `Firmware/now/v2.0.0/` 与 PC 模拟器 |
| `html/` | HTML 调试台 + 协议级 mock + `apps/` 一灯多 App 承载层（无硬件可开发）+ **PC 端原生 exe**（`html/pc/tomato-light-mvp/`）+ **安卓端原生悬浮灯**（`html/android/tomato-light/`，v0.2.1 代码已落并上机：正式版 97.6 KB / MVP 87.4 KB）|
| `wechat/` | 预留（当前为空目录；小程序侧未落地）|
| `doc/` | 📚 三层截断规约文档入口（2026-12-15 从 fw/doc/ 和 html/ 统一归组）|

## 📚 文档入口

> 🧭 **待做事项**：[NEXT-STEPS.md](NEXT-STEPS.md)（P0 阻塞 → P1 功能 → P2 文档修正，含验收判据）

所有参考文档统一在 [doc/](./doc/) 三层截断目录：
- [🔵-physical/pinout](doc/🔵-physical/01-pinout.md) · 物理层 GPIO 分配
- [🟠-decision/设计决策](doc/🟠-decision/02-设计决策规约.md) · 架构决策规约（含 §9 多源融合：同量纲异源渠道分区，2026-12-15 新增）
- [🟠-decision/sim测试](doc/🟠-decision/03-sim测试规约.md) · sim 架构与测试规约
- [🟠-decision/自检清单](doc/🟠-decision/04-自检清单规约.md) · 固件抽象纪律自检
- [🟠-decision/蓝牙观察通道](doc/🟠-decision/12-蓝牙观察通道-A方案边界.md) · BLE observe A 方案：只观察不控制 / 纯广播预留连接 / 母体 Wi-Fi 下发档位
- [🟠-decision/安卓端原生悬浮灯](doc/🟠-decision/13-安卓端原生悬浮灯-方案边界.md) · 悬浮窗形态判据 / 三项授权与前台服务 / 模糊两级（拍板不做系统 blur、不采屏）/ 与 PC 版差异 / 已拍板 minSdk 31 + 本机出 APK / 未决 Q4–Q6
- [🟠-decision/灯控端口规约](doc/🟠-decision/14-灯控端口规约-三端传输抽象.md) · 语义一份传输三份 / 只发 CMD_SET_MODE / 前向兼容与四级发现 / 固件 strstr 三红线
- [🟠-decision/安卓系统能力边界](doc/🟠-decision/15-安卓系统能力边界-蓝牙WiFi与本地网络.md) · 权限矩阵 31–36 / BLE 前台短扫 / Android 16 本地网络权限会断链
- [🟠-decision/后续版本功能路线](doc/🟠-decision/16-后续版本功能路线-候选池.md) · H/F/V/E 候选池（非待办）/ 只做一个就做 H1+H2
- [🟠-decision/安卓MVP优化与固件手机适配进度表](doc/🟠-decision/17-安卓MVP优化与固件手机适配进度表.md) · 线 A 安卓优化 + 线 B 固件版本 · 手机适配 A1–A7 · §2.5 线 A P0 四项已落码并上机（模拟器）· §4.1 手机侧 A1/A2/A3/A6 已落码
- [知识教案/B15 能量收集与无源节点](../aicu-ss/knowledge/B-电子工程/B15-能量收集与无源自供电节点.md) · 无源门铃归属 / 主灯不可无源判据 / 未来无源按钮节点准入边界
- [知识教案/B16 无线范式横评](../aicu-ss/knowledge/B-电子工程/B16-无线范式横评-从BLE4.0到WiFi-Zigbee-Thread.md) · BLE 4.0 服务基线 / 5.0–6.1 演进 / Wi-Fi·Zigbee·Thread·Matter 对照 / 通道选型判据
- [🟣-产品/使用手册](doc/🟣-产品/01-使用手册.md) · 用户使用说明
- 历史设计文档已移至主仓外部归档 `_archive/tomato-history/`
- 抽 knowledge 教案已写入 `aicu-ss/knowledge/I-项目专题/TW-番茄灯/`
- 专注力 / 信息降级已抽象升格：`aicu-ss/knowledge/H-架构与组织/H33-专注力即观测维度的收窄.md`（2026-12-16）
- 番茄工作法母体 × 子体架构：[`../aicu-ss/knowledge/H-架构与组织/H37-母体与子体-番茄工作法如何经抽象端口协调番茄灯等执行子体.md`](../aicu-ss/knowledge/H-架构与组织/H37-母体与子体-番茄工作法如何经抽象端口协调番茄灯等执行子体.md)（2026-12-17）
- 母体独立运行使用说明：[`doc/🟣-产品/02-母体独立运行使用说明.md`](doc/🟣-产品/02-母体独立运行使用说明.md)（工作流 / 传感器 / 高效工作；Web 控制台开头亦有置顶工作流）

## 🍅 番茄工作法母体 × 子体（2026-12-17 立）

**定位**：番茄工作法是**领域母体**（运行于手机端 APP，本仓 `html/` 承载母体核心与宿主）；番茄灯、声音、通知、习惯记录、任务进度/甘特图是**执行子体**。番茄灯在概念上属于番茄工作法体系（脱胎于它、服务于它），但硬件**不做严格番茄钟 if 限制**——固件只提供通用能力，脱离母体仍是一盏可用的普通灯。

- 原理教案：主仓 [`H37-母体与子体`](../aicu-ss/knowledge/H-架构与组织/H37-母体与子体-番茄工作法如何经抽象端口协调番茄灯等执行子体.md)（职责边界 / 分层架构 / 端口契约 / 三层状态 / 未决项）
- 边界一句话：**规则归母体，能力归子体，二者经抽象端口对话**。依赖方向固定为 `界面 → 应用编排 → 领域核心 → 抽象端口 ← 具体子体实现`；母体依赖 `LightPort` 等端口，不认识具体灯、协议、引脚。
- 落点：母体核心与端口在 `html/core/`（母体八模块 `method-*.js` 零外部依赖、可原样搬出；番茄灯适配器 `tomato-light-adapter.js` 在母体边界外；宿主计时/持久化接口在 `method-host.js`）+ `html/web/` 宿主与页面、规约在 `doc/`、番茄灯固件边界在 `fw/`。番茄工作法可脱离番茄灯单独使用（默认 mock 子体）；未来独立运营时八模块可整体迁出到组外独立仓。各级详情见 `html/README.md` / `fw/README.md` / `doc/README.md`。

**开发计划（落地顺序）**

| 序 | 阶段 | 落点 | 验收 |
|---|---|---|---|
| P1 | 状态机与事件表 | `html/core/` + `doc/` | 迁移与事件可断言；每次迁移记原因/时间/操作者 |
| P2 | 端口契约（6 个端口 + 场景对象） | `html/core/` | 领域核心零协议/型号/引脚依赖（静态检查） |
| P3 | 本地模拟灯光/声音 | `html/core/` + `html/web/` | 无硬件也能跑通整套流程 |
| P4 | 手动开始、暂停、完成 | `html/core/` + `html/web/` | 事件驱动；状态机判定“完成一个番茄” |
| P5 | 习惯记录 | `html/core/` | 设备上报只形成候选；规则确认后才计入 |
| P6 | 查询与甘特图 | `html/core/` + `html/web/` | 甘特图读同一份会话数据，不另建独立进度源 |
| P7 | 通知回执链 | `html/core/` | 发送 → 回执 → ACK；投递状态可追溯、重复事件可去重 |
| P8 | 真机灯光接入与对账 | `html/core/tomato-light-adapter.js`（灯侧边界外）+ `fw/` 现有协议 | 离线/回执丢失/状态冲突可对账，业务不回滚 |
| P9 | 专注力缩放 | `html/core/` | 收窄观测维度可断言，数据不丢 |
| P10 | 自包含包（可跳出） | `html/core/method-*.js` 八模块（含宿主接口 `method-host.js`）+ 灯适配器 `tomato-light-adapter.js` 移出母体边界 | 八模块零外部依赖、原样复制可独立运行 + 持久化；未来独立运营可整体迁出（暂不搬目录） |
| P11 | 平台型母体·标准接入接口 + PC 局域网宿主 | `html/core/method-integration.js` + `html/pc/method-daemon.js` + `html/web/method-client.js` + `method-api.html` | 令牌 + `clientId/seq` 幂等；事件接口/查询接口/SSE；PC 常驻宿主文件持久化，重启恢复 |
| P12 | 平台型母体·扩展开发接口 | `html/core/method-authoring.js`（JSON manifest 校验/编译/槽位/观察钩子/生命周期） | 用户可自行编写与启停规则扩展；不能改状态机、不能碰硬件字段、alert 不可降级；生命周期原子替换 |

> 未决项（权威计时位置 / 多灯协同 / 声音来源 / 习惯确认规则 / 离线恢复 / 甘特图粒度 / 专注力档位 / 错误恢复入口）见 H37 §11，**拍板前不写死**。

> **进度（2026-12-17）**：P1–P9 核心层 + P10 可跳出自包含包 + **P11/P12 平台化**——`html/core/method-*.js` 八模块（状态机 / 端口契约 / 专注力 / 模拟子体 / 习惯记录 / 进度甘特 / 母体编排 / 宿主接口 `method-host`）+ 平台层（`method-integration` 标准接入接口、`method-authoring` 扩展开发接口）+ 番茄灯边界外适配器 `html/core/tomato-light-adapter.js` + PC 局域网宿主 `html/pc/method-daemon.js`（`/api/events`、查询、SSE、扩展 API、静态控制台）+ `html/web/` P7 调试台与 `method-api.html` API 控制台；`html` 侧测试 **36 套 718 项全绿**。母体八模块只互相 require、零外部依赖，可原样搬出独立运营（不启动番茄灯时用 mock 子体 + 宿主时钟/持久化即可单独使用）；当前暂不搬目录。P8 真机 `transport` 留注入点（当前默认本地 sink + mock 灯光，未接真实总线）；H37 §11 未决项以可覆盖默认值处理。能力清单见 [`html/README.md`](html/README.md)，接口规约见 `doc/🟠-decision/11-番茄工作法母体状态机与端口规约.md` §12–§15。

## 2. 仓结构变更说明（2026-12-15）

本仓由两个独立仓合并而来：

| 原仓 | 原远端 | 并入位置 | 历史 |
|---|---|---|---|
| aicu-app-tomato-fw | `gitee.com/aicu-ss/aicu-app-tomato-fw` | `fw/` | **已改名为 `aicu-app-tomato`**（2026-12-16），旧名保留为重定向别名 |
| aicu-app-tomato-wechat | `gitee.com/aicu-ss/aicu-app-tomato-wechat` | `html/` | 远端保留但**不再使用**，不挂本地 |

**远端纪律**：本仓的唯一远端是 `gitee.com/aicu-ss/aicu-app-tomato`，不配置任何旧仓 remote。旧的 `-fw` / `-wechat` 一律不再挂、不再推、不再从它们 clone。**远端接管做法**：新结构 root-commit force push 覆盖旧 master，旧 master 先存为 `legacy/fw-html-history-2026-12-16` 分支留档。

两处历史遗留问题在此一并记录：

1. **命名错位**：本地目录一直叫 `html/`，远端仓却叫 `aicu-app-tomato-wechat`。合并后以**本地目录名 `html/` 为准**（它装的是 HTML 调试台，不是小程序）。
2. **`wechat/` 是空目录**：git 不跟踪空目录，它不会进入版本库，只是文件系统残留。小程序侧真正动工时再决定是复用它还是另起。

**代价**：合并采用"重开初始提交"而非 subtree（CONSTRAINTS §一.1 禁 subtree/submodule），逐行历史不连续。旧仓 `.git` 已完整备份至
`AICU-SS/_archive/merged-repos-2026-12-15/`。远端旧 master 另存为 `legacy/fw-html-history-2026-12-16` 分支。

## 3. 常用入口

```powershell
# 固件模拟器（PC，无需 ESP32 工具链）
cd fw/Firmware/now/v2.0.0/sim
make test          # 6 场景 + 断言测试
make test-api      # 47 断言，含 SHA-256 KAT v1 12 向量 + RC 积分自然触发

# Phase 2：CSV 双源（硬件 DHT11 单总线 + WiFi Open-Meteo）喂入
#   注：实物 DHT11 只出整数温湿度；CSV 喂的是浮点（15.0/14.8），
#   即仿真按 DHT22 精度建模。输出串里的 "DHT22=" 是仿真标签，不代表实物型号。
mingw32-make sim
./aicu-sim.exe --inject-csv data/shanghai_temp_2026-11-12.csv --clock 10x --duration 5

# 无硬件调试台
cd html
node web/serve.js  # 选 mock 通道

# PC 局域网宿主（番茄工作法母体 + 标准接入接口 + 扩展开发接口 + 静态 API 控制台）
node html/pc/method-daemon.js --port 8787
# 启动后按打印的局域网地址打开 /method-api.html?token=...

# PC 端原生 exe（番茄灯 MVP 桌面形态，纯 Win32，不依赖 Node）
cd html/pc/tomato-light-mvp
build.cmd                  # 产物 TomatoLight-MVP.exe（约 48 KB；*.exe 不入库）
```

## 4. 与主仓的关系

- `specs/`（主仓）只读：`aicu_bus_protocol.h` 等契约头文件，本仓只消费不改。
- `impl/`（主仓）是公共实现母版：`fw/Firmware/now/v2.0.0/sim/sha256.c` 与 `sim/sha256.h` 是它的抄本，由 `vendor_impl.ps1` 同步。
- `sim/stub_sha256.h` 保留为 **mbedtls 签名适配层**（转调 vendored `sha256.h`），算法不再在本仓存第二份；真机走 ESP32 自带 mbedtls。
- `sim/Makefile` 的 `SPECS_DIR` 默认指向本仓 `fw/.vendor/specs/`（协议头抄本），母版在主仓 `specs/`，由 `vendor_impl.ps1` 同步与校验；CI 因此不依赖主仓路径。

---

## 5. 许可

本仓采用 **Apache License 2.0**，与主仓 `aicu-ss` 同一许可、同一署名，全文见 [`LICENSE`](LICENSE)。

```
Copyright (c) 2026 悦和美物（YinHarmonoy，chider）
```

改本仓文件即视为按 Apache 2.0 第 5 条向本项目提交贡献。
