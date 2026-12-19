# 番茄灯 · Android 端原生悬浮灯（`html/android/tomato-light/`）

一盏**常驻最前**的专注灯。与 `html/pc/tomato-light-mvp/` 同级、同视觉语言、同状态机，
但不是把 PC 版塞进模拟器：形态换成了 Android 系统自带的悬浮窗层。

- 点一下灯 = 开始 25 分钟专注；点开始后**窗口里不再有任何控件**，只剩光晕与计时。
- 单指拖动；双指捏合缩放，或用**右下角抓手**单指缩放（缩到 110dp 以下自动变圆灯，下限 56dp；面板最大 360×480dp）。
- 右上角三枚角标：**静音 / 缩成圆灯 / 关闭本轮**（PC 版红黄绿角标的语义重映射）。视觉直径 36dp（`min(18dp, 面板宽×0.095)`），图形占圆直径 0.55，命中区按"圆心+半径"算到 48dp（Material 触摸目标下限），取圆心最近的那枚，接缝处不会误触发。
- **短按「关闭本轮」= 只关本轮**（回待机，灯留着）；**长按「关闭本轮」600ms = 彻底收灯**（存档 → 移窗口 → 撤通知 → 停服务），触发时给一次 45ms 振动确认。
- **贴边收灯条**：拖到屏幕左/右边缘收成竖条（46dp 宽），拖到上/下边缘收成横条；灯条保留玻璃底、状态色与呼吸光晕，点一下或长按即回面板，把它拖离贴着的那条边 30dp 以上也会自动还原面板。
- 不透明度 30%–100% 可调；四态（待机 / 专注 / 休息 / 完成）都是自绘磨砂玻璃。
- 熄屏停帧、计时不停；重新亮屏即恢复当前帧。

方案与边界判据（为什么是悬浮窗、为什么不贴状态栏、为什么不采屏）见
[`../../doc/🟠-decision/13-安卓端原生悬浮灯-方案边界.md`](../../doc/🟠-decision/13-安卓端原生悬浮灯-方案边界.md)。

## 构建

