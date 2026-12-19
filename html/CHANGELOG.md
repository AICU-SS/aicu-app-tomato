# CHANGELOG · TheTomatoLight4Wechat

本项目历史变更记录。README 只保留当前状态与使用说明，过程性内容归档于此。

## 2026-12-19 安卓 v0.2.1 收口：MVP 去协议页、补许可全文（B1/B2）

用户口径：「协议不要，阿帕奇2.0授权要。如果 MVP 没有协议只有授权，就不要动」。

- **协议页只进 hw**：`git mv` 把 `assets/protocol.html` 从 `src/main` 移到 `src/hw/assets/`（全仓仍只有一份副本），`SetupActivity` 的「查看控灯协议 v1」按钮按 `BuildConfig.FLAVOR == "hw"` 出现。`apkanalyzer files list` 核对：mvp 包内 `assets/` 只剩 `LICENSE.txt`，协议文档是**真的不在包里**，不是靠隐藏入口。
- **许可全文进两个包**：`src/main/assets/LICENSE.txt`（仓根 `LICENSE` 副本，11,568 B）+ 设置页「许可（Apache 2.0）」。`ProtocolActivity` 扩成两用途（`EXTRA_DOC=license`），许可用 `TextView` 等宽小字渲染——**实测 WebView 加载 `.txt` 在 API 31 AOSP 上是空白页**，所以许可这半条走 TextView（可滚、可选、不依赖 WebView）。读 assets 用 `java.io` 手写循环，仍守 `CrashLog` 那条体积纪律。
- **体积**：mvp **90,577 B（88.5 KB）**、hw **104,959 B（102.5 KB）**。mvp 去掉协议页（-7,909 B 源）又加进许可全文（+11,568 B 源），两者都高度压缩，净变化很小。
- **上机核对**（AVD `t31`）：mvp 设置页底部只有「诊断日志」「许可（Apache 2.0）」，uiautomator dump 确认无协议按钮；点许可 → `ProtocolActivity` 正常渲染 `Apache License / Version 2.0, January 2004` 全文。
- **回灌**：17 档 §2.2 B1/B2 转 ✅、§1 体积口径重写；`doc/README`、`html/README`、该目录 README、本文件、`TASKS` §6。

## 2026-12-19 线 A P0 安卓 MVP 优化：熄屏降频 + 崩溃日志 + 渲染看门狗 + 通知快捷键（v0.2.1）

用户口径：「优化安卓的 mvp 这个版本……走 P0」。范围锁定 `doc/🟠-decision/17` §2.1 的 A1–A4，不动任何硬件语义。

- **A1 熄屏降频**：`OverlayService` 加 `TICK_ON_MS=100L` / `TICK_OFF_MS=1000L`，亮熄屏广播里 `removeCallbacks + postDelayed(当前档)` 立即换挡；`onCreate` 用 `PowerManager.isInteractive` 初始化 `screenOn`；熄屏期间通知从每秒刷改为每 30s 刷。实测（AVD `t31`）专注中亮屏 30s CPU **590 jiffies ≈19.7%**，熄屏 30s **0 jiffies**，唤醒即时恢复。
- **A2 崩溃日志落地**：新增 `CrashLog.kt`（`Thread.setDefaultUncaughtExceptionHandler` → `filesDir/crash-<ts>.txt` 留 5 份 + `notes.log` 留 20 行）+ `TomatoApp.kt`（`Application` 注册，Manifest 加 `android:name`）；设置页按需出现「诊断日志（崩溃 N 次）」→ 弹窗展示 + 一键复制。实测 `adb shell am crash` 后 `crash-20261219-094350.txt` 793 B 落盘，含 `app/version/android/thread/at` 头 + 完整堆栈；同时确认 `START_STICKY` 让 overlay 死后自恢复并续走计时。
- **A3 渲染看门狗**：`LightView.onDraw` 改 try/catch，旧逻辑抽成 `drawNormal()`；连续 3 帧失败 → `degraded=true` + `CrashLog.note()` + `drawDegraded()`（纯色块 + 状态色描边 + 时间 + “简化显示”），不再让一次 NPE 带走整个服务。**未做假异常注入，判据仍欠一次真实验证。**
- **A4 通知快捷键**：新增显式 `ACTION_PAUSE` / `ACTION_RESUME`（**不做 toggle**，避免状态漂移），`onStartCommand` 早返回分支处理；`buildNotification()` 改 builder 式，只在专注/休息态挂暂停或继续键，收灯键从 `ic_ring` 换成新矢量 `ic_stop`。实测：暂停态通知展开只有「继续」「收灯」，点继续后文案 `专注已暂停 · 24:29` → `专注中 · 24:20`。
- **体积事故与两条纪律**：首编 APK 从 73.1 KB 涨到 91.5 KB，定位到 `CrashLog` 里用了 `kotlin.io`（`readText/writeText/readLines`）与 `kotlin.collections`（`sortedByDescending/takeLast/joinToString/buildString`）扩展族，整族被拉进 dex。改纯 `java.io` + 手写循环/选择排序后回收 2.7 KB，纪律写进 `CrashLog.kt` 文件头。最终 MVP **89,523 B**、hw **99,923 B**（比 v0.2.0 多出的部分 = 新增 API 面 + 未瘦身的协议页，B1 待做）。
- **合并**：与并行的线 B 手机侧端口（`LampStatus` / 双 `LightPortImpl` / `network_security_config`）落在同一份源码上，`OverlayService` / `LightView` / `SetupActivity` / `AndroidManifest` 两侧改动共存，`assembleHwRelease` + `assembleMvpRelease` 双双通过。
- **回灌**：17 档 §1 全表按合并后实测重写 + 新增 §2.5 落地记录；`doc/README`、`html/README`、仓根 `README`、该目录 `README`、本文件、`TASKS` §0→§6。

## 2026-12-19 线 B 手机侧最小闭环：A1 手填 IP 控灯 + A2 协商 + A3 限流幂等 + A6 断连降级（`hw` flavor）

用户口径：「番茄灯的安卓分支，现在需要按照计划开发 fw 版本中的纯手机侧的适配」。拍板：在 master 上做、范围 A1+A2+A3+A6、保留工作区既有线 A P0 改动直接叠加。依据 `doc/🟠-decision/17` §4（进度表）与 §4.1（落地记录）。

- **端口双 flavor 架构**：新增 `LampStatus.kt`（main：`LightPort` 接口 + `LampState` 三态 + `LampStatus`）；`LightPortImpl.kt` 在 `src/hw/`（真 HTTP，21.7KB）与 `src/mvp/`（no-op 桩，2.4KB）各一份，按 flavor 编译。**javap 反编译确认 mvp 桩无 `java.net.*` / HttpURLConnection / API 路径调用**——演示版真正不含连硬件代码（不是靠注释承诺）。
- **A1**：Manifest 加 `INTERNET` + `networkSecurityConfig`；`HttpURLConnection` GET `/ping` + POST `/api/aicu/cmd`，1.5s 超时、最多重试 2 次且全程同 `id`（8 hex）；设置页加「灯地址」输入 + 「测试」，广播通知运行中的服务重协商。
- **A2 协商反直觉点**：当前固件 `/ping` 只有 `device_ts/armed`，**没有 caps**（固件 T2 属 v2.1.1）。按 `14` 档 §3.5 判 `!caps -> set_mode 可用`（退 v1 最小集），**不误判成"仅计时"**；只有明确返回 caps 且不含 set_mode 才退 LOCAL_ONLY。
- **A3**：自限 1 条/秒、同 mode 合并（只留最新）、4xx 不重试（固件较旧退子集）、5xx/超时才重试重试同 id。
- **A6**：超时标离线 → 60s 后重协商 → 成功自动补发 lastCommand；左下角 3.5dp 小点（绿 LINKED / 红 OFFLINE / 灰 LOCAL_ONLY），不弹错、不打断计时。
- **100ms 主循环零网络**：网络全在端口独立 `HandlerThread`；`OverlayService` 只在状态迁移点调 `reportLamp()`，状态回调由端口投递主线程刷小点。
- **命令格式**：`{"cmd":1,"mode":0-3,"duration_sec":…,"v":1,"paused":0/1,"id":"8hex","src":"android"}`，逐字段核对固件 `_hasToken("cmd":1)` + `strstr("mode":)` 解析器，守住 cmd 一位数 / src 不撞 token 的红线。
- **Q3 明文例外平台偏差（重要）**：Android `<domain>` 对 IP 字面量只能精确匹配，`192.168.` 网段通配对 IP 无效、编译期 XML 无法预置手填 IP。落地：XML `base-config` 整体放行明文 + `normalize()` 的 IPv4 私网校验兜底（公网 IP/域名一律拒绝）——"XML 负责能连上、代码负责只连局域网"。未用 `usesCleartextTraffic`。升 targetSdk 36 时需补本地网络权限（15 档 §4）。
- **编译期抓到并修复两处真 bug**：①双 `companion object` 冲突（合并为一个）；②4xx 响应走 `inputStream` 抛 IOException 导致"不重试"判定失效（改走 `errorStream`）。
- **验证**：`gradle assembleHwDebug assembleMvpDebug` → BUILD SUCCESSFUL（70 tasks）；协议字段静态核对通过。**未验证**（无硬件/无 AVD）：灯真亮（依赖固件 v2.1.0 + 灯珠对版）、连点 10 次灯侧表现、拔电 60s 端到端补发。
- **回灌**：17 档 §4 表格 A1/A2/A3/A6 转 ✅ + 新增 §4.1 落地记录；`doc/README`、`html/README`、仓根 `README`（经 doc 入口）、本目录 README、本文件、TASKS §0→§6。

## 2026-12-19 安卓端 v0.2.0：绿色圆环图标 + 内置控灯协议页 + 界面版本号 + `hw`/`mvp` 双包可共存

用户口径：「用绿色圆环做安装包图标、启动器图标、App 图标，把协议放到 html 文档里，程序里放版本号，拿这个图标加协议做一个 MVP 版本；这一版不要任何连接硬件的功能，只实现当前功能；MVP 要操作跟手、反应迅速、带版本号、带授权、代码量小；MVP 要能和连硬件版本一起装到同一台机器上」。

