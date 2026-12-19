# 17 · 安卓 MVP 优化 + 固件版本计划（手机适配进度表）

> 立档：2026-12-19。上游：`16-后续版本功能路线-候选池`（H/F/V/E 编号）· `14-灯控端口规约`（命令语义唯一真源）· `15-安卓系统能力边界` · `13-安卓端原生悬浮灯` · 仓根 `NEXT-STEPS.md` · `html/android/tomato-light/README.md`（v0.2.1 现状）。
> 定位：**计划，不是待办台账**。把"安卓端该怎么优化"和"固件每个版本给手机什么"合成一条时间线；拍板后进 `html/TASKS.md §0`，不做完不挪走。
> 2026-12-19 合并说明：本条线由两路并行推进——线 A P0（§2.5）与线 B 手机侧端口（§4.1）落在同一份源码、同一版本号 v0.2.1 上，§1 所有数字已按合并后的实测值重写。

---

## 0. 两条线，别混

| 线 | 内容 | 产物 | 依赖 |
|---|---|---|---|
| **A · 安卓 MVP 优化** | 不改任何硬件语义，把演示版做小、做稳、做顺手 | 只有 APK | 无（可以今天开始） |
| **B · 固件版本计划 + 手机适配** | 固件从"只会打日志"长到"能亮灯、能被找到、能被读到"，`hw` flavor 逐版本跟上 | 固件 bin + 适配代码 | 灯珠实物（仅对版那一步） |

**MVP flavor 不进线 B**：它拍板的定位是"不含任何连硬件代码"。要接硬件用 `hw` flavor（`com.aicu.tomato.light`）。若想改这个边界，见 §5 Q1。

---

## 1. 现状锚点（口径写清，别凭印象）

> **口径：v0.2.1（2026-12-19 合并后实测重建）**。线 A P0 与线 B 手机侧端口骨架同处一个版本、共用一份源码，下表的数字是两条线叠加后的真实值；v0.2.0 的旧口径（73.1 KB / 74,839 B）已作废，勿再引用。

| 项 | 值 | 来源 |
|---|---|---|
| MVP APK | **90,577 B（88.5 KB）** v0.2.1(6) · minSdk 31 / targetSdk 35 · 含线 A P0 + 线 B no-op 端口桩 + Apache 2.0 全文（**不含协议页**） | 本地 `assembleMvpRelease` 实测（2026-12-19 10:0x） |
| hw APK | **104,959 B（102.5 KB）** v0.2.1(6) · 含真 HTTP 灯控端口 + 协议页 + 许可页 | 本地 `assembleHwRelease` 实测（同上） |
| 体积增量 | 对 v0.2.0 基线 74,839 B：MVP **+15,738 B**、hw **+30,148 B**。MVP 已去协议页（-7,909 B 源），同时加了 Apache 2.0 全文（+11,568 B 源）；两块都高度可压缩，净增主要是 Kotlin stdlib 被新 API 面拉宽 | 同上 |
| 安卓源码 | 27 个文件（v0.2.0 的 16 + 线 A `CrashLog.kt`/`TomatoApp.kt`/3 个矢量图标 + 线 B `LampStatus.kt`/双 `LightPortImpl.kt`/`network_security_config.xml`） | 本地实测（2026-12-19） |
| 驱动循环 | 亮屏 `TICK_ON_MS=100` / 熄屏 `TICK_OFF_MS=1000`，亮熄屏广播里立即换挡并刷一次通知；熄屏期间通知每 30s 刷一次 | `OverlayService.kt`（v0.2.1） |
| 状态持久化 | 每 5s + 每次事件 + `stopEverything()`；`START_STICKY` 已开（实测崩溃后 overlay 自恢复并续走计时） | 同上 |
| 手机侧网络能力 | Manifest **已有 `INTERNET` + 明文例外**（线 B 落地的写法与本文 §5 Q3 建议不同，偏差见 §4.1） | `AndroidManifest.xml` |
| html 母体测试 | 718/718（36 套，2026-12-17 本地实测） | `html/TASKS.md §2` |
| fw sim | 47/47 断言（2026-12-17 msys2 复跑） | `fw/README.md` |
| 固件灯效 | `gLed.begin()` 之后**再没有一次 `gLed` 调用**；`SET_MODE` 走到 `ConfigManager::setMode()` 就停 | `c6/main.ino` |

最后一行是全部计划的地基：**灯不会亮，前面所有协议都是纸面。**