工具链已装在 `C:\Users\load\Android\`（JDK 17 / commandline-tools 13114758 / platform-35 / build-tools 35.0.0 / Gradle 8.9）。

### 两个 flavor：正式版 / MVP 演示版

同一份源码出两个包，**包名不同，可以同时装在一台机器上**（各自的 data 目录、通知渠道、桌面图标互不干扰）：

| flavor | applicationId | 桌面标签 | 说明 |
|---|---|---|---|
| `hw` | `com.aicu.tomato.light` | 番茄灯 | 正式版，后续接硬件 |
| `mvp` | `com.aicu.tomato.mvp` | 番茄MVP | 纯本机演示版，**不含任何连硬件代码**，功能与当前完全一致 |

```
cd html\android\tomato-light
C:\Users\load\Android\gradle\gradle-8.9\bin\gradle.bat --no-daemon assembleHwRelease assembleMvpRelease
```

输出（R8 + shrinkResources，用 debug 密钥签名，仅供自装）：

- 正式版：`app\build\outputs\apk\hw\release\app-hw-release.apk`（**73.1 KB / 74,811 字节**）
- MVP：`app\build\outputs\apk\mvp\release\app-mvp-release.apk`（**73.1 KB / 74,839 字节**）

比 v0.1.4 的 65,981 字节涨约 9 KB，原因是内置了协议页：`assets/protocol.html`（约 9.5 KB 未压缩）+ `ProtocolActivity` + 自适应图标矢量。

调试包换成 `assembleHwDebug` / `assembleMvpDebug`，路径在 `apk\<flavor>\debug\`。
仓库 `.gitignore` 不跟踪 `app/build/`、`*.apk`。

## 装到手机

```
:: 正式版
C:\Users\load\Android\sdk\platform-tools\adb.exe install -r app\build\outputs\apk\hw\release\app-hw-release.apk
:: MVP 演示版（可与上面共存）
C:\Users\load\Android\sdk\platform-tools\adb.exe install -r app\build\outputs\apk\mvp\release\app-mvp-release.apk
```

启动组件名注意：namespace 不变，所以 MVP 的 Activity 是 `com.aicu.tomato.mvp/com.aicu.tomato.light.SetupActivity`（包名与类名不同源，这是 flavor 只改 applicationId 的必然结果）。

## 图标与协议页

- **图标**：自适应图标（`mipmap-anydpi-v26/ic_launcher[_round]`），前景是绿色圆环（`drawable/ic_launcher_foreground.xml`，线性渐变 #7DFFCE→#00D09A→#009E7C，环宽 7/108），背景是径向深绿（`ic_launcher_background.xml`），另带 `ic_launcher_mono` 给 Android 13+ 主题图标。通知小图标是纯白环 `drawable/ic_ring.xml`（系统只取 alpha）。
- **协议页**：`assets/protocol.html`（唯一副本，离线、无 JS），入口是引导页的「查看控灯协议 v1」按钮，由 `ProtocolActivity` 加载（WebView，禁 JS、禁文件访问）。同一份文件也可直接用浏览器打开。
- **版本号**：引导页标题下方常显 `v0.2.1（6）· 包名`，协议页顶部也带版本。（v0.2.1 = 线 A P0 熄屏降频/崩溃日志/看门狗/通知快捷；线 B 手机适配叠加在同一版本上。）

首次打开是**授权引导页**，三项必须逐项点亮（黄色✕ → 绿色✓）：

| 项 | 为什么必须要 | 页面上给的入口 |
|---|---|---|
| 悬浮窗权限 | 不给就根本画不出灯，`Settings.canDrawOverlays()` 为假 | `ACTION_MANAGE_OVERLAY_PERMISSION` |
| 通知权限（13+） | 前台服务必须挂常驻通知，否则系统直接杀 | 运行时申请 + 通知设置页 |
| 电池不优化 | 国产 ROM 会在锁屏几分钟后清掉后台 | `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` |

国产 ROM 还要再手动开两处，**App 侧无法绕过**：小米/红米「后台弹出界面」；华为/荣耀「应用启动管理 → 手动管理」。

## 代码结构（零第三方依赖，不引 Compose）

| 文件 | 职责 |
|---|---|
| `TomatoLight.kt` | 纯状态机与时间模型：`IDLE/FOCUS/BREAK/COMPLETED` + `spent/runStart`，暂停折进 `spent`；`elapsedRealtime()` 驱动，`Snapshot` 可存可恢复（重启判定 `now < runStart`） |
| `Prefs.kt` | `SharedPreferences`：位置、尺寸、不透明度、形态（`form`：面板/圆灯/竖条/横条）、灯条长度、上列 Snapshot 字段 |
| `GlassPainter.kt` | 磨砂玻璃绘制：竖向渐变 `#1E2129→#0C0D10` + 64×64 噪点 tile + 1dp 白边 + 顶部内高光；`stageAccent` 四态强调色；`breath()` 0.3Hz（待机 0.12Hz） |
| `LightView.kt` | 自绘视图：`Form{PANEL,ROUND,BAR_V,BAR_H}` 四形态、角标（视觉 36dp / 命中 48dp / 图形占 0.55 / 圆心最近命中）、右下抓手、灯条绘制（横条 / 旋转 90° 的竖条）、触摸分发（拖动 / 抓手缩放 / 捏合 / 点按优先命中角标 / 长按关闭角标收灯） |
| `Synth.kt` | 运行时合成音效（`AudioTrack` PCM，不落音频文件）：投币音 800→1000Hz，完成音 21 音上行琶音 |
| `OverlayService.kt` | 前台服务 + `TYPE_APPLICATION_OVERLAY` 窗口 + 驱动循环（**亮屏 100ms / 熄屏 1000ms**）+ 常驻通知（含**暂停/继续/收灯**三键）+ 熄屏换挡 + 位置尺寸落盘 + 边界夹取 + `snapOrRelease()`（面板↔竖条/横条互转，含角落手势方向判定与 `barEdge` 记录）+ 灯控端口接线（`reportLamp()`） |
| `SetupActivity.kt` | 授权引导页（纯代码 UI，无 XML 布局）：版本号常显、三项检查、不透明度 SeekBar、显示/收起、协议入口、灯地址、**按需出现的「诊断日志（崩溃 N 次）」**、ROM 提示 |
| `CrashLog.kt` | 崩溃与降级留痕：`Thread.setDefaultUncaughtExceptionHandler` → `filesDir/crash-<ts>.txt`（留 5 份）+ `notes.log`（留 20 行）。**纯 `java.io`，禁用 `kotlin.io`/`kotlin.collections` 扩展族**（会整族拉进 dex，实测 +2.7 KB） |
| `TomatoApp.kt` | `Application`，`onCreate` 里装崩溃 handler（Manifest 已挂 `android:name`） |
| `ProtocolActivity.kt` | 只读文档页，一个 Activity 两个用途：hw 用 WebView 加载协议页；`EXTRA_DOC=license` 时用 TextView 显示 Apache 2.0 全文（WebView 读 `.txt` 在 API 31 是空白页，实测踩到） |
| `assets/LICENSE.txt`（main） | Apache 2.0 全文（仓根 `LICENSE` 副本，11,568 B），**两个 flavor 都带**；设置页「许可（Apache 2.0）」入口 |
| `assets/protocol.html`（**hw**） | 控灯协议 v1 的**唯一副本**：命令语义、`mode` 表、前向兼容三铁律、固件 `strstr` 三红线、四级发现、降级表、三端适配。**只打进 hw**，mvp 包里没有这份文件、设置页也没有入口 |
| `AndroidManifest.xml` | `specialUse` 前台服务类型 + `PROPERTY_SPECIAL_USE_FGS_SUBTYPE=pomodoro_timer_overlay` |
| `res/drawable/ic_launcher_foreground.xml` | 图标前景：绿色圆环（渐变 #7DFFCE→#00D09A→#009E7C，环宽 7/108）+ 一道淡光弧 |
| `res/drawable/ic_launcher_background.xml` / `ic_launcher_mono.xml` | 图标背景（径向深绿）/ Android 13+ 主题图标单色层 |
| `res/drawable/ic_ring.xml` | 通知小图标：纯白环（系统只取 alpha） |
| `res/drawable/ic_pause.xml` / `ic_play.xml` / `ic_stop.xml` | 通知快捷键矢量图标：暂停 / 继续 / 收灯（收灯键用它取代原来的 `ic_ring`） |
| `res/mipmap-anydpi-v26/ic_launcher[_round].xml` | 自适应图标声明（含 monochrome） |
| `LampStatus.kt`（main） | 线 B 手机侧：`LightPort` 端口接口 + `LampState` 三态 + `LampStatus`，两 flavor 共享 |
| `LightPortImpl.kt`（hw） | 真灯控：HTTP `/ping` + `/api/aicu/cmd`、独立 HandlerThread、协商/限流/幂等/60s 重试/私网校验 |
| `LightPortImpl.kt`（mvp） | no-op 桩（零 `java.net.*`），演示版不含连硬件代码 |
| `res/xml/network_security_config.xml` | 明文例外：XML 整体放行 + 代码层私网校验兜底（详见 17 档 §4.1 Q3 偏差） |