- **图标全部换绿色圆环（手写 vector，不引位图）**：`ic_launcher_foreground.xml` 是 108dp 画布上外径 31 / 内径 24 的环（线性渐变 `#7DFFCE → #00D09A → #009E7C`）加一道 3.5dp 的 `#4DFFF2` 呼吸光弧；`ic_launcher_background.xml` 径向深绿底（`#10241E → #08110E`）；`mipmap-anydpi-v26/ic_launcher[_round].xml` 组装 adaptive-icon 并挂 `ic_launcher_mono.xml` 作 Android 13+ 主题图标单色层；通知小图标新建 `ic_ring.xml`（24dp 纯白实心环，系统只取 alpha），`OverlayService` 两处 `R.drawable.ic_tomato` 改 `ic_ring`，旧 `ic_tomato.xml` 删除。
- **协议进 App 且只有一份**：`app/src/main/assets/protocol.html`（深绿玻璃风、环 logo 带呼吸、离线无 JS、8 节：一句话原则 / 只发一条命令 / `mode` 值表 / 前向兼容三铁律 / 固件 `strstr` 三红线 / 四级发现 / 7 行降级表 / 三端适配 / 版本与演进），内容取自 `doc/🟠-decision/14`。**这份 assets 文件同时就是交付给用户的 HTML 文档**，不再另存副本，避免双份漂移。
- **协议页**：新增 `ProtocolActivity.kt`（约 50 行，`WebView` 关 JS、关 `allowFileAccess`/`allowContentAccess`，`loadUrl("file:///android_asset/protocol.html")`），清单里 `exported="false"`（`adb am start` 会被拒，只能从界面进）。
- **版本号常显**：开 `buildFeatures { buildConfig = true }`；`versionCode` 4→5、`versionName` 0.1.4→0.2.0；设置页标题下加绿色行 `v0.2.0（5）· 包名`。
- **双 flavor 共存（关键判断）**：当前并不存在任何"连硬件"代码（固件 `c6/main.ino` 只把 `mode` 打进串口日志），所以 MVP 与正式版功能等价，差异只在包名与标识。为避免复制第二份工程，用 product flavor 分 `hw` / `mvp`——**共用一份源码、两个 `applicationId`**（两套 data 目录、两条通知渠道、两个桌面图标，可同机共存）：`hw`→`com.aicu.tomato.light` / 桌面名「番茄灯」；`mvp`→`com.aicu.tomato.mvp` / 桌面名「番茄MVP」（桌面只放得下 4 字，刻意缩短以便与正式版区分）。构建任务随之改名 `assembleHwRelease` / `assembleMvpRelease`，`build.cmd` 已同步一次出两个包。
- **产物**：`app-hw-release.apk` **74,811 字节（73.1 KB）**、`app-mvp-release.apk` **74,839 字节（73.1 KB）**；比 v0.1.4 的 65,981 涨约 9 KB，全部是协议页 + 协议页 Activity + 图标矢量。
- **上机（AVD `t31` / API 35 / 1080×2340）**：两包 `install -r` 均 Success，`pm list packages` 同时存在两个包名；应用抽屉两枚相同绿环、标签「番茄M…」与「番茄灯」可辨；设置页显示 `v0.2.0（5）· com.aicu.tomato.mvp`；协议页正常渲染；点灯体 1 秒内通知变「专注中 · 24:58」；两版同时出灯时 `dumpsys window` 里两个 overlay 窗口并存。
- **过程中的坑**：①先启模拟器再跑 Gradle → Kotlin daemon 报 `Could not create the Java Virtual Machine`（内存争抢），解法是**先 `adb emu kill` 再编译**、`-Xmx` 降到 900m；②MVP 的 `am start` 组件名是 `com.aicu.tomato.mvp/com.aicu.tomato.light.SetupActivity`（flavor 只改 applicationId，namespace 不变）；③照截图目测坐标点按钮屡次点空，改用 `uiautomator dump` 取 `bounds` 算中心才准。

## 2026-12-19 安卓端 v0.1.4：向后兼容三处收口 + 静音态不振动 + 后续版本候选池

用户口径：「按你的建议改，然后回灌 readme 知识库 push」。即把上一轮体检表里"建议修但没动"的四条按建议处理完。

- **快照加版本号（体检 #2 已修）**：`Prefs.saveState()` 落 `stateSchema=1`；`loadState()` 先比版本——比本包新（未来版本写的）按"没有快照"处理；再解析 `Stage.valueOf`，**失败不再整条丢弃**：退回 `IDLE`、只把计时归零，`muted` / `completed` / 位置尺寸照常恢复。旧行为是"读不懂阶段 → 整个 Snapshot 返回 null"，等于连灯的位置和静音一起忘掉。
- **静音态长按收灯不再振动**（原待拍板项，按建议联动）：`OverlayService.onQuit()` 加 `if (light?.muted != true)`。理由：喇叭角标本就是"别出声"的总开关，振动同属打扰；反悔只需删这一行判断。
- **通知渠道 id 定规矩（体检 #5）**：本轮不改，写进 `doc/15 §7`——将来要调重要性/声音，一律新建 `tomato_light_v2`、建好再删旧 id，代价是老用户通知重弹一次。
- **`targetSdk` 停在 35（体检 #7）**：触发条件写死为"`compileSdk` 提到 36 的那一次提交"，必须同提交做完本地网络权限三步（清单 + 运行时请求 + 失败回退手填 IP），否则控灯整条断。
- **`versionCode` 4 / `versionName` 0.1.4**；release APK **65,981 字节（64.4 KB）**。
- **`doc/🟠-decision/16-后续版本功能路线-候选池.md`（新）**：H1–H6 硬件联动（固件 `mode`→灯效、App 真发命令、发现四级、回读、断连降级、BLE 观察）、F1–F6 专注完整性（长休息、统计、标签、勿扰）、V1–V7 观感、E1–E6 工程健壮性，加五条"明确不做"，结论是"只做一个就做 H1+H2"。
- **上机复验**：手改 `stage=FOCUS_V2` 重启 → 待机 25:00、位置尺寸保留、无崩溃；静音后长按关闭 900ms → 窗口消失、本包服务与通知计数均为 0。

## 2026-12-19 安卓端 v0.1.3：角标按触摸屏放大 + 长按关闭角标彻底收灯 + 灯控规约两档

用户口径：「三个小圆图标比例太小，做大一点」「这个 App 能不能读系统蓝牙 WiFi 直接操作番茄灯硬件」「抽象为模块，让 HTML/PC/手机各自适配」。

- **角标放大（A 方案）**：诊断结论是"不是圆小，是图形占圆太小"——旧版半径 14dp（直径 28dp）但图形只按 5.6dp 画（占比 0.40），底色 alpha 仅 0.12。改为半径 `min(18dp, 面板宽×0.095)`（直径 36dp）、图形 `min(8.5dp, r×0.55)`、描边 `min(2.4dp, r×0.135)`、底色 alpha 0.18、间距 `0.55r`、外边距 `0.85r`。
- **修命中误触发**：旧版命中是"矩形外扩 5dp + 按 0→1→2 先命中先返回"，圆放大后相邻命中圈重叠 3dp，接缝处点右边会触发左边。改为圆形命中（圆心 + 半径），取圆心最近的那枚，命中直径补到 48dp。
- **长按「关闭本轮」= 彻底收灯**（用户拍板）：短按仍只关本轮（`abort()` 回待机、灯留着）；长按 600ms 走 `stopEverything()`——存档 → 移窗口 → 撤常驻通知 → 停服务，并在触发瞬间给 45ms 振动（`VibratorManager`，普通权限 `VIBRATE`）。三条出口（角标长按 / 通知「收灯」/ 引导页「收起悬浮灯」）共用同一套收尾逻辑。
- **`doc/🟠-decision/14-灯控端口规约-三端传输抽象.md`（新）**：把"灯控"定成一份语义 + 三份传输。只发 `CMD_SET_MODE`，`mode` 0–3 值表，`v/paused/id/src` 前向兼容字段；只加不改、未知字段忽略、未知命令显式拒绝、能力表协商；发现四级（缓存→mDNS→UDP 40404→手填）；7 行降级表；并记下**当前固件 `strstr` 解析的三条红线**（不发多位 `cmd`、字符串值不撞已有 token、数字不要形成子串关系）。
- **`doc/🟠-decision/15-安卓系统能力边界-蓝牙WiFi与本地网络.md`（新）**：权限矩阵（API 31–36）、BLE 只做前台短扫（5 次/30s 配额、14+ 后台需 `connectedDevice` 前台服务）、不读系统 WiFi 扫描列表（定位权限 + 节流 + 对"找灯"无用）、局域网 HTTP 在 targetSdk ≤35 零权限、**Android 16 本地网络权限会让整条控灯链路断掉**、悬浮窗能力边界、12 条向后兼容体检表（`prefs.form` 未知值已能被 `runCatching` 兜住；`prefs.stage` 未知值会丢计时，建议加 schema；通知渠道改重要性必须换 id；`versionCode` 单调；降级安装被系统拒）。
- **上机验证**：454×619 与 471×631 两种面板下角标明显变大、点静音正确切换、短按关闭只回待机；长按关闭角标 → 窗口消失 + `NotificationRecord` 0 + `ServiceRecord` 0，再点图标能重新出灯并恢复原形态。
- **release APK**：用本轮代码重编（见 `html/README.md` 状态行）。
- **未做**：控灯通道（HTTP/BLE）只有规约没有代码；PC 端 `LightPort` 留空；固件 T1–T3（换解析器、`/ping` 加 `caps`、mDNS/UDP 发现）待排。

## 2026-12-18 安卓端 v0.1.2：角标触摸化 + 单指抓手缩放 + 贴边收灯条

用户口径：「三个小图标太小，按比例放大方便触摸」「窗口位置需要可自由放大缩小，现在它是固定的」「贴近屏幕右侧能否变竖条/横条」，并明确「悬浮窗方案与圆灯视觉都不要动」。

