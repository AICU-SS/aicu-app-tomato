# tomato 文档入口

本目录是 **aicu-app-tomato**（番茄灯 v2.0.0）所有参考文档的权威集中地。
参考 cane（aicu-app-cane）的三层截断模式，按 CONTROL 规约 / 产品手册 / 历史参考 分组。

## 🧾 治理（跨三层，不属某一份规约）

| 文件 | 内容 | 维护约定 |
|---|---|---|
| [待决事项一览.md](待决事项一览.md) | **按阻塞类型重排全部未决项**：🧩 软件现在就能做（S1–S7）· 🔌 在等硬件（H1–H6）· 已闭环备查 | 只放前两类；❓ 需拍板的取舍不落文档，逐轮对话处理。做完删行，不堆"已完成" |

## 🔵 物理层（CONTROL：改此章 = 必须同步改 fw）

| 文件 | 内容 | 改动需同步 |
|---|---|---|
| [01-pinout.md](🔵-physical/01-pinout.md) | GPIO 引脚分配 | `Firmware/now/v2.0.0/c6/config.h` |
| [02-ESP32-C6-IO规划.md](🔵-physical/02-ESP32-C6-IO规划.md) | **ESP32-C6 物理 GPIO 总数/可用数/片选规则/strapping 坑/满配 IO 预算** | 所有 ESP32-C6 硬件规划 |
| [02-模拟器说明书.md](🔵-physical/02-模拟器说明书.md) | **PC C 模拟器 + HTML 模拟器**：C 侧 `test_api.cpp` / HTML 侧 **713 断言（35 套件）** / CSV 双源融合 / 边界纪律 | `Firmware/now/v2.0.0/sim/*.cpp` / html/core/*.js |
| [03-资源占用与共享模型.md](🔵-physical/03-资源占用与共享模型.md) | **电/引脚/数据三分类 · 单写多读 · 写权仲裁归哪层 · push/pull 分工 · 唤醒占空比功耗账** | 不改引脚，无需同步 `config.h`；写权协议落地时同步 `HttpEventsApi.*` 与 `html/pc/*` |
| [04-IO占用与复用清单.md](🔵-physical/04-IO占用与复用清单.md) | **已占 6 根脚各在产出什么 · 逐传感器能做什么/做不到什么 · 复用判定表 · 长占用 App 的副 App 四条通道与场景清单** | 不改引脚，无需同步 `config.h` |
| [05-接收通道增补.md](🔵-physical/05-接收通道增补.md) | **数字脚富裕但 ADC 不富裕 · 四类引脚账目 · 接收通道候选与贡献排序 · 最小增补包 4 根（I2C + 第二键 + 旋钮）· 三个不加（触摸/NFC/麦克风录音）· 按键不走移位寄存器 · 每通道必进记录** | 5 根最小包已定；落地时回写 `02-ESP32-C6-IO规划.md` |
| [05-双灯无缝接续.md](🟠-decision/05-双灯无缝接续.md) | **两盏灯两台设备：迁移 vs 复制呈现 · session/intent/presentation 三分 · 幂等键 + epoch 围栏 + remaining 重锚 · 8 行失效模式表 · 书房→走廊→工作室时间线** | `html/core/handoff.js`（23 项断言）+ `html/core/dual-control.js`（45 项断言）；教案化：主仓 `knowledge/H26`（复制呈现）· `H27`（目标态双控） |
| [06-家人群广播与免打扰.md](🟠-decision/06-家人群广播与免打扰.md) | **第三个面 observe · 广播键是"人"不是"灯" · 四档 dnd/maybe/free/unknown · 5 分钟向上量化 · 跨档才发 + 30s 防抖 · 未知不等于空闲 · 家人脱敏视图 · 灯上只用缀点** | `html/core/broadcast.js`（35 项断言） |
| [08-错误通道与错误模块.md](🟠-decision/08-错误通道与错误模块.md) | **错误通道本仓落点**：错误=会话/协作失配 · `REASON`/`TAP_REASON`/`mustRecord` 是 catalog 雏形要收拢 · APP 级 HTTP 三端 · 三端下行冲突复刻"离线更严者胜" · 上报前必须先有账本记录 · 私有码段 `0x1xxx` | ✅ 已落 `html/core/err-catalog.js`（27 条码，五段）+ `err-channel.js`（31 项断言）；不改 `dual-control.js` |
| [09-信息降级与溢出.md](🟠-decision/09-信息降级与溢出.md) | **聚焦时次要信息怎么让位**：Win 11 三层（折叠省布局 / 溢出省空间 / `x:Load` 才省内存，代价 600B/元素）· 断点按"能看清多少"不按物理尺寸 · 同行四级（LVGL hidden≠省内存 / 墨水屏双稳态"不刷=零成本" / 航空 REJ1-REJ2 离散档 / 汽车 progressive disclosure）· **稀缺的是通道/槽位不是像素面积**（§4 修正）· 收起是有损的（停采样=数据不存在）· 判据是"能不能等"不是"放不下" · 安全/授权/必打断三类不许进溢出 | 📋 机制已调研，规约未落码；抽象已升主仓 `H33`；具体缩哪些对象/场景另议；疑问见 §7 |
| [10-旋钮抽象与档位表.md](🟠-decision/10-旋钮抽象与档位表.md) | **无极调档该做成一个模块还是两个**：不做两个，做「旋钮抽象 + 可配置档位表」（表空=无极、表满=分段）· 三层驱动/抽象/绑定 · **物理段落 vs 虚拟吸附**（双重吸附 = 拧两格才动一下）· 吸附必须带滞回（同 `B01`）· **无极只能用于连续量，离散语义必须吸附**（否则双控对不齐、快照被噪声淹没）· 专注力离散 / 强度无极 · 权限靠物理在场不靠账号 | 📋 抽象已定，代码未落（`core/knob.js` 待写）；疑问 4 条 |
| [11-番茄工作法母体状态机与端口规约.md](🟠-decision/11-番茄工作法母体状态机与端口规约.md) | **番茄工作法母体草案（H37）**：阶段/11 事件迁移表 · 迁移必记 `seq/at/event/from/to/actor/reason` · 六端口契约 · 语义场景拒硬件字段 · 三层状态（领域/调度/设备）· 回执链与错误码 · 草案默认值（可注入覆盖）· 固件边界 · **P10 宿主接口（计时驱动/持久化）与可跳出边界** · **P11/P12 平台型母体：Integration API v1（令牌 + seq 幂等 + 事件白名单 + 查询/SSE）· Authoring API v1（JSON manifest 槽位/观察钩子/生命周期/封禁边界）· PC 局域网宿主** | ✅ 已落 `html/core/method-*.js` 八模块（含 `method-host.js`）+ 平台层 `method-integration.js` / `method-authoring.js` + 番茄灯边界外适配器 `tomato-light-adapter.js` + PC 宿主 `html/pc/method-daemon.js` + `html/web/` P7 面板与 `method-api.html` API 控制台；`html/tests/test_method_core.js`（19 项）+ `test_method_host.js`（5 项）+ `test_method_static.js`（6 项）+ `test_method_platform.js`（5 项）；未决 8 项未写死 |
| [12-蓝牙观察通道-A方案边界.md](🟠-decision/12-蓝牙观察通道-A方案边界.md) | **BLE observe 通道 A 方案**：BLE 只观察不控制，控灯走 Wi-Fi · 先纯广播预留连接 · 档位由母体经 Wi-Fi 下发、固件缓存后广播，离 Wi-Fi 退 `unknown` · 广播只带档位/名字/UUID，不带 sessionId/倒计时/环境光 · GATT 骨架留只读不开写 · 环境光本机短科普不上 BLE | ⬜ 文档层决策，BLE 未落码；四档 BAND 复用 `html/core/broadcast.js`（35 项断言） |
| [13-安卓端原生悬浮灯-方案边界.md](🟠-decision/13-安卓端原生悬浮灯-方案边界.md) | **安卓端原生形态**：形态判据（悬浮窗 vs PiP/气泡/小组件）· 三项授权与前台服务类型（14+ 崩溃源）· 模糊两级（L1 伪磨砂 / L2 纯半透明；系统 blur 拍板不做，**不采屏**）· 与 PC 版逐项差异（不做贴边收条，改缩圆灯）· 计时 elapsedRealtime 与强杀恢复 · 验收 11 条 · 已拍板 minSdk 31 / 本机出 APK | 📋 方案已立，代码已落并上机（`html/android/tomato-light/`）；贴边收条已被后续实现推翻 |
| [14-灯控端口规约-三端传输抽象.md](🟠-decision/14-灯控端口规约-三端传输抽象.md) | **灯控的唯一真源**：语义一份、传输三份（HTML/PC/Android 互不 import）· 只发 `CMD_SET_MODE` + `mode` 0–3 值表 · `v/paused/id/src` 前向兼容字段 · 只加不改 / 未知字段忽略 / 未知命令显式拒绝 / 能力表协商 · 发现四级（缓存→mDNS→UDP 40404→手填）· 7 行降级表 · **固件 `strstr` 三条红线**（不发多位 cmd、字符串不撞 token、数字别成子串） | 👀 规约已立；固件 T1–T3 与 App T4–T6 待落码 |
| [15-安卓系统能力边界-蓝牙WiFi与本地网络.md](🟠-decision/15-安卓系统能力边界-蓝牙WiFi与本地网络.md) | **平台事实**：权限矩阵（API 31–36）· BLE 只做前台短扫（5 次/30s 配额、14+ 后台要 `connectedDevice`）· 不读系统 WiFi 扫描列表（定位权限 + 节流 + 无用）· 局域网 HTTP 在 targetSdk ≤35 零权限 · **Android 16 本地网络权限会断链** · 悬浮窗能力边界 · 12 条向后兼容体检表 | 📋 事实与取舍已定；升 targetSdk 36 时按 §4 三步补 |
| [16-后续版本功能路线-候选池.md](🟠-decision/16-后续版本功能路线-候选池.md) | **候选池（非待办）**：硬件联动 H1–H6（固件灯效 → App 真发命令 → 发现四级 → 回读 → 断连降级 → BLE 观察）· 专注完整性 F1–F6（长休息/统计/标签/勿扰）· 观感 V1–V7 · 工程 E1–E6 · 五条明确不做 · 结论"只做一个就做 H1+H2" |
| [17-安卓MVP优化与固件手机适配进度表.md](🟠-decision/17-安卓MVP优化与固件手机适配进度表.md) | **两条线的合成时间线**：线 A 安卓 MVP 优化（P0 熄屏降频/崩溃日志/看门狗/通知快捷 · P1 MVP 瘦身/许可入口/版本口径/捏合真机验证）· 线 B 固件 v2.1.0→v2.4.0（灯效执行层 → 能力表+限流+幂等 → 发现+回读 → JSON 解析 → 上行事件）· 手机适配进度表 A1–A7 · **四条拍板前置**（curve 与 14 档互斥 / 亮度谁来算 / 缺 INTERNET 与明文例外 / 灯珠实物分段）| 🔶 v0.2.1 合并后现状：线 A P0 四项已落码（A1/A2/A4 模拟器实测，A3 欠假异常注入，§2.5）；手机侧 A1/A2/A3/A6 已落码（hw flavor，§4.1）；MVP 88.5 KB / hw 102.5 KB；A4/A5/A7 + 固件侧全部待做 |
| [07-设备标签与一灯一会话.md](🟠-decision/07-设备标签与一灯一会话.md) | **作废 5 档位号 · 三样东西各归各位（会话/昵称/一次性在场凭证）· 广播键下沉到 session · 临时码两个方向与容差/时效 · 一灯一会话写成"不可达"（动作枚举里没有 takeover）· 物理键与 TTL 双兜底** | `html/core/pairing.js`（25 项）+ `dual-control.js`（45 项，含 slot-busy/TTL）+ `broadcast.js`（35 项，键已改 session） |
| [pinout-C6.json](🔵-physical/pinout-C6.json) | **L2 pinout 数据** — Level 分配 + 芯片事实 + 预期违规标注 | `fw/tools/check_l2.py` 静态校验 |
| [pinout-S3.json](🔵-physical/pinout-S3.json) | **跨芯片占位** — ESP32-S3 对应 pinout（验证换芯片重跑） | `fw/tools/check_l2.py` 静态校验 |

### 静态校验器（fw/tools/）

| 脚本 | 扫描目标 | 用途 |
|---|---|---|
| `check_l3.py` | `shared/` 目录 | L3 零平台依赖检查（硬平台头文件/函数/反向依赖） |
| `check_l2.py` | `pinout-*.json` | L2 pinout 规则检查（strapping/flash/重叠/控制器数）|

运行：`python fw/tools/check_l3.py fw/Firmware/now/v2.0.0/shared` / `python fw/tools/check_l2.py doc/🔵-physical/pinout-C6.json`

知识教案：[E12-L2-L3静态校验器设计规范](../../aicu-ss/knowledge/E-案例与实测数据/E12-L2-L3静态校验器设计规范.md)

## 🟠 判决层（CONTROL：改此章 = 必须同步改 fw）

| 文件 | 内容 | 改动需同步 |
|---|---|---|
| [02-设计决策规约.md](🟠-decision/02-设计决策规约.md) | RC 积分阈值 + EventSeal + HTTP API | `shared/*.cpp` |
| [03-sim测试规约.md](🟠-decision/03-sim测试规约.md) | sim 架构 + 测试计划 | `Firmware/now/v2.0.0/sim/*.cpp` |
| [04-自检清单规约.md](🟠-decision/04-自检清单规约.md) | 固件自检项目 | `c6/main.ino` |

## 🟠 业务层（一灯多 App，2026-12-16 新增）

| 文件 | 内容 | 改动需同步 |
|---|---|---|
| [../html/apps/README.md](../html/apps/README.md) | **一灯多 App 承载层意图说明**：灯是可合成信道（不是排他引脚）· 两个数值口径（感知亮度 / 占空比）· 六类曲线 · 合流规则 · 12 个 App 清单与硬件门槛 | `html/core/light.js` · `light-mixer.js` · `app-presets.js` |
| [H37-母体与子体（主仓 knowledge）](../../aicu-ss/knowledge/H-架构与组织/H37-母体与子体-番茄工作法如何经抽象端口协调番茄灯等执行子体.md) | **番茄工作法母体 × 子体架构草案（2026-12-17）**：概念归属≠运行依赖 · 职责边界 · 分层依赖方向 · 母体 8 模块 · 6 个抽象端口与场景对象 · 三层状态 · 硬件边界 · 9 步开发计划与 8 项未决 | 落码时同步 `html/core/`；开发计划总表见 [../README.md](../README.md)，分级落点见 `../html/README.md` / `../fw/README.md` |

> 与本文档的关系：`🔵-physical/03-资源占用与共享模型.md` 回答"复用底层设备时占 IO 还是分享数据"（读方向 + 写权）；
> 本表这份回答"多个 App 抢同一盏灯怎么压成一条输出"（写方向的合流）。两者互补，判据不冲突。

## 🟣 产品层

| 文件 | 内容 |
|---|---|
| [01-使用手册.md](🟣-产品/01-使用手册.md) | 用户使用说明（已归档自 fw/doc/how2use.md）|
| [02-母体独立运行使用说明.md](🟣-产品/02-母体独立运行使用说明.md) | **番茄工作法母体独立运行使用说明（2026-12-17）**：不启动番茄灯也能用的五步主工作流 · 阶段/事件/专注力档位 · 传感器（PIR/MIC/TOUCH/BUTTON 真机 + 独立运行的模拟子体与设备事件候选规则）· 高效工作方法 · 规则扩展示例 · 限制与排障 |

## 📁 历史参考

- **2026-12-15**：`fw/doc/` 下 5 份 D58-D62 番茄灯工作法、`html/_reference/` 3 份小程序改造参考、`html/doc/README.md` 已移至主仓外部归档 `e:\code\AICU-SS\_archive\tomato-history\`。新版本统一在本目录。
- fw/_archive/ 和 Firmware/archive/ 是 fw 版本历史归档（git 跟踪），**不动**。
- html/_archive/wechat-miniprogram/ 是小程序代码归档（git 跟踪），**不动**。

## 🔗 主仓 knowledge/

- [TM-04-硬件能力三级模型](../../aicu-ss/knowledge/I-项目专题/TM-番茄灯/TM-04-硬件能力三级模型.md)
- [TM-05-EventSeal封印层与NVS容量规划](../../aicu-ss/knowledge/I-项目专题/TM-番茄灯/TM-05-EventSeal封印层与NVS容量规划.md)
- ~~TW-HTML01 / TW-FW01~~ **（2026-12-16 移除：本目录曾引用主仓 `TW-番茄灯/TW-HTML01`、`TW-FW01` 两份教案，经查该目录与两份文件从未落库；知识库现有的是 `TM-番茄灯/TM-04`、`TM-05`。）** 如需补教案，走主仓 `knowledge/` 新建流程，不在本索引挂悬空链接。
- [H21-N请求1执行器的合流与仲裁](../../aicu-ss/knowledge/H-架构与组织/H21-N请求1执行器的合流与仲裁.md)（2026-12-16 新增：`apps/` 层的原理篇）
- [H22-状态外化与一状态多渲染](../../aicu-ss/knowledge/H-架构与组织/H22-状态外化与一状态多渲染.md)（2026-12-16 新增：「提醒别人我在专注」的正确做法）
- [CUSTOM-SPEC 用户改造台与个人化覆盖层](../html/apps/CUSTOM-SPEC.md)（2026-12-16 新增：L0–L3 四档改造、三条不可越的线、色盲换维度、配置即证据）
- [RECORD-SPEC 传感器原始记录与采样时序](../html/apps/RECORD-SPEC.md)（2026-12-16 新增：记录字节布局、三态无效值、两域满载留痕、同意门、采样窗口与调光窗口统一分配）
- [B14-传感器的三类激活模型与采样频率合并](../../aicu-ss/knowledge/B-电子工程/B14-传感器的三类激活模型与采样频率合并.md)（2026-12-16 新增：PIR/光敏能否共读、麦克风为什么不能常开）
- [B15-能量收集与无源自供电节点](../../aicu-ss/knowledge/B-电子工程/B15-能量收集与无源自供电节点.md)（2026-12-18 新增：按压发电门铃归属、持续/事件取能之分、主灯不可无源判据、未来无源按钮节点准入边界）
- [B16-无线范式横评-从BLE4.0到WiFi-Zigbee-Thread](../../aicu-ss/knowledge/B-电子工程/B16-无线范式横评-从BLE4.0到WiFi-Zigbee-Thread.md)（2026-12-18 新增：BLE 4.0 服务范式基线、5.0–6.1 演进、Wi-Fi/Zigbee/Thread/Matter 六维对照、番茄灯通道选型判据）
- [H23-执行不等于请求：断连续跑与重连对账](../../aicu-ss/knowledge/H-架构与组织/H23-执行不等于请求-断连续跑与重连对账.md)（2026-12-16 新增：Agent 关掉后底层继续走的三件套与 TTL 边界）