版本：两个 flavor 共用 versionName 0.2.1 / versionCode 6 / minSdk 31 / targetSdk 35。hw=`com.aicu.tomato.light`，mvp=`com.aicu.tomato.mvp`，可共存安装。体积：**hw 104,959 B（102.5 KB）/ mvp 90,577 B（88.5 KB）**——mvp 已去协议页、只留许可全文。

## 灯控适配（线 B 手机侧 · 2026-12-19）

`hw` flavor 现在能连局域网里的番茄灯（纯手机侧，固件侧另案）：

- **设置页多一项「灯地址」**：填 IPv4 私网地址（如 `192.168.1.7`），点「测试」立即协商并显示状态；留空 = 只做本机计时。**公网 IP / 域名一律不接受**（端口层私网校验拒绝），这是"绝不用明文连公网"的真实边界。
- **四态灯控**：开始 → `mode=1`、暂停 → `paused=1`、休息 → `mode=2`、完成 → `mode=3`、收灯/待机 → `mode=0`。只在状态真正变化时发，不在 100ms tick 里逐帧发。
- **协商**：启动和改地址时读 `/ping`。当前固件还没 `caps`（属 v2.1.1 待做），按规约退到 v1 最小集（认为 `set_mode` 可用）；只有明确返回 `caps` 且不含 `set_mode` 才显示「仅计时」。
- **限流幂等**：自限 1 条/秒、同 mode 合并、超时重试最多 2 次且全程复用同一 `id`（8 hex）。
- **断连降级**：超时/5xx → 标离线 → 60s 后重试；重连成功自动补发当前 mode。界面左下角一个小点：绿=已连接 / 红=离线 / 灰=仅计时，**绝不弹错、绝不打断计时**。
- **命令格式**：`{"cmd":1,"mode":0-3,"duration_sec":…,"v":1,"paused":0/1,"id":"8hex","src":"android"}`，逐字段对上固件 `strstr` 解析器（cmd 一位数、src 不撞 token）。

