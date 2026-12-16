# NEXT-STEPS — 待做事项清单（2026-12-16 立档）

> 用途：把"讨论里已经想清楚、但还没做"的事按顺序钉在一处，避免散落在 TASKS.md 的完成记录里。
> 规则：**已拍板、可直接执行的**才进本文件；需要用户拍板的走对话，不进本文件当待办。
> 完成一项就把它挪进 `html/TASKS.md` §6 完成记录，本文件只留未完成项。

## P0 · 阻塞（不做则后面全部悬空）

### 0.1 清掉固件里的 11 处合并冲突标记 ✅ 已完成（2026-12-16）

**现状**：4 个已进库的文件里带着 Git 冲突标记，C++ 无法编译。

| 文件 | 位置（行） | 处数 |
|---|---|---|
| `fw/.vendor/specs/aicu_bus_protocol.h` | 1/5、12/22、66/107、130/137 | 4 |
| `fw/Firmware/now/v2.0.0/shared/ISensor.h` | 137–141 | 1 |
| `fw/Firmware/now/v2.0.0/shared/RCIntegrator.cpp` | 11–14、24–30、68–73、109–124 | 5 |
| `fw/Firmware/now/v2.0.0/shared/RCIntegrator.h` | 81–90、96–99 | 2 |

**做法**：`aicu_bus_protocol.h` 是 vendor 抄本，**权威在主仓 `aicu-ss/specs/`**——先读母版，按母版取一侧，不按"HEAD 优先"猜。其余三个按两侧语义合并，合并后跑 `python fw/tools/check_l3.py` 与 PC 模拟器编译。

**验收**：`grep -c '^<<<<<<< '` 全仓为 0；模拟器能编过。

> **完成记录（2026-12-16）**：冲突标记已全清（vendor 头回抄主仓母版 / ISensor 取 SRC_DHT / RCIntegrator 保留 Phase 3 权重），详见 `html/TASKS.md` §6。本机无 gcc/make，未做真实编译，仅静态一致性核对（声明/定义/调用点一致）；模拟器编译待有工具链环境补跑。

### 0.2 决定 `curve` 进不进总线协议

**现状**：两个动词集并存且无交集——`aicu_bus_protocol.h` 只懂 `mode/duration/threshold`，`core/light.js` 的 `toCommand()` 发的是 `curve{type,from,to,period}`，固件全仓无 curve 逻辑。**手机上算好的番茄曲线，现在的固件执行不了。**

三条出路（详见 `html/apps/CUSTOM-SPEC.md` §11）：

1. 把 `curve` 加进 `specs/`，走修宪流程，固件实现最小曲线原语集（ramp / hold / blink + gamma 表）。
2. 设备侧把曲线展开成 `SET_MODE` 参数——曲线类型锁死在固件，用户不能新增形状。
3. 逐帧下发——按频率算必然压垮，排除。

**推荐第 1 条**，判据：手机定形状、设备定时间；曲线类型集是固件的语法，用户可组合不可新增。

**验收**：`specs/aicu_bus_protocol.h` 母版有 `CMD_SET_CURVE`（或等价），vendor 抄本同步，模拟器有对应用例。

### 0.3 下行限流写进协议

**依据**：C6 单核，`loop()` 里 `handleClient()` 一次处理一个请求；buffer 预算 `/events` 4096 B、`/cmd` 1024 B、`/notFound` 512 B、对账 64 B。1 Hz 连发 25 分钟曲线帧 = 1500 条请求，必然丢采样窗口。

**做法**：协议层写死"下行命令 ≤ 1 条/秒"，超限返回明确错误码而不是静默丢，且限流拒绝本身要进记录（否则事后无法解释"那 25 分钟为什么没有曲线"）。

**验收**：模拟器有超限用例；错误码进 `aicu_bus_protocol.h`。

## P1 · 功能（P0 完成后可并行）

### 1.1 手机侧 SDK（带版本协商与能力查询）