---

## 2. 线 A · 安卓 MVP 优化

### 2.1 P0 — 本轮就该做（成本都低，收益都实）

| 号 | 事项 | 做法 | 收益 | 验收 |
|---|---|---|---|---|
| **A1** | 熄屏降频 | `screenOn` 已是既有开关，直接复用：亮屏 100ms / 熄屏 **1000ms**（计时按秒足够，通知文案也只按秒变） | 主线程唤醒 -90%，长时专注的待机电 | 熄屏 10 分钟计时误差 ≤1s；`dumpsys batterystats` 无新增 wakelock |
| **A2** | 崩溃日志落地 | `Thread.setDefaultUncaughtExceptionHandler` 写 `filesDir/crash-<ts>.txt`（保留最近 5 份）+ 设置页「导出崩溃日志」 | 现在崩了只有 `logcat`，用户手机上等于零 | 手动 throw 一次，重启后能让用户看见文件名 |
| **A3** | 渲染看门狗 | 连续 3 次 `invalidate`/`onDraw` 抛异常 → 永久降级成纯色块 + 一行剩余时间，不再画玻璃 | 已经历过一次 `Matrix.setScale` NPE 致命崩，不能再靠运气 | 注入一次假异常，灯仍在、服务不重启 |
| **A4** | 通知快捷 | 常驻通知挂「暂停/继续」+「收灯」两个 `PendingIntent`；用**显式 `ACTION_*`** 不用 toggle | 不必把灯拖出来点；口袋里也能停 | 通知栏直按能暂停；`dumpsys` 里服务与通知计数正常 |

> **2026-12-19 已全部落码，A1/A2/A4 模拟器上机验证，A3 只做了代码路径（未注入假异常）。证据见 §2.5。**

### 2.2 P1 — 做小与收口

| 号 | 事项 | 做法 | 备注 |
|---|---|---|---|
| **B1** | MVP 瘦身 | `sourceSets` 把 `ProtocolActivity` + `assets/protocol.html` **只打进 hw**；`SetupActivity` 的协议入口按 `BuildConfig.FLAVOR` 隐藏 | ✅ 2026-12-19 已落：`protocol.html` 移到 `app/src/hw/assets/`（单副本不变），`apkanalyzer files list` 确认 mvp 包内只剩 `assets/LICENSE.txt`，设置页 mvp 也无协议按钮（uiautomator dump 核对） |
| **B2** | 许可入口 | 设置页加「许可」→ 复用 `ProtocolActivity` 换 assets，补 Apache 2.0 全文 | ✅ 2026-12-19 已落：`assets/LICENSE.txt`（仓根 `LICENSE` 副本，11,568 B）+ 两个 flavor 都有入口；许可用 `TextView` 显示（WebView 加载 `.txt` 在 API 31 上是空白页，实测踩到） |
| **B3** | 版本口径分开 | MVP 用 `versionName=0.2.0-mvp` | 两包同版本号时 `dumpsys`/日志里分不清是哪一个 |
| **B4** | 多点捏合真机验证 | 模拟器 `adb input` 注入不了多点（README 已记 ⚠️）。要么真机手工过一次，要么把「右下抓手」提成唯一缩放入口 | 不保留"不可验证的功能"这条纪律 |

### 2.3 P2 — 观感，可延后

V1 灯条文字方向（待拍板：横排更像通知但挤宽度）· V3 透明度拖动实时预览 · V4 拖回屏幕内的回弹动画。

### 2.4 明确不做

系统真 blur · 采屏 `MediaProjection` · PiP / 气泡 · 上架商店适配 · Compose / 第三方玻璃库 · 圆灯改实心（沿用 `13`/`16` 档已拍板结论）。

### 2.5 线 A P0 落地记录（2026-12-19 · mvp flavor；hw 共用同一份源码同受益）