> ⚠️ **现在装真机点开始只会看到 HTTP 200，灯不会亮**——固件 v2.1.0（灯效执行层）与灯珠实物对版尚未做（`17` 档 §1 的地基）。这是固件侧待办，不是手机侧的 bug。手机侧全部逻辑已就位，待固件长好就能接上。

详见 [`../../doc/🟠-decision/17-安卓MVP优化与固件手机适配进度表.md`](../../doc/🟠-decision/17-安卓MVP优化与固件手机适配进度表.md) §4.1。

## 已知限制（预期行为，不是 bug）

1. **系统真模糊没有**：Android 不允许第三方 App 给自己的悬浮窗贴系统 blur，采屏（MediaProjection）也被排除。所以玻璃是 L1 伪磨砂 + L2 纯半透明两级降级——观感接近 PC 版，但严格说不是系统级背景虚化。
2. **别的 App 可以把灯藏掉**：银行/支付类 App 会设 `HIDE_OVERLAY_WINDOWS`，进入这类页面临时看不到灯属正常。
3. **锁屏与权限弹窗不显示**：系统层级高于悬浮窗，同样不做对抗。
4. **常驻通知去不掉**：Android 不允许"长期后台计时却不显示通知"。彻底退出有三条等价路径：长按「关闭本轮」角标、通知里的「收灯」、引导页的「收起悬浮灯」，三者都走同一个 `stopEverything()`。
5. **贴边收灯条只做"贴边"，不做"自动隐藏"**：手指从屏幕边缘向里划仍会触发系统返回手势，所以灯条贴在左右边缘时会吃掉一部分手势区，长度上限压到 280dp，且可拖离边缘 30dp 以上还原面板。
6. **圆灯形态没有角标**：缩成圆灯后三枚角标不画（会挤成一团），改用**长按 600ms 回面板**，短按仍是"点一下"语义。
7. **灯条形态没有角标**：46dp 宽的条塞不下三枚角标，点一下（或长按）就回面板，静音/关闭在面板里点。
8. **模拟器不等于真机**：已在 Android 12（API 31、x86_64、1080×2340）模拟器跑通主流程，见下节；国产 ROM 的后台策略仍需真机复核。
9. **体积从 73.1 KB 长到 88.5 KB（MVP）**：v0.2.1 新增两个 API 面（通知动作、崩溃留痕）把 Kotlin stdlib 拉宽；协议页已移出 mvp（只进 hw），但按用户口径补了 Apache 2.0 全文（11,568 B 源文件），两块都高度可压缩。对外引用体积请用 88.5 / 102.5 KB 这一组。
10. **渲染看门狗（A3）未做假异常注入**：降级分支能编译、路径可达，但"注入后灯仍在、服务不重启"这条判据还欠一次真实验证。