现在只有 `toCommand()` 的裸 JSON，App 无法知道自己这台设备支持什么。

- `GET /cap` → `{ proto, fw, curves:[], modifiers:[], sensors:[], freqHz, bits }`
- 两条版本号分开：`proto`（协议）与 `fw`（固件），不能合成一个
- 未知字段必须忽略（向前兼容），未知曲线类型必须拒绝（不许猜）
- **能力必须在设备上查，不许在 App 里写死**——否则同一个 App 装到没装 PIR 的灯上会以为自己在工作

**验收**：`html/core/devkit.js` + 测试；mock 设备能应答 `/cap`。

### 1.2 L2 沙箱接线（白名单已定，宿主未接）

**已完成（2026-12-16 第二轮）**：白名单从"初拟四条"定成 **6 条**并落码——`core/app-manifest.js` 的 `CAP` 表；`sensor.declare` 与 `sensor.read` 拆成两个授权（前者只给"支持哪些类"，不含数值）；消息形状、6 个错误码、三档限流（意图 1/s、订阅 2/s、总 5/s，超限丢弃不排队）、`iframe sandbox="allow-scripts"`（无 `allow-same-origin`）都已写成可断言的形式，24 项测试全绿。规格见 `apps/CUSTOM-SPEC.md` §14/§15/§19。

**剩余**：

- 真正的 `iframe` 宿主没写：现在只有"协议与权限的形状"，没有把页面装进沙箱、转发 `postMessage`、按 `id` 配对请求响应的那层胶水。
- 授权确认 UI 未写：黄档（`config.snapshot`、`sensor.read.<type>`）需要用户点一次"允许"。
- "页面伪造记录被拒"目前由 `E_FORBIDDEN`（`record.write` 在格式上不存在）保证，但还没有一条端到端用例：真装一个假页面，试图写一条记录，确认内核侧无写入路径。

**验收**：越权调用被拒且有明确 reason；端到端用例覆盖"页面伪造记录被拒"。

> ⚠️ `CUSTOM-SPEC` §20 还有三条待拍板（capability 是否就这 6 条、心率血氧要不要排除在用户可读之外、`sound` 要不要现在加 `channel` 字段）。第 3 条一旦改就是 ABI 变更，越早定越便宜。

### 1.3 配置即证据（`config-snapshot`）

`{ configHash, seq, ts, diff }` 进记录域。改配置这个动作本身也要有 `seq`，才能证明"改发生在采集之前还是之后"。规格见 `CUSTOM-SPEC` §5，代码未写。

### 1.4 T9 确定性指纹

`B24` 定死"无基线即无年检"，灯上还没有能产出基线的代码。这是年检叙事唯一真正缺的那块。

### 1.5 `web/app.js` 接线

mixer / modifier / 色板 / 记录面板都只在 core 层能算，浏览器里看不到。已知缺口，不阻塞。

## P2 · 文档修正

### 2.1 ESP32-C6 架构写错（3 处）

`doc/🔵-physical/01-pinout.md:71`、`fw/doc/pinout.md:51`、`doc/🔵-physical/02-ESP32-C6-IO规划.md:23` 都写"C6 = Xtensa LX7 单核 160MHz"。**C6 是 RISC-V（RV32IMAC）单核 160MHz**，Xtensa LX7 属 S3/C3 那系。

这条不是笔误级别：它决定"能不能给用户预编译二进制"（架构不同完全不通用），也是 `check_l3.py` 引脚校验的判据来源。

### 2.2 声音节奏的落点

`CUSTOM-SPEC` §4 只定了声明形状（`pattern / onMs / offMs / repeat / gain`，gain 是相对值不是 dB）。设备是否带蜂鸣器未定，暂不落代码。

## 顺序理由

先 0.1 让固件能编译，再 0.2 定协议，否则 SDK 会照着一条设备执行不了的协议去写。0.3 必须和 0.2 同批改，因为它们动的是同一个头文件。