| 号 | 落点 | 实测结果 |
|---|---|---|
| **A1** | `OverlayService.kt`：`TICK_ON_MS=100L` / `TICK_OFF_MS=1000L`；亮熄屏广播里 `removeCallbacks + postDelayed(…, 当前档)` 立即换挡；`onCreate` 用 `PowerManager.isInteractive` 初始化；熄屏时通知改为每 30s 刷一次 | AVD `t31`（API 31）专注中：亮屏 30s 进程 CPU **590 jiffies（≈19.7%）**；按电源键熄屏后 30s **0 jiffies**；唤醒即时恢复 tick。**注意**：模拟器熄屏后进程被整段冻结，所以"熄屏期间是否仍准点 1s 跳"在模拟器上验不了；计时按时间戳算不受影响，真机再确认一次 |
| **A2** | 新增 `CrashLog.kt`（纯 `java.io`，不引 `kotlin.io` 集合扩展；`filesDir/crash-<ts>.txt` 留 5 份 + `notes.log` 留 20 行）+ `TomatoApp.kt`（`Application` 装 handler）+ 设置页按需出现的「诊断日志（崩溃 N 次）」→ 弹窗 + 一键复制 | `adb shell am crash` 打一次后：`files/crash-20261219-094350.txt`（793 B）落盘，含 `app= / version=0.2.1(6) / android=12 / sdk 31 / thread=main / at=` + 完整堆栈；重启后设置页出现「诊断日志（崩溃 1 次）」。顺带确认 `START_STICKY`：进程被打死后 overlay 自动回来、计时续走（21:58） |
| **A3** | `LightView.kt`：`onDraw` 包 try/catch，旧逻辑抽成 `drawNormal()`；连续 3 帧失败 → `degraded=true` + `CrashLog.note()` + `drawDegraded()`（纯色块 + 状态色描边 + 时间 + "简化显示"） | 只证明降级分支能编译进包、代码路径可达；**未做假异常注入**，判据（注入后灯仍在、服务不重启）仍欠一次真实证据 |
| **A4** | `OverlayService.kt`：新增显式 `ACTION_PAUSE` / `ACTION_RESUME`（不做 toggle），`onStartCommand` 早返回分支处理；`buildNotification()` 改 builder 式，只在专注/休息态挂暂停或继续键；新增 `ic_pause/ic_play/ic_stop.xml`，收灯键由 `ic_ring` 换成 `ic_stop` | 通知展开可见「继续」「收灯」（暂停态只出「继续」= 按状态挂键生效）；点「继续」后文案 `专注已暂停 · 24:29` → `专注中 · 24:20` 且秒数正常推进；`dumpsys` 记 `isForeground=true foregroundId=1001 foregroundNoti actions=2` |

**两条体积纪律**（已写进 `CrashLog.kt` 文件头）：①不引 `kotlin.io` / `kotlin.collections` 扩展族（`readText`/`writeText`/`sortedByDescending`/`takeLast`/`joinToString`/`buildString` 会把整族拉进 dex，实测 **+2.7 KB**）；②日志自己拼 `StringBuilder`，不用格式化库。

**体积现状与下一刀**：MVP 90,577 B、hw 104,959 B。MVP 已按用户口径去掉协议页、只留 Apache 2.0 许可（B1/B2 落地）。**在瘦身统计口径稳定前，不要再对外引用"73 KB"这个数字。** 下一刀若还要压体积，方向是 Kotlin stdlib 的引用面（新增 API 各自带一点）、以及 hw 里 21.7 KB 的 `LightPortImpl` 是否可拆细。

---

## 3. 线 B · 固件版本计划

| 版本 | 主题 | 落点 | 验收（✅ = 无硬件也能验） | 依赖 |
|---|---|---|---|---|
| **v2.1.0** | 让灯亮（H1） | 新增 `shared/LightEffect.{h,cpp}`：`mode` 0–3 → (基色, 呼吸频率, 亮度曲线)；`paused` 压暗；`c6/main.ino` 慢系统每 100ms 推一次；`sim/` 加输出桩 | ✅ sim：喂 4 个 `mode`，断言输出的 (颜色, 亮度, 相位) 序列；真机：四态肉眼对版 | 灯珠实物（仅对版） |
| **v2.1.1** | 让命令可靠 | `/ping` 补 `proto/caps/name`（T2）；下行 ≤1 条/秒 + `E_RATE` 错误码；`id` 30 秒幂等；未知 cmd 返 400 不降级 | ✅ sim：超限返错码、同 `id` 第二次忽略、`cmd:12` 不命中 `cmd:1` | v2.1.0 |
| **v2.2.0** | 让灯被找到、能被读到 | mDNS `_aicu-lamp._tcp` + UDP `40404` 应答（T3）；`/status` 回 `mode / device_ts / uptime`（H4） | 手填 IP 之外有第二条路；`/status` 与 App 状态可对账 | v2.1.1 |
| **v2.3.0** | 让解析不再靠猜 | `strstr` → JSON 键值解析（T1）+ 前缀碰撞回归用例 | ✅ sim：`cmd:12` / `threshold:0.1 vs 0.15` / `DISARM vs ARM` 三类用例全绿才允许上线 | v2.1.1 |
| **v2.4.0** | 让灯会说话 | 补 `STATE_CHANGE` / `SENSOR_READING` 触发路径（sim 覆盖矩阵最后两行现为"待补"） | ✅ sim 断言两事件真被封印；对账链可拉 | v2.2.0 |
| wip | BLE 只读观察 | 只广播档位/名字，不开 GATT 写 | 手机扫得到、不连 | v2.2.0 |