## 模拟器实测（Android 12 / API 31 / x86_64 / 1080×2340 / density 2.75）

用 AVD `t31`（`system-images;android-31;default;x86_64` + Pixel 5 机型）无窗口启动，`adb` 注入触摸与 `screencap` 取帧逐条核验。**测得并修掉 1 个致命崩溃 + 4 个交互缺陷**：

| 现象 | 根因 | 修法 |
|---|---|---|
| 首次点「显示悬浮灯」直接崩，服务起不来（`Unable to start service ... NullPointerException` on `Matrix.setScale`） | `GlassPainter` 字段初始化顺序错：`noiseTile = buildNoiseTile()` 写在使用 `noiseMatrix/noiseShader` 之前 | 缩放矩阵改成 `buildNoiseTile()` 内的局部变量，删掉字段 `noiseMatrix` |
| 手指拖 600px，窗口只挪约 44% | 拖动用 view 内坐标 `e.x/e.y` 做差，而窗口跟着手指动，坐标系自己动、位移被吃掉 | 拖动/捏合/点按判定全改 `e.rawX/rawY`（角标命中仍用 view 内坐标） |
| 重启 App 位置回默认 (40,240) | 位置只在 `onDestroy` 里存，被系统杀掉就丢 | `moveBy` 置脏标记，tick 每 5 秒存一次，`stopEverything()` 也存 |
| 缩成圆灯后没法回面板 | 圆灯态不画角标，等于没有出口 | 圆灯**长按 600ms** 回面板 |
| 点「关闭」角标整盏灯没了 | 直接 `stopEverything()`，与「只关本轮」语义不符 | 改为 `abort()` + 存状态 + 刷通知，灯留着 |
| 拖到屏幕右下角会钻到导航栏底下 | `clampInto()` 按全屏 bounds 夹，但系统会按系统栏内缩窗口 | 改用 `currentWindowMetrics.bounds` 减 `windowInsets.getInsetsIgnoringVisibility(systemBars())` |

已上机确认：引导页三项权限实时状态与不透明度滑杆；出灯 550×715；点一下开始（`AudioTrack` 记 11025 帧 = 250ms 投币音）+ 专注 24:56 且无控件；暂停→「已暂停 · 点一下继续」→恢复；熄屏 20 秒再亮屏计时从 23:47 推进到 23:22（停帧不停表）；缩圆角标→198×198 圆灯显示分钟；长按圆灯回面板；拖动后 `force-stop` 重启位置仍在 (40,509)；专注到点→休息（暖黄卡 + `AudioTrack` 149,058 帧 = 3.38s 完成音）+ 通知「休息中 · 04:57」；休息到点→完成（橙卡「完成 / 点一下，再来一个」）+ 通知「完成一个番茄 · 已完成 1 个」；点完成回待机「25:00 点一下开始」；静音角标变绿且 `muted=true` 落盘；「收起悬浮灯」把窗口与通知一起收掉、进程无残留崩溃日志。

## 验收清单（装机后逐条走）