- **角标放大**：半径 `9dp → min(14dp, 面板宽 × 0.072)`（窄面板自动收缩），间距 `r×0.5`，外距按 `scale` 等比；字形半径 `5.6dp`、描边 `2dp`；命中区在视觉半径外再扩 `5dp`（合计约 38dp，接近 48dp 触摸目标）。
- **单指抓手缩放**：右下角 `36dp` 方形抓手（`min(w,h) < 96dp` 时隐藏），`ACTION_MOVE` 按 `rawX/rawY` 增量改宽高，走原有 `applySize` 夹取；双指捏合保留，`ACTION_POINTER_UP` 后剩一指直接退模式（修掉"抬一指就拖不动"）。
- **贴边收灯条**：`LightView` 用 `Form { PANEL, ROUND, BAR_V, BAR_H }` 取代布尔 `round`。`OverlayService.snapOrRelease()` 在拖动松手时算四边距，`SNAP_DP=16` 内吸附：贴左右 → 46dp 宽竖条，贴上下 → 46dp 高横条，长度取当前跨度夹到 `150–280dp` 并记 `prefs.barLen`，沿长轴居中。灯条保留玻璃底 + 状态色薄染（休息 0.62 / 其余 0.26）+ 满条长度方向的外发光呼吸；竖条文字 `canvas.rotate(-90)`，条长 < 96dp 只留分钟。点一下或长按回面板，拖离 30dp 还原。
- **角落平局**：面板同时贴两条边时按手势主方向定 —— `|dx| ≥ |dy|` 走左右边缘竖条，否则走上下横条，否则贴右下角横拖会变成横条。
- **持久化**：`Prefs.round: Boolean` 换成 `form: String` + `barLen: Int`，重启连灯条形态一起恢复。
- **修隐藏 bug**：`showOverlay()` 里 `clampInto()` 原在 `shown = true` 之前调用（`clampInto` 靠 `shown` 决定是否 `updateViewLayout`），重启后落在屏外的坐标不会被纠回。
- **修第二轮上机发现的缺陷**：贴在上边缘的横条拖到屏幕中间也不还原面板——判"离边缘多远"取四边最小值，而贴角的灯条同时贴两条边（左边 0），另一条边把还原拦住。改为记 `barEdge`（0 左 / 1 右 / 2 上 / 3 下）只按贴着的那条边判断，重启后按落点离哪条边更近反推。
- **模拟器实测（全部通过）**：550×715 与 454×619 两种面板下角标明显变大且自适应；拖抓手 550×715 → 454×619；右拖收竖条 127×715 @ x=953（显示 25:00）、左拖 127×619 @ x=0（12:44）、下拖 550×127 @ y=1936（17:37）、上拖 454×127 @ (0,0)（11:44）；点灯条回面板；灯条拖离边缘还原 454×619；长按圆灯回面板；缩圆仍 198×198 玻璃 + 环 + 光晕（与改动前一致）；全程无崩溃日志。
- **release APK 重编**：63.7 KB（65,189 字节），含以上全部改动。
- **坐标坑（复测必看）**：悬浮窗 `lp.y` 相对 **app bounds**，本机 `mAppBounds.top=136`，实际屏幕 y = `lp.y + 136`；`adb input` 的坐标是屏幕坐标。

## 2026-12-18 安卓端：模拟器上机崩溃排查，1 个致命崩溃 + 4 个缺陷全修

上机环境：MINI-PC（Intel G5400 / 7.9 GB RAM，WHPX 可用）装 Android Emulator 37.3.10 + `system-images;android-31;default;x86_64`，建 AVD `t31`（Pixel 5），`-no-window -gpu swiftshader_indirect -memory 2048` 启动，30 秒 `sys.boot_completed=1`，1080×2340 / density 2.75。

- **致命崩溃（首次点「显示悬浮灯」就崩）**：`Unable to start service ... OverlayService` ← `NullPointerException: Matrix.setScale(...) on a null object reference`。根因是 `GlassPainter` **字段初始化顺序**：`noiseTile = buildNoiseTile()` 排在使用 `noiseMatrix`/`noiseShader` 之前，Kotlin 按声明顺序初始化，噪点 tile 构造时两者都还是 null。修法：矩阵改成 `buildNoiseTile()` 里的局部 `Matrix()`，删掉字段 `noiseMatrix`（`noiseShader` 的 `apply` 块里现建现用）。
- **拖动只走 44% 位移**：拖动用 `e.x/e.y`（view 内坐标）做差，可窗口跟着手指移动，每帧坐标系都在变，位移被自己吃掉。拖动 / 捏合 / 点按判定全部改 `e.rawX/rawY`、`e.getRawX(i)`（minSdk 31 可用），角标命中判定仍用 view 内坐标。修后 600×800 手指位移残差 6–7px（touchSlop 首帧，可接受）。
- **位置不落盘**：原来只在 `onDestroy` 存，被系统杀掉就回默认 (40,240)。改为 `moveBy` 置脏标记、tick 每 5 秒存一次、`stopEverything()` 也存；`force-stop` 后重启实测恢复 (40,509)。
- **圆灯没出口**：圆灯态不画角标，缩下去就回不来了。加**长按 600ms 回面板**（短按仍走 body 语义）。
- **「关闭」角标语义错**：原来直接 `stopEverything()` 把灯灭了，与 README 写的"只关本轮、灯还在"不符。改为 `abort()` + 存档 + 刷通知。
- **贴右下角钻到导航栏底下**：`clampInto()` 按全屏 bounds 夹，但系统会按系统栏内缩悬浮窗（`lp.y=240` 实际 frame y=306）。改用 `currentWindowMetrics.bounds` 减 `getInsetsIgnoringVisibility(systemBars())`，实测停在 (882,1944) 正好贴可用区边。
- **上机验证通过**：引导页三项权限状态 + 不透明度滑杆；出灯 / 点一下开始（`AudioTrack` 11025 帧 = 250ms 投币音）/ 专注无控件 / 暂停「已暂停 · 点一下继续」/ 恢复；熄屏 20 秒再亮屏计时 23:47→23:22 正确推进；缩圆 198×198 显示分钟；长按回面板；专注到点→休息（暖黄 + 149,058 帧 = 3.38s 完成音 + 通知「休息中 · 04:57」）；休息到点→完成（橙卡 + 通知「完成一个番茄 · 已完成 1 个」）；点完成回待机；静音角标变绿 + `muted=true` 落盘；「收起悬浮灯」窗口与通知一起消失，全程无崩溃日志。
- **未覆盖**：多点捏合（`adb input` 不支持多点注入）、国产 ROM 后台策略——留真机。
- **release APK 重编**：59.2 KB（60,613 字节），含以上全部修复。
- **构建内存坑**：模拟器占 2 GB + Gradle `-Xmx2048m` 会把 daemon 或 Kotlin daemon 打崩（出现过 JVM crash 落 `hs_err_pid*.log`、`Connection to the Kotlin daemon has been unexpectedly lost`）。稳定参数：`--no-daemon "-Dorg.gradle.jvmargs=-Xmx1280m"`，编 release 前先把模拟器关掉。PowerShell 里 `-Dorg...` 必须加引号，否则被拆成任务名报 `Task '.gradle.jvmargs=...' not found`。

## 2026-12-18 安卓端原生悬浮灯：代码落盘，release APK 58.4 KB

接上一轮方案：`html/android/tomato-light/` 从"只立方案"变成**可编译、可出 APK** 的 Kotlin 单模块工程。**本机编译通过（debug + release 都过），aapt2 校验清单正确；未上机实测。**