**边界纪律不变**：固件不保存任务列表、不决定 25/5 节奏、不判断习惯完成。`LightEffect` 只是"把 4 个 mode 画出来"的执行层，不是番茄钟。

---

## 4. 手机适配进度表（线 B 的 App 侧）

全部落在 **`hw` flavor**。`A` 列对应 §3 的能力编号。

| # | 能力 | 固件版本 | 手机侧动作 | 手机侧判据 | 状态 |
|---|---|---|---|---|---|
| **A1** | 手填 IP 发一条 `SET_MODE` | v2.1.0 | Manifest 加 `INTERNET` + 明文 HTTP 例外；新增 `HttpLightTransport`（`HttpURLConnection`，1.5s 超时，最多重试 2 次且同 `id`）；设置页「灯地址」+「测试连接」 | 点开始 1s 内灯变绿呼吸；点暂停灯压暗 | ✅ 已落码（2026-12-19，见 §4.1） |
| **A2** | 能力协商 | v2.1.1 | 启动读 `/ping` 的 `caps`；无 `set_mode` → 只计时不控灯，面板出「仅计时」 | 装到旧固件上不崩、不假装控灯 | ✅ 已落码（含"无 caps 退 v1 最小集"判定） |
| **A3** | 发送侧限流与幂等 | v2.1.1 | 自限 1 条/秒（同 mode 的重复请求合并）；重试复用 `id` | 快速连点暂停/继续 10 次，灯不错乱、无错误堆积 | ✅ 已落码 |
| **A4** | 自动发现 | v2.2.0 | 四级：缓存 IP（10min）→ mDNS → UDP 40404 → 手填；结果回写 prefs | 灯重启换 IP 后 5s 内自动找回；全失败静默退纯本地、不弹错 | ⬜ 本轮不做 |
| **A5** | 状态回读 | v2.2.0 | 每 10s 拉 `/status`；与本地不一致时**只提示不纠正** | 手改灯后 10s 内面板出「灯状态不一致」小点 | ⬜ 本轮不做 |
| **A6** | 断连降级 | v2.1.1 | 超时 → 标离线 → 60s 后重试；UI 只有一个小点 | 拔灯电 60s：App 计时不断、不报错；插回来自动补发当前 mode | ✅ 已落码 |
| **A7** | BLE 观察 | v2.4.0+ | `BluetoothLeScanner` 前台短扫，按 service UUID 过滤，退出即停 | 设置页能扫到名字/档位，不写 GATT | ⬜ 本轮不做 |

> **本轮（2026-12-19）落地范围**：A1+A2+A3+A6 最小闭环，全部在 `hw` flavor；`mvp` flavor 用 no-op 端口桩，不含任何网络代码。A4/A5/A7 留待固件 v2.2.0+。用户拍板：在 master 上做、保留工作区既有线 A P0 改动直接叠加、不新建分支。

**进度口径**：A1 是最小可用闭环（做完这条番茄灯才从"手机上的动画"变成"能控的硬件"）；**A2/A3/A6 必须与 A1 同批**——否则第一次断网就会被当 bug 报；A4/A5 属于"装机即用"，可以晚一版。

---

## 4.1 落地记录（2026-12-19 · A1/A2/A3/A6 最小闭环）

**代码落点**（全在 `html/android/tomato-light/`）：