| # | 动作 | 期望 | 模拟器 |
|---|---|---|---|
| 1 | 装 APK → 打开 | 引导页三项状态正确反映真实权限 | ✅ |
| 2 | 不授悬浮窗直接点「显示悬浮灯」 | 提示"先授予悬浮窗权限"并跳设置，不崩 | ✅ |
| 3 | 授全三项 → 显示 | 灯出现在上次位置；看不清就调不透明度 | ✅ |
| 4 | 拖动 | 跟手，松手不出屏，重启 App 位置还在 | ✅ |
| 5 | 双指放大/缩小 | 连续缩放；缩到 110dp 以下变圆灯；最小 56dp | ⚠️ 单指拖动与圆灯缩放下限已验证；多点捏合 `adb input` 注入不了，待真机 |
| 6 | 点灯 | 投币音 + 进入专注；此后界面无控件，只有光晕与倒计时 | ✅ |
| 7 | 专注中点一下 | 暂停（计时冻结）；再点继续 | ✅ |
| 8 | 等 25 分钟 | 切休息（暖黄）+ 完成音（若未静音）| ✅（伪造 `spent/runStart` 到点触发）|
| 9 | 点静音角标 | 之后不再出声；状态落盘 | ✅（角标变绿 + `muted=true`）|
| 10 | 熄屏 5 分钟再亮屏 | 计时正确推进（不错停），画面立即恢复 | ✅（熄屏 20s 验证）|
| 11 | 下拉通知 | 文案随剩余时间变化，「收灯」能停服务并移除窗口 | ✅ |
| 12 | 关闭本轮角标 | 回待机（灯还在），不是杀掉服务 | ✅ |
| 13 | 休息 5 分钟到点 | 橙卡「完成」+ 完成音 + 计数 +1 | ✅ |
| 14 | 触摸屏点三枚角标 | 角标视觉直径 36dp（窄面板按宽度收缩），命中 48dp，指腹一次点中，接缝处不误触发 | ✅（454×619 与 471×631 两种面板；点静音正确切换、点关闭只关本轮） |
| 19 | 长按「关闭本轮」角标 600ms | 窗口消失 + 常驻通知撤销 + 服务停止（`dumpsys` 里 `ServiceRecord` 为 0），有 45ms 振动 | ✅ |
| 20 | 长按后再点桌面图标 | 能重新出灯，位置/形态按 prefs 恢复 | ✅ |
| 15 | 拖右下角抓手 | 单指连续改窗口宽高，最小 96dp 以下抓手失效 | ✅（550×715 → 454×619） |
| 16 | 拖到屏幕上/下/左/右边缘 | 收成对应方向的灯条（46dp 厚、长度 150–280dp），保留状态色与呼吸 | ✅（右 127×715、左 127×619、下 550×127、上 454×127） |
| 17 | 点一下灯条 | 回面板，尺寸取上次面板尺寸，位置围绕原灯条居中 | ✅ |
| 18 | 把灯条拖离贴着的边 30dp 以上 | 自动还原成面板（角落贴双边时只看贴着的那条边） | ✅ |

模拟器复现技巧（调试用）：`adb root` 后直接改 `/data/data/com.aicu.tomato.light/shared_prefs/tomato_light.xml` 的 `stage/spent/runStart` 再造临期快照，能免等 25 分钟验证状态迁移；`dumpsys notification --noredact` 抓通知文案；`dumpsys window windows` 看 `mAttrs` 与 `mFrame` 核对窗口实际位置（**`lp.y` 相对 app bounds，本机 `mAppBounds.top=136`，实际屏幕 y = lp.y + 136**）。

第二轮实测（角标 / 抓手 / 贴边灯条）又抓到 1 个逻辑缺陷：

| 现象 | 根因 | 修法 |
|---|---|---|
| 贴在上边缘的横条拖到屏幕中间也不还原面板 | 判"离边缘多远"取四条边的最小值，而贴角的灯条同时贴着两条边（左边 0），另一条边把还原拦住了 | 记 `barEdge`（0 左 / 1 右 / 2 上 / 3 下），只按"贴着的那条边"判断；重启后按落点离哪条边更近反推 |


第三轮实测（v0.1.3 角标放大 + 长按收灯）：