- **9 个源文件，零第三方依赖，不引 Compose**：`TomatoLight`（状态机 + `elapsedRealtime` 时间模型 + 可存可恢复快照）/ `Prefs`（位置、尺寸、不透明度、圆灯态、快照）/ `GlassPainter`（渐变 + 64×64 噪点 tile + 白边 + 内高光，参数对齐 PC `draw_glass()`）/ `LightView`（四态面板、圆灯、角标、拖动缩放触摸分发）/ `Synth`（`AudioTrack` 运行时合成投币音与 21 音过关音，不落音频文件）/ `OverlayService`（前台服务 + `TYPE_APPLICATION_OVERLAY` + 100ms 循环 + 常驻通知 + 熄屏停帧）/ `SetupActivity`（纯代码授权引导页）/ 清单 / 矢量图标。
- **实测体积 58.4 KB**（`app-release.apk` = 59,865 字节），比方案里估的 150–300 KB 小一半以上：无 Compose、无 AndroidX、无依赖，R8 + `shrinkResources` 上阵。
- **两处按运行时风险改了实现**：① 音效从 `MODE_STATIC` 改 `MODE_STREAM` —— 静态模式对小于设备最小缓冲区的音频会直接抛 `IllegalArgumentException`，投币音只有 250ms 正好踩这个坑；② 去掉 `fitInsetsTypes = 0` —— 否则窗口会铺到状态栏/导航栏下面，被系统栏压住一截。
- **减一条空权限**：`RECEIVE_BOOT_COMPLETED` 原为"开机自恢复"预留，但服务没实现开机拉起，先删权限不留空承诺（二期再做）。
- **构建**：`build.cmd` 自带 `JAVA_HOME`/`ANDROID_HOME`/Gradle 路径（`C:\Users\load\Android\`），不依赖系统环境变量；增量 27 秒，冷启约 1.5 分钟。`.cmd` 内容全英文 + CRLF，避免 cmd 代码页把中文注释变 `???`。
- **文档**：新增 `html/android/tomato-light/README.md`（构建 / 装机 / 文件职责 / 6 条已知限制 / 12 条装机验收 / 二期未做），`html/README.md` 安卓小节与目录树同步为"代码已落"。

## 2026-12-18 安卓端原生悬浮灯：只立方案，先钉三条边界

用户口径：手机端**不贴状态栏**，始终在最前、可拖动、可缩放、可关闭、带透明度。落点定在 `html/android/tomato-light/`（与 `pc/tomato-light-mvp/` 同级）。**本轮纯文档，未落代码。**

- **形态判据**（`doc/🟠-decision/13` §1）：`TYPE_APPLICATION_OVERLAY` 悬浮窗 vs 画中画 / 气泡 / 桌面小组件——四件硬需求（始终最前、自由拖动、自绘半透明、无宿主 UI）只有悬浮窗全满足；PiP 有系统外框、气泡形状由系统定、小组件出不了桌面。
- **提问里没出现但决定成败的四条**（§2）：① `SYSTEM_ALERT_WINDOW` 只能用户去系统设置开 → 必须有引导页（悬浮窗 / 电池不优化 / 自启动）；② 计时必须挂前台服务 + 常驻通知，且 **Android 14+ 必须声明 `foregroundServiceType`，否则启动即崩**（移植期第一大崩溃源），计时用 `elapsedRealtime()`；③ 模糊只能"申请"不能"保证"；④ 别的 App 可 `HIDE_OVERLAY_WINDOWS` 主动藏掉悬浮窗（银行/支付）——属预期，不做对抗。
- **模糊两级**（§2.3）：L1 伪磨砂（唯一主力，与 PC `draw_glass()` 同一套参数）+ L2 纯半透明（不透明度 <60% 或省电模式）。**明确不采屏、不用 MediaProjection**（每次弹授权 + 状态栏常驻录制指示，代价大于收益）。状态色与呼吸在两档不变，只换底子。
- **与 PC 版差异**（§3）：贴边收条**不做**（抢系统返回手势，且手机无标题栏/任务栏可附着）→ 改为捏合缩成 `72dp` 圆灯、下限 `56dp`；三枚角标语义重映射为 静音 / 缩圆灯 / 关闭本轮；新增"熄屏停帧、计时不停"。
- **工程**：Kotlin 单模块、零第三方依赖、不引 Compose（省掉 3–5 MB 运行时），估算 150–300 KB；一期离线自持（`SharedPreferences`）不接母体，二期接 `LightPort`。**本机无 JDK/Gradle/Android SDK/adb（实测全无），已拍板在本机装工具链产出 APK。**
- **同日拍板三条**：Q1 本机装工具链出 APK（不走"只交工程"）/ Q2 **minSdk 31**（不为吃系统模糊，而是砍掉旧版通知与前台服务双分支）/ Q3 **不做系统真模糊 L0**——只要伪磨砂 + 纯半透明，不接 `isCrossWindowBlurEnabled`，少一条"系统什么时候关你不知道"的分支。
- 剩 Q4 圆灯缩放下限 / Q5 关闭语义 / Q6 是否同期补 knowledge 教案，按用户口径走对话，不进 `NEXT-STEPS.md`。

## 2026-12-16 mock-bus 专属补测 + bundle 清单审计与 --check

- **`tests/test_mock_bus.js`**（新增，21 项）：协议级 mock 总线（`core/mock-bus.js`）此前被测试引用 0 次。覆盖：CMD/EVT/SRC 枚举对齐协议头 / 下行指令回包 / 未 arm 守门 / 封印哈希链（64 hex、相邻锚点不同、只追加）/ 在线实时推送 vs 离线留存 NVS / `reconcile(since)` 过滤与不改动封印区 / 时钟加速与调试开关钳制 / 生命周期定时器清除。
- **`core/mock-bus.js` 缺陷修复**：`clockScale` 误声明 `const`，`setClockScale()` 赋值抛「Assignment to constant variable」——改为 `let`，下限钳到 1 恢复生效。
- **`web/build.js`**：core 目录动态发现 + 清单审计（新增 core 文件必须显式归入「打包进 bundle」或 `UNBUNDLED` 并写原因，否则构建报错，杜绝新模块被静默漏打包）；新增 `node web/build.js --check`：重生成到内存与磁盘 bundle 比对，不一致打印前 10 处差异并非 0 退出。
- 全仓 **683/683（32 套）**（基线 662/662，31 套），bundle **33 模块**，6 项 smoke 全过。

## 2026-12-16 旋钮档位表：无极调档先做 APP 级，固件只留接入口

用户拍板：**先不考虑硬件旋钮调无极，先在软件上给一个可能性（APP 级），固件上留一个接入口。**

- **`core/knob.js`**（24 项）：`createKnob()` 把"值从哪来"和"档在哪定"分开——驱动/抽象/绑定三层，`detents` 表空即无极、表满即吸附；`bind('discrete')` 强制要求档位表，否则抛 `E_KNOB_DISCRETE_NEEDS_DETENTS`；`set({t, ttl})` 带租期，过期回落 `ambientT`。
- **`core/knob-binding.js`**（6 项）：`levelOf / brightnessOf / warmthOf / volumeOf / resolveOf`，三种量都从同一个 `level` 派生（离散 = `index/(count-1)`，连续 = `t`），所以"无极还是分段"对绑定层透明；亮度曲线与 `pairing.brightnessOf` 逐档对拍。
- **宿主接入**（6 项）：manifest 新增可选 `knob` 字段（校验器验表合法性）；`host.knobOf(id)`；页面协议 `knob.set` / `knob.release`，归 `light.intent` 权限域；未声明即 `null`，调档报 `E_ARG` 而非静默丢弃；卸载连带清实例。
- `tests/test_knob.js` 30 项；全仓 **662/662（31 套）**，bundle **33 模块**。

**五个判断**：

1. **不做两个模块。** 无极与 8 段是同一张链上"档位表填什么"的差别，做成两个模块，滞回、容差、掉电默认值各写一遍，永远对不齐。
2. **滞回死区按"段距"算，不按"整圈"算。** 初版按整圈 4%，8 段时死区占段距 82%，手要转过一多半才换档——`S2` 断言当场抓出。改为段距 20%，边界稳定且手感可接受。
3. **无极值必须带租期。** APP 有天然的"松手/关页"边界，硬件旋钮没有；不设租期，用户拖一次就把日光包络永久静默关掉了，且无痕迹。
4. **`hardwareDetent` 未接时是 `null` 不是 `false`。** `false` 的语义是"我确认这是顺滑旋钮"，会被拿去决定"要不要自己吸附"。将来接上带咔哒的旋钮若沿用 `false`，行为和器件反着来——器件事实不能当配置项。
5. **吸附点取段中心，初始档位是"未定位"。** 初版取段边界 `i/n`，与 `pairing.quantize` 的段划分对不上；初版 `index=0` 会把 `defaultT=0` 误判成"已在第 0 档"，第一次调档被滞回拦下。改 `(i+0.5)/n` 与 `index=-1` 后才对。

## 2026-12-16 环境光包络：夜里灯不该太亮，也不该太冷

用户拍板两条：判据用**时间表 + 天气**；作用方式是**上限 + 色温一起调**。

- **`core/daylight.js`**（15 项）：`sunTimes()` 用 NOAA 简化式算日出日落（北京夏至 4:46/19:46、冬至 7:33/16:53，误差 < 10 分钟）；`envelopeAt()` 把环境光估成 `e`，输出三条 modifier——`amb-mul`（整体收，e≥35 不介入）/ `night-ceil`（`25+0.75e`，主作用）/ `night-warm`（`1−e/100`，封顶 0.7）。
- **`light-mixer.js` 新增 `warm` 类型**：接受但**不参与亮度求值**。
- 全仓 **632/632（30 套）**，bundle 31 模块。

**四个判断**：

1. **不用太阳高度角，用正弦拱起。** 高度角要再算方位与大气质量，对"压个上限"没有精度意义；而正弦拱起有一条能讲清的性质——**日出日落时刻环境光连续为 0**，没有台阶。台阶是能被看见的：灯在日落那一秒跳一级，比算得粗更糟。
2. **`warm` 必须进同一套 modifier 机制，不能走旁路。** 旁路一定对不上：色温走另一条通道，断连之后就是"一个 0.3 的包络、一个 0.7 的色温，谁也没记住谁"，灯端重连时无法还原当初那一帧。但 `warm` 不参与 `modulate`——硬塞进亮度链会让"夜里偏暖"悄悄变成"夜里变暗"。
3. **降级系数取 0.8，不是 1.0 也不是 0.45。** 1.0（假设晴）会让灯在黄昏偏亮，正好违背"不伤眼"；0.45（假设阴）会让灯在大晴天也发闷。0.8 是"我看不见天，但我倾向保守"。且 `degraded:true` 必须下发并存记录——**不标的话事后没人说得清那天傍晚灯为什么没暗下来**。
4. **极昼极夜不是异常。** `sunTimes()` 返回 `polar` 而不是 NaN——NaN 传到灯上就是"灯不受控"。

顺手纠正一处过时说法：`04` §8 写"`light-mixer.js` 缺 modifier 层"，其实 `RECORD-SPEC` §6 早就 Implemented，缺的是**算环境光的那个模块**。

## 2026-12-16 空闲窗口：25 分钟里，副 App 什么时候插不疼

用户问的是「灯要工作 25 分钟，能不能叠加别的提醒」。原来的答案是"不能，`slot-busy`"——但 25 分钟里有一段灯本来就在暗下去，那段时间插一句，不打断任何人。

**问题不是"能不能抢"，是"什么时候插不疼"。**

- **`core/idle-window.js`**（11 项）：静默段 = 亮度 < 阈值（默认 8/100）的连续区间。`plan()` 给四种结果——`borrow`（借静默段）/ `after`（等到结束，附 `waitedMs`）/ `preempt`（ALARM 级不协商）/ `none`（参数不对）。
- **宿主接线**：`run()` 被拒时不再只说"灯正被占用"，而是带 `window` 字段——`312 秒后可借静默段 8 秒` 或 `需等它结束（240 秒）`。新增 `planAgainstCurrent()` / `idleSegmentsOf()`。三项断言 H10–H12。
- **`state().current` 补 `startedAt`/`duration`/`remaining`**：原先只有 `{app, phase, priority}`，**说不出一盏灯还要亮多久**。双灯迁移要 `remaining` 重锚，改造台要它画进度，家人群要它判断"快结束了"。
- 全仓 **617/617（29 套）**，bundle 30 模块。

**三条硬约束**（写进 `CUSTOM-SPEC` §22）：不推迟主 App 结束时间（借位不是插队）、不改主 App 曲线（所以借位不需要 epoch 围栏——它不动目标态）、借不到就不借（不硬塞半截）。

**四个判断**：

1. **算窗口要用运行实例的曲线，不能用 manifest 的。** 运行中可能被 `patch` 改过，用 manifest 算出来的窗口会和灯实际在做的事对不上——那会给出一个"纸面上能借、实际插进去正亮着"的窗口，比不给更糟。
2. **副 App 自己多长，决定它能不能借。** 一个 25 分钟的正念 App 塞不进 5 分钟静默段——这不是窗口问题，是它本来就该等。能借位的是短提示类（8 秒闪一次）。长占用 App 之间本来就该排队，不该互相借位。
3. **判据不需要新硬件。** 亮度是曲线的函数，曲线是已经有的东西。等光敏到位，阈值从"曲线算出来的"换成"实测环境光决定的"，判据本身不变。
4. **两个曲线格式坑，同一处踩了两遍。** `type` 是 `'step'` 不是 `'steps'`（写错落到 default 分支返回 `from`，全程被当成暗）；`steps` 的 `at` 是**生命周期比例 0–1**、亮度字段叫 `value`，不是 `{at: 毫秒, perceptual}`。两个都让测试先"全绿通过"再被真断言抓出来——因为错值本身自洽（全程暗也是合法的暗）。

## 2026-12-16 覆盖层与配置留痕：让「改了什么」能一句话说清，让「改过」留得下来

`CUSTOM-SPEC` §16 立了覆盖层规矩（三条判定 + 一条推论），但代码里只有两个没人调用的函数。这轮补上 S1 + S2。

- **`core/config-layers.js`**（20 项）：`SEALED` 路径清单在**编辑入口**就挡住语义/授权字段（`id`/`version`/`kind`/`entry`/`capabilities`/`trust`/`requires`/`limits`，子树写法同样拒）；`diffOf` 把两份配置的差异列成 `{path, from, to}`；`editsToDiffs` 换算成**净变化**（改了又改回原值 → 不产生 diff）；`resolveAll` 全量合流并记每一项的出处；`createEditLog` 带 `layer` + `seq`，被拒的编辑不占号。
- **`core/config-snapshot.js`**（16 项）：`record()` **先落账本再返回 ok**，账本写不进去就 `{ok:false, reason:'ledger-unavailable'}`，编辑不该生效；`session` 层明确拒收而非静默跳过；`verifyChain()` 查三条——`prevHash` 接连、内容与摘要相符、**`seq` 连续**；`current()` 从留痕重放配置；容量 512 条，丢最旧并给链首打 `chainTruncated`。
- **宿主接线（同日补）**：`install(manifest, {layers})` 装载时就把覆盖层合流算成 `effective`，`configOf(id)` 取用，`run()` 改读 `effective` 而不是 `manifest`。三个新断言 G6–G9 守着；宿主从 33 项到 **37 项**，全仓 **603/603**。
  - 接线当场炸出一个真 bug：`mergeLayer` 是**叶子级**函数（看路径最后一段决定取 min 还是取高），而 `resolveAll` 只遍历**顶层键**。用户只想改 `phases.focus.duration`，传进去的 path 却是 `'phases'`，命中兜底分支 `return b`——**整个 phases 被替换，curve 一起没了**，`run()` 直接报"没有可执行的曲线"。修法是把一层 values 展开成叶子路径再合流（`leafPaths`）。
  - 展开还要认**两种写法**：改造台表单产出嵌套对象，编辑日志产出点路径（`'phases.focus.duration'`）。只认前者的话，从日志重放会读出一堆 `undefined`——"在界面上改"和"从日志重放"会得到两种灯。M7 断言守着两者等价。
  - 往 `id` 这类字段写：**不拒绝整个 App**（灯不该停在一个说不清的状态），但报 `E_SEALED` 告警 + `install.sealed-ignored` 留痕，`effective.id` 保持原值。

- 全仓 **603/603（28 套）**，bundle 29 模块（这两个纯 JS 能进 bundle，改造台要在页面里算 diff）。

**四个踩出来的坑，都是「两套表示法在交界处撞」**：

1. **`priority` 有两套表示法。** manifest 写名字（`active`/`notice`…），`mergeLayer` 算数值（50/20…）。名字丢进 `Math.max` 得 `NaN`，而 `NaN` 写进配置，灯就停在一个说不清的状态。`priority` 因此不走 `mergeLayer`：先按数值比，再转回名字。测试里一开始断 `=== 50` 也错，要断 `'active'`——断言写错本身就是这个坑的第二现场。
2. **`diffOf` 必须按值比较数组。** `capabilities` 是数组，两个内容相同的数组引用不等，`===` 会把"没差异"判成有差异——`diffOf(x, x)` 返回非空，改造台会立刻告诉用户"你改了一个东西"，而他什么都没动。
3. **`chainOf()` 返回新数组，push 完就丢。** 首版没把它写回 `byApp`，于是 `history()` 永远是 0 条。7 项 R 断言全过、9 项 C/P/L 全挂，正好暴露"只测返回值不测副作用"的测试盲区。
4. **`history()` 返回副本，`splice` 动不到内部链。** 想测"删一条"，得让校验能吃外部传入的链——于是把 `verifyChain()` 抽成导出函数。这不是为测试方便：固件侧从存储读回记录时，验的必须是读回来那份，否则验的永远是自己的缓存。

**一处口径纠正**：§16 判定 2 的「生效但留痕，不取拒绝」，讲的是**不因用户改得更松而拒绝**（25 分钟改 3 小时照生效），**不是**"先生效、有空再记"。留痕是生效的前提——与错误通道「先封印后发送」同一条。文档与代码注释都按这个写。

## 2026-12-16 文档治理：待决事项归拢 + 改造台显示信任级别

未决项原本散在五份文档的「待拍板」节（`04` §7、`05` §9、`06` §12、`08` 文末、`CUSTOM-SPEC` §20），散着放的结果是没人通读、每次都要重新找一遍。

- **新增 `doc/待决事项一览.md`**：按**阻塞类型**重排，分 🧩 软件现在就能做（S1–S7）/ 🔌 在等硬件（H1–H6）/ 已闭环备查。维护约定写在开头：**只放前两类；需要人拍板的取舍不落文档**，逐轮对话处理——落成待办只会变成一份没人会去勾的清单。做完删行，不堆「已完成」。
- **三处「待拍板」节加分类指针**，指到上面那张表（04 的 1–2 是硬件、3 需拍板；05 三条都需拍板；06 四条都需拍板）。
- **修 `doc/README.md` 的过时声明**：`08` 那行还写着「待建 err-catalog.js + err-channel.js」，实际早已落码（27 条码 + 31 项断言）。
- **修占位路径**：`05` §10 与 §344 用 `fw/.../c6/main.ino`、`fw/.../c6/ButtonSensor.cpp` 这种省略号写法，检查器解析不了、人也点不动，换成真实路径 `fw/Firmware/now/v2.0.0/c6/*`。文档检查器 15 → **11 项待研判**（比改动前的 13 还少 2）。

软件侧同时闭掉一个小缺口：

- **P6 面板显示信任级别**（`未签名` / `已签名` 标签）。不显示的话，「自称 signed」与「真验过」在界面上长得一模一样。浏览器实测：两份样例都显示「未签名」，trace 记录 `install ... first trust=user`。
- 顺手补一句界面说明：**本页装载一律未签名**——浏览器不做验签（验签不能发生在被验的一方），这里也没有 keyring。看到「未签名」不是包坏了，是这个测试台不签发也不认定签名。这行提示本身也是纪律：不给说明，用户会以为包有问题。

### 追加：文档检查器 13 → 3 项（10 项都是实错，剩下 3 项是误报）

- **省略号占位路径 4 处**：`fw/.../c6/main.ino`、`fw/.../c6/ButtonSensor.cpp`、`fw/.../sim/tests/test_api.cpp`、`fw/.../shared/HttpEventsApi.*` → 全部换成真实路径。
- **路径缺前缀 5 处**：`fw/config.h` → `fw/Firmware/now/v2.0.0/c6/config.h`；`tests/test_write_arbiter.js` → `html/tests/…`；`tests/test_api.cpp` / `tests/sha256-v1.txt` → `fw/Firmware/now/v2.0.0/sim/tests/…`。
- **一个路径塞两个文件名 1 处**：`sim/sha256.c/h`——两个文件都真实存在，但检查器把它当一个文件名，拆成 `sha256.c` 与 `sim/sha256.h`。
- **过时断言数 1 份**：`02-模拟器说明书.md` 的「179 断言分布」整张表（当时 12 套件 / 179 断言）已与代码脱节，现按**实测**重写为 26 套件 / 562 断言，逐套件数字全部重采集。
- 剩下 3 项（DHT11/DHT22、两组并列数字）判读写进 `doc/待决事项一览.md` §4，**不改文档**——检查器的价值是报告不是清零。

## 2026-12-16 信任根：让"签名 App"成为技术约束，而不是流程约定

上一条落完红档后，有一句必须承认的话：`trust` 只是 manifest 里的一个字段，任何人手写 `"trust":"signed"` 就能读心率。红档那时只是流程约束。这轮把它变成技术约束。

选了**设备端白名单指纹**（三条路里唯一离线可验、且不需发版通道的那条）。

- **`core/app-trust.js`**：包布局 `AICUPKG`（magic·version·fileCount·每文件 pathLen/path/dataLen/data·sigLen·sig，文件按 **utf8 字节序**排序），签名覆盖**整包减去签名段**；`pack / parse / pkgHash / sign / fpOf / verifyTrust / resolveTrust / keyring`。
- **两级信任**：`claimed`（作者自称）只用来提示，`verified`（验签结论）才授权，`effective ≡ verified`。未签名、包坏、keyring 空、压根没验，四种情况全落 `user`——失败方向永远朝"更没权限"。
- **宿主闸门**：`install(manifest, {trust})` 是红档唯一入口。要红档但没验过 → **整份拒收**（`E_CAP@capabilities`）；自称 signed 但没验过 → 能装，但必须给 `E_TRUST` 告警并记 `install.trust-downgraded`。
- **计数**：`tests/test_app_trust.js` 20 项用**真 ECDSA P-256**（不 mock——假签名测不出"覆盖范围"和"DER 编码"这两处最容易错的地方）；宿主加 5 项闸门断言；错误表加 `app-trust-downgraded`（27 条）。全仓 **562/562（26 套）**。

三条写代码才暴露的判断：

1. **签字节流，不签对象序列化结果。** 键序、空白、数字表示法、Unicode 规范化任一不同就让同一语义映射到两个字节串。`err-channel` 的 `stableStringify`（键序无关）在这里恰好是反的，不能复用。
2. **验签不能放进浏览器。** 第一版把它加进 `web/build.js` 的 MODULES，bundle 直接炸（同步 `node:crypto`）。但真理由不是"跑不起来"：把验签放前端等于让包自己决定自己能不能读心率。已从 MODULES 移除并写明原因。
3. **红档要在 `install` 再核一次。** 校验器已经拦了，但 `install` 是公开入口，有人传绕过 `validate` 的对象进来、或校验器将来放宽某条，闸门都不该跟着松。

顺手修的：`checkCaps` 只收 `errors` 参数，往里推 warning 会 ReferenceError——加 `warnings` 形参并同步调用处。

**天花板写进文档了**：物理接触设备 = 能刷固件 = 能改白名单。本地方案防的是远程诱导安装和手改 json，不防拆机。

## 2026-12-16 capability 三问拍板：sensor.read 默认给 + 生理数据红档

CUSTOM-SPEC §20 挂了三条"不定就写不下去"的产品决策，本轮全部定下并落码。

1. **`sensor.read` 改为默认给。** 声明这一条即得非红档全部类型，不再逐类申请。`canRead(caps, type)` 语义随之改成"基名覆盖非红档"，`sensor.read.<type>` 仍可用但只起审计作用、不再有额外门槛。理由是逐类授权把"装了就发现读不到"的坑留给作者自己踩。
2. **生理数据红档 `hr / spo2 / bp / ecg`，只有签名 App 可读。** 三条规则：① **基名不覆盖红档**——声明 `sensor.read` 也读不到 `hr`；② **非签名 App 点名要就整份拒收**（`E_CAP`，路径 `capabilities`），不是装进去再在运行期拦，因为假界面比拒绝更糟；③ `trust` 只认 `user` / `signed`，且 `signed` 由签名流程写入，manifest 作者自己写不算数。
3. **声音三通道字段暂不加**（等硬件定型），但演进路径定死：届时是**可选字段 + 缺省 `'buzzer'`**，老 manifest 不写照跑，故不构成破坏性变更；`schemaVersion` 升 2，校验器对 1 按缺省补全。前提是校验器**对未知顶层字段不报错**——这条以后别误收紧成"未知字段即拒"。

**顺手修掉一个真 bug**：`MERR` 表里没有 `CAP`，`checkCaps` 产出的 `code` 一直是 `undefined`；而测试用 `hasCode(res, A.MERR.CAP)` 比较，两边同为 `undefined` 恒真，把 bug 藏住了。补 `MERR.CAP = 'E_CAP'`，并加 M16 断言"码表每个值都必须是非空字符串"，防止同类假绿复现。

断言：`test_app_manifest.js` 24→**29**（M11 改写 + M12 红档 + M13 整份拒收 + M14 trust + M15 签名正例 + M16 码表完整性），全仓 **537/537（25 套）**。

## 2026-12-16 错误目录与错误通道落码（08 号文档从「规约」到「能跑」）

`doc/🟠-decision/08-错误通道与错误模块.md` 立档时标着「规约（未落码）」，并点名两个待建文件。这轮补上。

- **`core/err-catalog.js`**：把散在三处的枚举（`dual-control` 的 `REASON`、`pairing` 的 `TAP_REASON`、广播送达失败）收拢成 **26 条数据表**，按来源分五段——会话 `0x10xx` / 配对 `0x11xx` / 广播 `0x12xx` / 宿主 `0x13xx` / 通道 `0x14xx`（全在 B38 规定的 `0x1xxx` 私有段内）。每条带 `layer`（谁该修）与 `why`（为什么是这一档），`audit()` 自检码不重复、不越段、状态型必有谓词。
- **`core/err-channel.js`**：先封印后发送（账本写不进去就拒发）、去重窗口 count 累加、FATAL 独立队列、`drain` 只标记而 `ack` 才移除、`retry()` 重传、下行 `ref_uid` 必填且必须命中本地、`nonce` 防重放、`CORRECT` 进待决而不直接生效。
- **`tests/test_err_channel.js` 31 项**（C 目录 7 / R 上报 7 / Q 队列 7 / D 下行 6 / T 验收 4）。全仓 **532/532（25 套）**，bundle **27 模块 + 6 smoke**。

四条写代码才暴露的判断：

1. **账本坏了，通道要能绕过账本喊。** 否则 `ledger-unavailable` 这条 FATAL 自己被「先落账本」卡死。它走 `onDirect` 直通口。
2. **FATAL 必须独立容量。** 同一队列里一次 WARN 洪峰就能把 FATAL 挤掉（B38 N9 明禁）。普通区满丢最旧并留痕，FATAL 满宁可超容量。
3. **`drain` 不能「取走就删」。** 第一版那样写，网络一失败那帧既不在队里也没到对端——静默丢失，而 I1 说的正是不能丢。改成只标记，`ack` 才移除。
4. **`slot-busy` 是 INFO 不是 WARN。** 它是预期拒绝不是故障；进上行会让「家人正常换个番茄」淹掉真错误。`ttl-timeout`、`app-preempted`、`app-rate-dropped` 同理。

`ctx_hash` 是 16 字节稳定指纹（键序无关 + 版本字节），**不是密码学摘要**——代码注释里写明了，免得以后有人拿它当安全边界。

## 2026-12-16 App 宿主：让 `apps/user/*` 真的亮起来

用户拍板「做 APP 宿主」。此前 `apps/` 层有一个说不通的缺口：**校验器齐全、样例齐全，但没有一行代码把样例装起来跑**——`node tools/check-app.js` 说"格式没问题"，然后就没有然后了。

- **新增 `core/app-host.js`**（宿主，纯逻辑、Node 可测）：`install` 全量校验后原子替换（新版被拒时旧版继续跑）/ `run` 单写者仲裁（同档不抢、高档抢占、留 `run.preempt` 痕）/ `tick` 逐帧产出 `toCommand` / `abort` 盖过一切但不清空 `current`（中断结束原 App 自动续上）/ `feed` 页面七 op + 三档限流 / `recordFailure` 三次失败禁用并留 `auto_rollback`。
- **新增 `web/page-bridge.js`**：iframe `sandbox="allow-scripts"`（不给 `allow-same-origin`）、消息按 `ev.source` 认人（多 App 同页不串台）、崩了渲染"最后已知状态 + 时间戳"而不是白屏。
- **测试台加 P6 面板**：装载 → 选 App/相位 → 运行 / 停止 / 中断；读数行逐帧显示 **感知亮度 / 占空比 / level / 进度 / 声音窗口 / 页面请求次数**；trace 列出 `install / run / run.preempt / run.refused / abort / expire / auto_rollback`。
- **`web/build.js` 补 `app-manifest` + `app-host`**（25 模块，6 个 smoke 全过）；`web/serve.js` 放开 `/apps/` 前缀（App 原件在 `web/` 之外），防穿越判据改成对各自根按 `base + sep` 比对。
- **修一处口径漂移**：测试台 P0 的提示写着"focus=绿灯"，而 `palette.js` 里 `focus = #ff6b3d`（暖橙）。改成"由 palette 的 role 决定，颜色不在这里写死"——写死就又是一份会漂的副本。
- **`tests/test_app_host.js` 28 项**（H 装载 5 / A 仲裁 5 / T 中断与到期 4 / F 协议与限流 7 / R 回滚 3 / C 颜色与声音 4）。全仓 **501/501（24 套）**。

浏览器实测（`node web/serve.js` + P6 面板）：preset 跑起来读数 `感知 33.6% / 占空比 9.1% / level 93`（ramp 40→0 走到 16%，gamma 2.2 压缩后占空比远低于感知亮度）；宿主中断时归零、灯条 `#ff2d2d`、声音计到"第 1/3 声"，1.6 秒后原 App 自动续上；低优先 App 被拒可见 `E_BUSY`；hybrid 的 iframe 挂上后页面自己发 `config.get`（请求计数 1），点页面「开始日落」让灯重启、点「中断」把灯切成 `abort` 红闪——**页面真的能改灯**。

一条踩出来的纪律已写进 `apps/README.md` §13.5：**拒绝与失败提示不能写在会被渲染函数覆盖的地方**。第一版 `run()` 被拒后紧跟 `renderP6()`，提示当场被冲成"灯权空闲"，用户看到的是"点了一下，什么都没发生"。

### 当日追加：断电恢复 / 一键静音 / 手机第三控制点（用户拍板）

- **断电一律回默认态**（`idle` + 不静音），不恢复、不降级 `paused`。理由：**来电时间不确定**——恢复成 running 会让用户看到一段没参与、且 TTL 已过期的专注（"还剩 12 分钟"是过期事实）；恢复成 paused 则灯一直亮着等人，人可能三天不在。配套必须做：被丢弃的那一段写成 `discarded` + `mustRecord`，否则"断电"与"没人用"在记录里长得一样。
- **一键静音**（`setMute`）：目标状态语义（不收 toggle），有自己的 `muteRev` 做 CAS，**不推进会话 `seq`**（静音不是会话事件）；只盖住提醒类，`shouldSound(true, ALARM/ABORT)` 永远为真。手势：单击管会话、**双击管静音**、长按中断。必要时点明的约束：GPIO 9 只有一个键，"一键静音"若与单击抢同一手势，误触就会把静音变成"停了番茄"。
- **手机是第三个控制点**（`canControlPoint`）：物理键与同账号手机 = `control`；跨账号（家人代办）= `request`，由设备侧确认；匿名/未知 kind 一律拒。
- `test_dual_control.js` 20 → 36 项。全仓 **404/404（21 套）**。

## 2026-12-16 设备标签、8 段亮度与一灯一会话（用户拍板 B / 霍尔 / 8 段）

三条拍板落地：

- **控制面走户内扁平**（`canControlPoint` 新实现，`core/pairing.js`）：物理键与同户手机都是 `control`，不再分账号；未加入户 / 别的户只能 `request`；未知来源 `deny`。这条覆盖 `05` §16.3 的"跨账号只给 request"——户内不再分主客。
- **配对凭证改为霍尔"贴一下"**：`createTap / verifyTap / consumeTap`，6 位码、5 分钟有效、一次一用、错 3 次作废。放弃旋钮做码的理由：贴一下更短、不用看闪码、不用容差带，且同样证明"有人站在灯前"。
- **旋钮 8 段只做手动亮度**：`quantize` 段边界留 6% 不稳带（落在边界报 `stable=false`，不猜最近段）、`brightnessOf` 用平方曲线（0 段也不全灭，最小 6%）、`nextLevel` 环绕（按键调档也能用，零引脚可替换载体）。

另补两条强约束（`07` §4）：

- **一灯一会话写成"不可达"**：`press` 加 `newSession` 判定，非空闲态显式开新一段 → `forbidden/slot-busy`，并返回 `audit{point,op,reason,state,at}` 供落记录。动作枚举里**没有** takeover 类动词，换人必须两步。
- **TTL 到期自动结束**：`expire()` → `ended` + `reason=ttl-timeout` + `mustRecord`。这是"忘按结束"不会把灯锁一整天的唯一解；暂停同样吃 TTL。

落码时暴露的一条约束：**一段负载就是一段会话**——ended 之后不许在同一条负载上"复活"，开新一段必须新建负载（新 sessionId + epoch 递增）。

测试：`dual_control` 36 → 45（+S 组 5 / +X 组 4）、`broadcast` 32 → 35（键改 session + 户内聚合）、新增 `pairing` 25。全仓 **473/473（23 套）**。

## 2026-12-16 家人群广播：把"别打扰我"变成一条可读的信号

需求原话："家人群内，应该看到 app 的广播，在番茄灯中起到免打扰的提醒。"

- **第三个面 `observe`**：与 `control`（能改）、`request`（能申请）并列，互不派生。家人能看"现在能不能打扰"，看完什么都不能改——把"能看"与"能改"绑在一起是这类系统最常见的错。
- **广播的键是"人"不是"灯"**：一人多灯取最严档（`dnd > maybe > unknown > free`）。按设备广播会让"书房空闲"被读成"他有空"。
- **四档而非两档**：`dnd`(running) / `maybe`(paused) / `free`(idle|ended) / `unknown`。少了 `maybe`，家人永远找不到开口的时机——暂停恰恰是插一句话代价最小的时刻。
- **时间 5 分钟粒度且必须向上取整**：12 分 47 秒 → "约 15 分钟"。向下取整会让家人提前推门，广播当场失效；向上取整最多让对方晚到 1 分钟。
- **跨档才发 + 30 秒往返合并**：同档内的时间推进不发，`unknown` 立即发（安全侧不等防抖）。每分钟推一条的结局是被群静音，被静音的告示等于不存在。
- **未知不等于空闲**：离线/心跳超时一律 `unknown` 且 `treatAsFree=false`。把"我不知道"显示成"空闲"，等于把家人放进一个可能正在专注的房间（同 H25"测不到不许填数值"）。
- **隐私分级**：家人只拿 `band` + 粗 ETA + 未知原因；`sessionId` / 静音状态 / 历史 / 设备位置一律不出户。静音不进广播——否则家人以为"叫了不听"是故意的。
- **灯上只用缀点**：默认最后一颗珠子低亮度常亮，**永不返回整条灯带模式**。主人专注时广播不许改主人那盏灯的亮度/颜色/节奏（`04` §6 红线）。
- 新增 `core/broadcast.js` + `tests/test_broadcast.js`（32 项）。全仓 **436/436（22 套）**。
- 未接线：家人群实际投递（飞书群/小程序"家"面板）、`lastSeen` 心跳上报、灯上缀点渲染。

## 2026-12-16 双开双控：两边都能按，状态只有一个

上一版只做了"显示扇出"，控制权还在手机——那叫远程看板，不叫双控。本版补控制面：

- `core/dual-control.js`：电工双控三性质映射（两个位置 / 一个负载 / **位置决定通断**）。按钮发**目标状态**（start/pause/finish/abort），`toggle` 直接拒——否则重发一次、丢包重试、两端各按一次都会翻两次回到原状，用户看到"按了没反应"再按，抖动自我放大。
- 冲突三情形：目标相同 → `noop` 合并（两人同按暂停是一件事）；目标不同且 `expectedSeq` 过期 → `conflict` + 回执真实状态（不是"谁最后谁赢"）；断网各按一次 → `mergeOffline` **更严者胜**（结束>暂停>运行）且丢弃必须留痕。
- 回显按 `seq` 过滤，旧广播晚到不许让界面往回跳。
- 一张分工表：**控制对称、输出不对称**——两盏灯都能操作、都亮，但只有 epoch 持有者出声。
- `tests/test_dual_control.js` 20 项（D 基本 5 / C CAS 4 / E 回显 3 / O 离线合并 4 / B 禁止项 4）。

测试：全仓 **388/388（21 套）**。

## 2026-12-16 双灯无缝接续：人走灯不灭

两盏灯（工作室/书房）人转移、灯不动、状态不中断。核心判断：**不做迁移，做复制呈现**——A 灯不停，B 灯加入，两盏对同一条 intent 求值，于是"接续"从必要动作降级为可选优化（要不要让旧灯静音省电）。

- `core/handoff.js`：session / intent / presentation 三分；幂等键 `sessionId|epoch|seq` + 定容表；epoch 围栏（旧世代用再大 seq 也覆盖不了新权威）；`remainingMs` 重锚（误差不累积，两灯进度差是毫秒级而非秒级）；TTL 与 `late_intent` 留痕；跨会话串台直接拒。
- `tests/test_handoff.js` 23 项（S 幂等 4 / E 围栏 5 / T 重锚 5 / X TTL 3 / F 扇出 4 / W 写权 2）。
- 文档 `doc/🟠-decision/05-双灯无缝接续.md`：三档架构（daemon 权威 / **手机权威起步** / 设备直连否决）、8 行失效模式表、书房→走廊→工作室时间线。第 7 行失效值得单记：**PIR 不许中断专注**，检测到无人只给记录加一句"中途离开过"。

测试：全仓 **368/368（20 套）**。

## 2026-12-16 用户改造台二版：自制 App 的闸门

把"用户能不能改自己买的设备"从结论（`apps/CUSTOM-SPEC.md` §1–§11）推进到**可执行**（§12–§20）：

- **App 包结构**：一个目录 + `manifest.json`（必需）+ 可选 `page.html`。只要 JSON 就是合法 App（`kind: "preset"`），L2 页面是"加了个界面"，不是"做 App"的前提。
- **manifest 校验器** `core/app-manifest.js`：ABI 版本、`user.` 命名空间、`@major` 与 `version` 一致、phase 键必须是 20 个 role 之一、`duration` 边界、递归扫描 L3 字段（`gpio/pwm/freq/pin…` 命中即整份拒收）、用户 App `priority` 封顶 `active`（`alarm` 只发给签名 App）、`abort` 必须 `blink` 且 `period ≤ 500 ms`、`abort` 不许静音、`gain` 是 0..1 相对值不是 dB。
- **capability 白名单定成 6 条**：`light.intent` / `ui.theme` / `sensor.declare` / `consent.state` / `config.snapshot` / `sensor.read`。关键修正——**`sensor.declare` ≠ `sensor.read`**（前者只给"支持哪些类"，不含数值；混成一条等于一个页面就能把"本设备支持测心率"写进能力清单）。
- **页面协议**：`{v,id,op,args}` / `{v,id,ok,data|error{code,msg}}`，7 个 op、6 个错误码；三档限流（意图 1/s、订阅 2/s、总 5/s）**超限丢弃不排队**（排队会顶死 C6 单核 `loop()`，丢的是采样窗口）；`iframe sandbox="allow-scripts"` 不给 `allow-same-origin`；`E_TIMEOUT` 必须退化为"最后已知状态 + 时间戳"，**不许白屏**。
- **覆盖层链**：factory → palette → l0 → l1 → session。数值取更严者（`duration` 取短、`priority` 取高但封顶），改动量必须能被单条 `{path,from,to}` 表达。
- **回滚与留痕**：页面崩了灯不能跟着黑（按 TTL 跑完，`H23`）；manifest 校验失败原子拒收；连续 3 次启动失败自动回滚上一份 `config-snapshot`；恢复出厂只清 user 层、**绝不清记录域**；恢复动作本身也要留痕。
- 新增 `tools/check-app.js`（离线校验，错误带字段路径）+ `apps/user/`（preset 与 hybrid 两个最小样例 + 七步 README）。

测试：新增 `tests/test_app_manifest.js` 24 项（M 声明 17 / P 协议 4 / O 覆盖层 3），全仓 **345/345（19 套）**；`web/build.js` 仍 23 模块、6 项 smoke 全过（`app-manifest.js` 是 Node 侧闸门，未进浏览器 bundle）。

## 2026-10-20 全新构架改造 M0–M8

小程序从「测专注的番茄钟」重构为「算效率的工作法」：`core/` 契约中立内核 + 页面适配器，P0 番茄骨架 / P1 归因 / P2 产出 / P3 效率，M4 云对比池、M5 蓝牙接 C6、M6 认知分级、M7 传感器通讯层、M8 PC 侧 proc 进程，S1 见证链本地落档。当前状态见 [README](README.md)「状态」表；阶段明细与测试矩阵（十二套 179/179）见 README 与各模块测试。

## 6. 2026-10-19 交互逻辑修复与单测（原 README §6）

> 本轮目的：验证小程序侧交互逻辑（番茄钟计时、干扰检测、状态流转），修复通读+测试中发现的真实缺陷，并建立零依赖 node 单测。

### 修复的真实缺陷（focus.js / focus.wxml）

| # | 缺陷 | 根因 | 修复 |
|---|---|---|---|
| B1 | **一次触摸计 2 次干扰** | wxml 同时绑 `bindtouchstart` + `bindtap`，微信中一次触摸双触发 | wxml 只保留 `bindtouchstart` 单通道 |
| B2 | **tap 通道无冷却** | `handleTap` 直调 `handleDisturbance`，绕过 2s 冷却窗口（README 原称"触摸计数 + 2s 冷却"名不副实） | 统一入口 `registerTouch()`，touch/tap 均走冷却 |
| B3 | **切后台回前台倒计时冻结** | 只有 `onHide`（清 timer）无 `onShow`，`endTime` 绝对时间设计本可自愈但缺重启入口 | 新增 `onShow`：会话未结束且 timer 已停时重启 tick |
| B4 | 切休息时 `timerText` 停留 `00:00` 约 1 秒 | `switchToBreak` 未重置显示文本 | `switchToBreak` 即设 `timerText: '05:00'` |
| B5 | 结束后 `data.timer` 残留旧 id | `switchToIdle` 清了 interval 未清 data，污染 `onShow` 的 `!timer` 判断 | `switchToIdle` 置 `timer: null` |

### 测试（零依赖，node 直接跑）

```bash
node tests/test_focus.js
```

- 方案：虚拟时钟（`setInterval`/`Date.now`/`setTimeout` 可控）+ mock `wx`/`Page`，用 `new Function` 注入加载**真实产品代码**（测的是产品本身而非副本）；runner 手写，对齐 ss-sim C 测试框架风格。
- **10/10 通过**：初始化 / 倒计时格式化 / 阶段状态文本 / focus→break→idle 全流转 / 2s 冷却 / 非 focus 免疫 / 双触发回归 / wxml 单绑定静态检查 / 后台冻结恢复 / 终止不重启。
- 本测试同时印证：小程序侧交互逻辑可在无硬件、无微信开发者工具的条件下完整验证——这是小程序相对固件/硬件的验证优势。

### 与原 README「改进建议」的呼应

- 建议 1（阈值配置化）、建议 2（数据持久化）仍开放，待产品决策；本轮聚焦正确性（B1–B5）与可验证性（单测）。

***

## 1. 高层摘要（TL;DR）

**影响范围：** 🟢 中等 - 对番茄钟应用进行沉浸式体验升级，新增干扰检测和呼吸灯视觉效果

**核心变更：**

- ✨ 新增触摸干扰检测功能，记录用户触摸次数并显示警告
- 🎨 重构背景动画系统，从单色切换升级为三层呼吸灯效果
- 📜 添加完整的 Apache 2.0 开源许可证弹窗
- 🎯 优化专注状态提示，增加最后5分钟和1分钟的时间提醒
- ⚙️ 新增项目配置文件，定义基础运行参数

***

## 2. 可视化概览（代码与逻辑映射）

```mermaid
graph TD
    subgraph "专注页面 - pages/focus/focus.js"
        A["onLoad()"] --> B["startFocusSession()"]
        B --> C["startTimer()"]
        C --> D["updateTimer()"]
        D --> E{时间检查}
        E -->|剩余<1分钟| F["显示最后1分钟提示"]
        E -->|剩余<5分钟| G["显示最后5分钟提示"]
        E -->|时间到| H["switchToBreak()"]
        
        subgraph "干扰检测系统"
            I["handleTouch()"] --> J["handleDisturbance()"]
            K["handleTap()"] --> J
            J --> L["disturbCount++"]
            J --> M["showAlert=true"]
            J --> N["显示Toast警告"]
        end
    end
    
    subgraph "首页 - pages/index/index.js"
        O["onLoad()"] --> P["显示使用提示"]
        Q["openLicenseModal()"] --> R["showLicense=true"]
        S["closeLicenseModal()"] --> T["showLicense=false"]
    end
    
    subgraph "视觉系统 - pages/focus/focus.wxss"
        U["layer-1"] --> V["breathe1动画"]
        W["layer-2"] --> X["breathe2动画"]
        Y["layer-3"] --> Z["breathe3动画"]
    end
```

```mermaid
sequenceDiagram
    participant User as 用户
    participant FocusPage as 专注页面
    participant Timer as 计时器
    participant Alert as 警告系统
    
    User->>FocusPage: 触摸屏幕
    FocusPage->>FocusPage: handleTouch()
    FocusPage->>FocusPage: 检查冷却时间(2s)
    alt 冷却时间已过
        FocusPage->>Alert: handleDisturbance()
        Alert->>Alert: disturbCount++
        Alert->>Alert: showAlert=true (1秒)
        Alert->>User: 显示警告Toast
    end
    
    FocusPage->>Timer: 每秒更新
    Timer->>FocusPage: updateTimer()
    alt 剩余<5分钟
        FocusPage->>User: 显示"专注中 (最后5分钟)"
    else 剩余<1分钟
        FocusPage->>User: 显示"专注中 (最后1分钟)"
    end
```

***

## 3. 详细变更分析

### 🎯 专注页面逻辑增强（pages/focus/focus.js）

**变更说明：** 新增完整的干扰检测机制，提升专注体验

**新增数据字段：**

| 字段名              | 类型      | 默认值   | 说明         |
| :--------------- | :------ | :---- | :--------- |
| `disturbCount`   | Number  | 0     | 干扰次数计数器    |
| `showAlert`      | Boolean | false | 是否显示警告覆盖层  |
| `lastTouchTime`  | Number  | 0     | 上次触摸时间戳    |
| `TOUCH_COOLDOWN` | Number  | 2000  | 触摸冷却时间（毫秒） |

**核心方法变更：**

1. **`handleTouch()`** - 处理触摸开始事件
   - 检查当前状态是否为专注模式
   - 验证触摸冷却时间（2秒防抖）
   - 触发干扰处理逻辑
2. **`handleTap()`** - 处理点击事件
   - 直接触发干扰处理（无冷却限制）
3. **`handleDisturbance()`** - 统一干扰处理逻辑
   ```javascript
   // 核心逻辑
   const newCount = this.data.disturbCount + 1
   this.setData({ disturbCount: newCount })
   this.setData({ showAlert: true })
   setTimeout(() => {
     this.setData({ showAlert: false })
   }, 1000)
   ```
4. **`updateTimer()`** - 增强计时器更新
   - 新增时间提醒逻辑：
     - 剩余 < 1分钟：显示"专注中 (最后1分钟)"
     - 剩余 < 5分钟：显示"专注中 (最后5分钟)"
     - 其他：显示"专注中"

***

### 🎨 专注页面视觉重构（pages/focus/focus.wxml + .wxss）

**变更说明：** 从单色背景升级为多层呼吸灯动画系统

**模板结构变更：**

```xml
<!-- 新增三层呼吸灯背景 -->
<view class="breathing-layer layer-1"></view>
<view class="breathing-layer layer-2"></view>
<view class="breathing-layer layer-3"></view>

<!-- 新增干扰计数显示 -->
<view class="disturb-count">干扰: {{disturbCount}}次</view>

<!-- 新增警告覆盖层 -->
<view class="alert-overlay {{showAlert ? 'active' : ''}}"></view>
```

**动画系统重构：**

| 动画名称       | 持续时间 | 延迟 | 缩放范围      | 透明度范围      |
| :--------- | :--- | :- | :-------- | :--------- |
| `breathe1` | 5s   | 0s | 0.6 → 1.5 | 0.3 → 1.0  |
| `breathe2` | 6s   | 1s | 0.4 → 1.8 | 0.2 → 0.7  |
| `breathe3` | 7s   | 2s | 0.3 → 2.0 | 0.15 → 0.5 |

**状态颜色方案：**

| 状态   | 主色调             | 渐变效果      |
| :--- | :-------------- | :-------- |
| 专注模式 | `#00b894` (绿色)  | 三层绿色径向渐变  |
| 休整模式 | `#fdcb6e` (黄色)  | 三层黄色径向渐变  |
| 警告状态 | `#e17055` (橙红色) | 80%透明度覆盖层 |

***

### 📄 首页功能扩展（pages/index/index.js + .wxml + .wxss）

**变更说明：** 新增许可证弹窗功能和呼吸灯背景

**新增方法：**

| 方法名                   | 功能                               |
| :-------------------- | :------------------------------- |
| `openLicenseModal()`  | 打开许可证弹窗（设置 `showLicense: true`）  |
| `closeLicenseModal()` | 关闭许可证弹窗（设置 `showLicense: false`） |

**许可证弹窗结构：**

```xml
<view class="license-modal" wx:if="{{showLicense}}">
  <view class="license-mask" bindtap="closeLicenseModal"></view>
  <view class="license-content">
    <view class="license-header">
      <text class="license-title">Apache License</text>
      <view class="license-close" bindtap="closeLicenseModal">×</view>
    </view>
    <scroll-view scroll-y class="license-body">
      <!-- 完整的 Apache 2.0 许可证文本 -->
    </scroll-view>
  </view>
</view>
```

**首页呼吸灯动画：**
与专注页面类似，首页也添加了三层呼吸灯背景，但使用统一的绿色主题（`#00b894`），营造一致的视觉体验。

***

### ⚙️ 项目配置新增（project.private.config.json）

**新增配置文件：**

```json
{
  "libVersion": "3.15.2",
  "projectname": "TheTomatoLight4Wechat",
  "setting": {
    "urlCheck": true,
    "coverView": true,
    "lazyloadPlaceholderEnable": false,
    "skylineRenderEnable": false,
    "preloadBackgroundData": false,
    "autoAudits": false,
    "showShadowRootInWxmlPanel": true,
    "compileHotReLoad": true
  }
}
```

**配置说明：**

- **libVersion**: 微信小程序基础库版本 3.15.2
- **compileHotReLoad**: 启用热重载，提升开发效率
- **urlCheck**: 启用 URL 安全检查
- **skylineRenderEnable**: 禁用 Skyline 渲染引擎（使用 WebView）

***

## 4. 影响与风险评估

### ⚠️ 破坏性变更

无破坏性变更，所有修改为新增功能或视觉优化。

### 🔍 测试建议

**功能测试：**

1. ✅ **干扰检测功能**
   - 在专注模式下触摸屏幕，验证干扰计数增加
   - 验证警告覆盖层显示1秒后自动消失
   - 验证2秒冷却时间内重复触摸不会增加计数
2. ✅ **时间提醒功能**
   - 验证剩余5分钟时显示"专注中 (最后5分钟)"
   - 验证剩余1分钟时显示"专注中 (最后1分钟)"
3. ✅ **状态切换**
   - 验证专注模式（绿色呼吸灯）
   - 验证休整模式（黄色呼吸灯）
   - 验证番茄周期完成后自动返回首页
4. ✅ **许可证弹窗**
   - 点击"查看开源许可证"按钮打开弹窗
   - 点击遮罩层或关闭按钮关闭弹窗
   - 验证弹窗内容可滚动

**性能测试：**

- ⚡ 验证三层呼吸灯动画流畅度（60fps）
- ⚡ 验证计时器精度（±1秒误差内）
- ⚡ 验证长时间运行无内存泄漏

**兼容性测试：**

- 📱 验证在不同屏幕尺寸下的显示效果
- 📱 验证在微信小程序基础库 3.15.2 上的兼容性

***

## 5. 代码质量观察

### ✅ 优点

- **用户体验优化：** 干扰检测功能有效提升专注效果
- **视觉一致性：** 呼吸灯动画在首页和专注页面保持一致
- **代码结构清晰：** 干扰检测逻辑独立封装，易于维护
- **合规性：** 添加完整的开源许可证，符合开源规范

### 💡 改进建议

1. **干扰阈值配置：** 考虑将干扰警告阈值（如3次后显示更强烈警告）配置化
2. **数据持久化：** 考虑将干扰次数保存到本地存储，用于统计分析
3. **动画性能优化：** 对于低端设备，可考虑减少呼吸灯层数或降低动画复杂度

***