| 文件 | 作用 |
|---|---|
| `app/src/main/java/.../LampStatus.kt` | 端口接口 `LightPort` + 三态 `LampState`（LOCAL_ONLY/LINKED/OFFLINE）+ `LampStatus`。纯数据，两 flavor 共享 |
| `app/src/hw/java/.../LightPortImpl.kt` | 真实现：`HttpURLConnection` GET `/ping` + POST `/api/aicu/cmd`；独立 `HandlerThread`；协商 / 限流 / 幂等 / 60s 重试 / 私网校验 |
| `app/src/mvp/java/.../LightPortImpl.kt` | no-op 桩（2.4KB，零 `java.net.*`），演示版不含连硬件代码 |
| `app/src/main/res/xml/network_security_config.xml` | 明文例外（见下方 Q3 偏差） |
| `AndroidManifest.xml` | `INTERNET` + `networkSecurityConfig` 引用 |
| `OverlayService.kt` | 持有端口、订阅状态回调；只在**状态迁移点**（开始/暂停/继续/收灯/阶段到点/重显）调 `reportLamp()`，100ms tick 里零网络 |
| `LightView.kt` | 左下角 3.5dp 小点：LINKED 绿 / OFFLINE 红 / LOCAL_ONLY 灰 |
| `SetupActivity.kt` | 「灯地址」输入 + 「测试」按钮；改地址广播通知运行中的服务重协商 |

**四个关键判断**（对应 §5 拍板）：

- **Q1（curve）**：采纳 §5 建议——走 `14` 档"设备侧展开"，手机只发 `mode` 0–3，`specs/` 不动。固件 `SET_MODE` 只存不用，灯效由固件自己展开。
- **Q2（亮度衰减）**：采纳 §5 (b)——手机只发 `mode + duration_sec`，固件本地线性推进。本轮手机侧发的 `duration_sec` 是**本轮剩余秒数**，不是每帧刷新（限流 1 条/秒容不下）。
- **Q3（明文例外）**：⚠️ **平台偏差，必须记录**。理想是"只对私网段开明文"，但 Android `network_security_config` 的 `<domain>` 对 **IP 字面量只能精确匹配**，无法用 `192.168.` 网段前缀 + `includeSubdomains` 放行；灯地址是用户手填的任意 IP，编译期 XML 无法预置。落地取舍：**XML 用 `base-config cleartextTrafficPermitted=true` 放行（否则 targetSdk 35 下灯根本连不上），"只连局域网"的真实边界由 `LightPortImpl.normalize()` 的 IPv4 私网校验兑现**（只收 10./172.16-31./192.168./127.，公网 IP 与域名一律返回空串=不控灯）。未用 manifest 的 `usesCleartextTraffic` 整体开关。**升 targetSdk 36 时需补本地网络权限（15 档 §4），本轮 targetSdk 仍 35 不受影响。**
- **Q4（灯珠实物）**：本轮为纯手机侧适配，不涉及灯效对版；固件 v2.1.0（H1）仍待做。**现在装真机点开始只会看到 HTTP 200，灯不会亮**——这是 §1 "灯不会亮，前面所有协议都是纸面" 的地基，不是手机侧的 bug。

**A2 协商的一个反直觉点**：当前固件 `/ping` 只返回 `{"device_ts":…,"armed":…}`，**没有 `caps`**（固件 T2 属 v2.1.1 待做）。按 `14` 档 §3.5「老固件没有 proto/caps → 退到 v1 最小集 = set_mode」，实现里判定为 `!caps -> canControl=true`，**不误判成"仅计时"**；只有明确返回了 `caps` 且不含 `set_mode`，才退 LOCAL_ONLY。否则最小闭环永远连不上灯。

**验证证据（2026-12-19 本地实测）**：

- `gradle assembleHwDebug assembleMvpDebug` → **BUILD SUCCESSFUL**（70 tasks）。编译期抓到并修复两处真实 bug：双 `companion object` 冲突、4xx 响应走 `inputStream` 抛异常导致"不重试"判定失效（改走 `errorStream`）。
- **flavor 隔离**：`hwDebug/LightPortImpl.class = 21,716 B`（含完整 HTTP），`mvpDebug/LightPortImpl.class = 2,468 B`；javap 反编译确认 mvp 桩无 `java.net.*` / HttpURLConnection / API 路径调用。
- **协议字段静态核对**：手机发 `{"cmd":1,"mode":0-3,"duration_sec":…,"v":1,"paused":0/1,"id":8hex,"src":"android"}` 逐字段对上固件 `HttpEventsApi.cpp` 的 `_hasToken("cmd":1)` + `strstr("mode":)/("duration_sec":)` 解析器；`cmd` 一位数、`src` 不撞 ARM/DISARM/PING token，守住了 `14` 档 §1.1 三条红线。
- **未验证项**（无硬件、无 AVD）：真机点开始灯变绿呼吸（依赖固件 v2.1.0 + 灯珠实物）、快速连点 10 次的灯侧表现、拔电 60s 的端到端补发。手机侧逻辑已就位，但这些判据必须有灯才能验。