| 现象 | 根因 | 修法 |
|---|---|---|
| 角标看着还是小 | 圆放大了但图形只占圆心直径 0.40，底色 alpha 仅 0.12，视觉上是"大淡圈里一个小图" | 图形占比提到 0.55、描边 2→2.4dp、底 alpha 0.12→0.18，同时半径 `14dp→min(18dp, 宽×0.095)` |
| 接缝处点右边那枚可能触发左边那枚 | 命中区是外扩 5dp 的矩形，按 0→1→2 顺序先命中先返回；直径放大后相邻命中圈重叠 | 改"圆心 + 半径"圆形命中，取圆心最近的那枚；命中直径补到 48dp |

验证：454×619 与 471×631 两种面板下角标明显变大且不误触发；点静音正确切换（喇叭图标在"有声/静音"两态间变化）；短按关闭角标只回待机、窗口与通知都在；长按关闭角标 600ms → 窗口消失、`NotificationRecord` 计数 0、`ServiceRecord` 计数 0，再点桌面图标能重新出灯并恢复原位置形态。

第四轮实测（v0.1.4 向后兼容三处修正）：

| 现象 | 根因 | 修法 |
|---|---|---|
| 读到不认识的 `stage` 会把整条快照丢掉，等于连灯的位置、尺寸、静音一起没了 | `loadState()` 里 `Stage.valueOf` 失败直接 `return null` | 快照写 `stateSchema=1`；未知枚举名退回 `IDLE`、只把计时归零，`muted`/`completed` 照常恢复；快照版本比本包新时按"没有"处理 |
| 静音态长按收灯仍会振一下，"静音"名不副实 | 振动没看 `muted` | `onQuit()` 加 `if (light?.muted != true)`，静音即不震 |

验证：把 `stage` 手改成 `FOCUS_V2`（模拟未来版本写入）后重启 → 面板回到 25:00 待机，位置/尺寸原样，`logcat -b crash` 空；点静音角标后 `muted=true` 落盘；静音态长按关闭 900ms → 悬浮窗消失、本包 `ServiceRecord` 0、通知清零、无崩溃。


### 第五轮实测（v0.2.0 图标 / 协议页 / 双 flavor 共存）

AVD `t31`（API 35，1080×2340）上 `install -r` 两个 release 包均 Success，`pm list packages` 同时存在 `com.aicu.tomato.light` 与 `com.aicu.tomato.mvp`：

- 应用抽屉：两枚完全相同的绿色圆环图标并排，标签「番茄M…」与「番茄灯」可区分（`SetupActivity` 的 `android:label` 专门缩短为 `番茄MVP`，桌面只放得下 4 字）。
- 设置页：标题「番茄灯 MVP · 安卓端」，其下绿色小字 `v0.2.0（5）· com.aicu.tomato.mvp`，三项授权、不透明度滑杆、三按钮。
- 协议页：「查看控灯协议 v1」→ 环 logo + 标题 + 「协议版本 v1」+ 各节渲染正常，`pre` 块横向可滚。
- 出灯与状态：MVP 面板 `mAttrs={(40,240)(550x715)}`，通知「待机 · 点悬浮灯开始 25 分钟专注」；点灯体后 1 秒内通知变「专注中 · 24:58」。
- **共存**：两版同时出灯时 `dumpsys window windows` 里 `Window{... com.aicu.tomato.light}` 与 `Window{... com.aicu.tomato.mvp}` 同时存在，互不冲突（各自 data 目录、通知渠道、图标）。

### 第六轮实测（v0.2.1 · 线 A P0 四项 + 与线 B 端口共存）

同一 AVD `t31`，`assembleMvpRelease` + `assembleHwRelease` 双包通过后装 `com.aicu.tomato.mvp` 走一遍：

- **A1 熄屏降频**：专注中读 `/proc/<pid>/stat`，亮屏 30 s 增 **590 jiffies（约 19.7% 一个核）**；`input keyevent 26` 熄屏后 30 s 增 **0 jiffies**；再唤醒 tick 立即恢复。模拟器熄屏会把进程整段冻结，所以"熄屏是否仍准点 1 s 跳"这一条只能真机确认（计时按时间戳算，抖动不影响结果）。
- **A2 崩溃日志**：`adb shell am crash com.aicu.tomato.mvp` → `files/crash-20261219-094350.txt`（793 B）落盘，头三行 `app= / version=0.2.1(6) / android=12 / sdk 31`，后接完整堆栈；重启后设置页出现「诊断日志（崩溃 1 次）」，点开可看可复制。顺带确认 `START_STICKY`：进程被杀后悬浮灯自动回来、计时续走（21:58），不是从头开始。
- **A4 通知快捷键**：暂停态通知展开只有「继续」「收灯」（专注态才出「暂停」，按状态挂键而非 toggle）；点「继续」后通知文案 `专注已暂停 · 24:29` → `专注中 · 24:20`，秒数正常推进；`dumpsys` 记 `isForeground=true foregroundId=1001 foregroundNoti actions=2`。
- **状态**：`v0.2.1（6）· com.aicu.tomato.mvp`；设置页同时出现线 B 的「灯地址」输入 + 「测试」（MVP 里是 no-op 桩，点了不会有网络动作）。
- **A3 看门狗**：本轮**只验到代码路径与降级分支进包**，没做假异常注入，判据仍欠一次。

## 许可（Apache License 2.0）



本仓（含本安卓工程）采用 **Apache License 2.0**，与主仓 `aicu-ss` 同一许可、同一署名，英文全文见仓根 [`LICENSE`](../../../LICENSE)。

```
Copyright (c) 2026 悦和美物（YinHarmonoy，chider）
Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

改本工程文件即视为按 Apache 2.0 第 5 条向本项目提交贡献。

**两件容易混的事**：

- **许可**（Apache 2.0 + 上述署名）是本项目的法律条款，随分发附上；本 README 即为其在安卓工程侧的位置。
- **控灯协议 v1**（`assets/protocol.html`，仅 hw）是设备/端之间的通信约定，不是许可。App 里「查看控灯协议 v1」入口现在指向后者。
- **App 内入口**：设置页「许可（Apache 2.0）」→ 显示 `assets/LICENSE.txt` 全文（两 flavor 都有）；「查看控灯协议 v1」只在 hw 出现（2026-12-19 起 mvp 不带协议文档）。

> 待办（下一版，本轮不改程序）：固件仓的许可声明下一次修改时同步补上。
## 未做（二期）

- 接母体 `LightPort` / 状态上报：**`hw` flavor 已接最小闭环**（2026-12-19，见上文「灯控适配」），`mvp` 仍是 no-op 桩；状态**上报**（App → 母体）与 `/status` 回读（A5）未做。协议与降级规则见 [`../../doc/🟠-decision/14-灯控端口规约-三端传输抽象.md`](../../doc/🟠-decision/14-灯控端口规约-三端传输抽象.md)。
- 自动发现（A4：缓存 → mDNS → UDP 40404 → 手填）：`hw` 目前只有"手填 IP"这一条路，靠固件 v2.2.0 才有多播应答。
- BLE 观察（只读 BAND 广播）：依赖固件落码，权限与配额边界见 [`../../doc/🟠-decision/15-安卓系统能力边界-蓝牙WiFi与本地网络.md`](../../doc/🟠-decision/15-安卓系统能力边界-蓝牙WiFi与本地网络.md)。
- 开机自恢复（本轮移除了 `RECEIVE_BOOT_COMPLETED`，不留空权限）。
- 长休、每 4 个番茄的长休节拍、专注力档位（P9 那套在 `core/`，不在本期）。
- 系统真模糊（若未来 Android 开放跨窗口 blur 给三方悬浮窗，再评估）。
- 下一版候选功能（固件灯效映射、真发命令、长休息、统计、小部件等）见 [`../../doc/🟠-decision/16-后续版本功能路线-候选池.md`](../../doc/🟠-decision/16-后续版本功能路线-候选池.md)——是候选池，不是承诺。