---

## 5. 拍板前必须先定的四件事

> 这四条现在不定，H1 落码时就会临时拍错，返工成本比重写一遍灯效高。

### Q1 `curve` 还进不进总线协议？—— `NEXT-STEPS 0.2` 与 `14 档 §2` 直接互斥

- `NEXT-STEPS 0.2` 的结论是：手机算好的曲线 `curve{type,from,to,period}` 固件执行不了，推荐**把 `curve` 加进 `specs/`**。
- `14 档 §2` 的结论是：番茄灯**只需要一条 `CMD_SET_MODE`**，`mode` 0–3 由固件映射成灯效 —— 这正是 `NEXT-STEPS 0.2` 三条出路里的**「出路 2：设备侧展开」**。

两条不能同时成立。**建议选 `14` 档**：断网时灯必须还能自己呼吸/常亮，曲线语义只有在灯侧才有意义；用户自定义曲线属于"一灯多 App 的灯效台"（`html/core/light.js`），不是番茄灯的最小闭环。选它的话，`NEXT-STEPS 0.2` 应改判为"已决（走设备侧展开）"，`specs/` 不动。

### Q2 谁算亮度衰减？

`14 档 §2.1` 写"FOCUS 亮度随剩余比例"，但"剩余比例"是业务量，固件按纪律不该知道。

- (a) App 每次变亮度发一条 → 25 分钟 1500 条，正面撞 v2.1.1 的 1 条/秒限流，**直接排除**；
- (b) App 只发 `mode + duration_sec`，固件本地线性推进，`paused` 冻结。

**建议 (b)**，代价是 `duration_sec` 从"仅供参考"升级为"参与固件本地推进"，协议里要写清；这不违反"固件不实现业务"——固件仍不知道 25/5 是番茄，只知道"这段时长内线性变化"。

> 顺带修正 `16 档 H5` 的措辞：原文"发不出命令时灯照常倒计时"不成立，灯**没有**倒计时能力。真实行为应是"灯停在最后一个 mode 上呼吸/常亮，计时全在手机"。若采纳 Q2(b)，断网时灯还能自己走完这一段亮度曲线，H5 才名副其实。

### Q3 手机侧必须补的权限（现在一条都没有）

- Manifest 现在**没有 `INTERNET`**，也没有明文例外。局域网 `http://` 在 targetSdk ≥28 默认被禁——不改这两处，v2.1.0 做完也连不上。
- 做法：加 `INTERNET` + `network_security_config.xml`（只对局域网开 `cleartextTrafficPermitted`），别整体开 `usesCleartextTraffic`。
- 另：`15 档 §4` 记的 **Android 16 本地网络权限**，升 targetSdk 36 前必须补，否则升一次版本就断链。
- **2026-12-19 进展**：`INTERNET` + `network_security_config.xml` 已落（线 B）。实际写法与本节建议有偏差：Android 的 `<domain>` 对 IP 字面量只能精确匹配，手填 IP 无法在编译期预置，于是改成 `base-config` 整体放行 + 代码层 IPv4 私网校验兜底。偏差细节与理由见 §4.1 Q3。**targetSdk 36 与本地网络权限仍是欠账。**

### Q4 灯珠实物在不在？

`WS2812LED.cpp`（A-LED-W-01，30 颗）与 `LED_PIN` 已在代码里，但实物是否焊好、实际接脚是否等于 `config.h` 未验。**H1 分两段**：灯效语法与断言可以先在 `sim/` 侧做完（不需要硬件），实物对版单独一次。不要因为等硬件把整版压住。

---

## 6. 顺序（可并行的两条，汇合点只有一个）

1. **今天就能开**：线 A 的 A1–A4（熄屏降频 / 崩溃日志 / 看门狗 / 通知快捷）——纯 App 侧，不依赖固件。**（2026-12-19：已落码，A1/A2/A4 上机验过，A3 待假异常注入）**
2. **同时开**：v2.1.0 灯效，`sim/` 门内可完成并断言（Q4 前半段）。
3. **汇合点**：实物对版通过 → 做 A1 + A2 + A3 + A6（手机最小闭环），这时才第一次看到"手机点开始、桌上的灯变绿"。
4. 之后才谈发现与回读（v2.2.0 / A4 / A5），再之后是解析器与上行事件。

**没有第 2 步，第 3 步做完也只是一个 200 响应。**
