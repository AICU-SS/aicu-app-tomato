# 番茄灯 · Android 端原生悬浮灯（`html/android/tomato-light/`）

一盏**常驻最前**的专注灯。与 `html/pc/tomato-light-mvp/` 同级、同视觉语言、同状态机，
但不是把 PC 版塞进模拟器：形态换成了 Android 系统自带的悬浮窗层。

- 点一下灯 = 开始 25 分钟专注；点开始后**窗口里不再有任何控件**，只剩光晕与计时。
- 单指拖动；双指捏合缩放，或用**右下角抓手**单指缩放（缩到 110dp 以下自动变圆灯，下限 56dp；面板最大 360×480dp）。
- 右上角三枚角标：**静音 / 缩成圆灯 / 关闭本轮**（PC 版红黄绿角标的语义重映射），半径按面板宽度自适应，命中区外扩到约 38dp 以适应触摸屏。
- **贴边收灯条**：拖到屏幕左/右边缘收成竖条（46dp 宽），拖到上/下边缘收成横条；灯条保留玻璃底、状态色与呼吸光晕，点一下或长按即回面板，把它拖离贴着的那条边 30dp 以上也会自动还原面板。
- 不透明度 30%–100% 可调；四态（待机 / 专注 / 休息 / 完成）都是自绘磨砂玻璃。
- 熄屏停帧、计时不停；重新亮屏即恢复当前帧。

方案与边界判据（为什么是悬浮窗、为什么不贴状态栏、为什么不采屏）见
[`../../doc/🟠-decision/13-安卓端原生悬浮灯-方案边界.md`](../../doc/🟠-decision/13-安卓端原生悬浮灯-方案边界.md)。

## 构建

工具链已装在 `C:\Users\load\Android\`（JDK 17 / commandline-tools 13114758 / platform-35 / build-tools 35.0.0 / Gradle 8.9）。

```
cd html\android\tomato-light
build.cmd
```

输出：`app\build\outputs\apk\release\app-release.apk`（**59.2 KB / 60,613 字节**，R8 + shrinkResources，用 debug 密钥签名，仅供自装）。
增量构建约 27 秒，首次需拉依赖约 1.5 分钟。仓库 `.gitignore` 不跟踪 `app/build/`、`*.apk`。

不想用 `build.cmd` 时手动等价：

```
set JAVA_HOME=C:\Users\load\Android\jdk
set ANDROID_HOME=C:\Users\load\Android\sdk
C:\Users\load\Android\gradle\gradle-8.9\bin\gradle.bat --no-daemon assembleRelease
```

## 装到手机

```
C:\Users\load\Android\sdk\platform-tools\adb.exe install -r app\build\outputs\apk\release\app-release.apk
```

首次打开是**授权引导页**，三项必须逐项点亮（黄色✕ → 绿色✓）：

| 项 | 为什么必须要 | 页面上给的入口 |
|---|---|---|
| 悬浮窗权限 | 不给就根本画不出灯，`Settings.canDrawOverlays()` 为假 | `ACTION_MANAGE_OVERLAY_PERMISSION` |
| 通知权限（13+） | 前台服务必须挂常驻通知，否则系统直接杀 | 运行时申请 + 通知设置页 |
| 电池不优化 | 国产 ROM 会在锁屏几分钟后清掉后台 | `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` |

国产 ROM 还要再手动开两处，**App 侧无法绕过**：小米/红米「后台弹出界面」；华为/荣耀「应用启动管理 → 手动管理」。

## 代码结构（9 个文件，零第三方依赖，不引 Compose）

| 文件 | 职责 |
|---|---|
| `TomatoLight.kt` | 纯状态机与时间模型：`IDLE/FOCUS/BREAK/COMPLETED` + `spent/runStart`，暂停折进 `spent`；`elapsedRealtime()` 驱动，`Snapshot` 可存可恢复（重启判定 `now < runStart`） |
| `Prefs.kt` | `SharedPreferences`：位置、尺寸、不透明度、形态（`form`：面板/圆灯/竖条/横条）、灯条长度、上列 Snapshot 字段 |
| `GlassPainter.kt` | 磨砂玻璃绘制：竖向渐变 `#1E2129→#0C0D10` + 64×64 噪点 tile + 1dp 白边 + 顶部内高光；`stageAccent` 四态强调色；`breath()` 0.3Hz（待机 0.12Hz） |
| `LightView.kt` | 自绘视图：`Form{PANEL,ROUND,BAR_V,BAR_H}` 四形态、角标（半径随面板宽自适应 + 5dp 命中外扩）、右下抓手、灯条绘制（横条 / 旋转 90° 的竖条）、触摸分发（拖动 / 抓手缩放 / 捏合 / 点按优先命中角标） |
| `Synth.kt` | 运行时合成音效（`AudioTrack` PCM，不落音频文件）：投币音 800→1000Hz，完成音 21 音上行琶音 |
| `OverlayService.kt` | 前台服务 + `TYPE_APPLICATION_OVERLAY` 窗口 + 100ms 驱动循环 + 常驻通知 + 熄屏停帧 + 位置尺寸落盘 + 边界夹取 + `snapOrRelease()`（面板↔竖条/横条互转，含角落手势方向判定与 `barEdge` 记录） |
| `SetupActivity.kt` | 授权引导页（纯代码 UI，无 XML 布局）：三项检查、不透明度 SeekBar、显示/收起、ROM 提示 |
| `AndroidManifest.xml` | `specialUse` 前台服务类型 + `PROPERTY_SPECIAL_USE_FGS_SUBTYPE=pomodoro_timer_overlay` |
| `res/drawable/ic_tomato.xml` | 应用图标与通知小图标（矢量，随 R8 后仍很小） |

版本：`com.aicu.tomato.light` / versionName 0.1.2 / versionCode 2 / minSdk 31 / targetSdk 35。

## 已知限制（预期行为，不是 bug）

1. **系统真模糊没有**：Android 不允许第三方 App 给自己的悬浮窗贴系统 blur，采屏（MediaProjection）也被排除。所以玻璃是 L1 伪磨砂 + L2 纯半透明两级降级——观感接近 PC 版，但严格说不是系统级背景虚化。
2. **别的 App 可以把灯藏掉**：银行/支付类 App 会设 `HIDE_OVERLAY_WINDOWS`，进入这类页面临时看不到灯属正常。
3. **锁屏与权限弹窗不显示**：系统层级高于悬浮窗，同样不做对抗。
4. **常驻通知去不掉**：Android 不允许"长期后台计时却不显示通知"。要彻底退出请点通知里的「收灯」。
5. **贴边收灯条只做"贴边"，不做"自动隐藏"**：手指从屏幕边缘向里划仍会触发系统返回手势，所以灯条贴在左右边缘时会吃掉一部分手势区，长度上限压到 280dp，且可拖离边缘 30dp 以上还原面板。
6. **圆灯形态没有角标**：缩成圆灯后三枚角标不画（会挤成一团），改用**长按 600ms 回面板**，短按仍是"点一下"语义。
7. **灯条形态没有角标**：46dp 宽的条塞不下三枚角标，点一下（或长按）就回面板，静音/关闭在面板里点。
8. **模拟器不等于真机**：已在 Android 12（API 31、x86_64、1080×2340）模拟器跑通主流程，见下节；国产 ROM 的后台策略仍需真机复核。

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
| 14 | 触摸屏点三枚角标 | 角标随面板变大（上限半径 14dp），指腹能一次点中 | ✅（550×715 与 454×619 两种面板） |
| 15 | 拖右下角抓手 | 单指连续改窗口宽高，最小 96dp 以下抓手失效 | ✅（550×715 → 454×619） |
| 16 | 拖到屏幕上/下/左/右边缘 | 收成对应方向的灯条（46dp 厚、长度 150–280dp），保留状态色与呼吸 | ✅（右 127×715、左 127×619、下 550×127、上 454×127） |
| 17 | 点一下灯条 | 回面板，尺寸取上次面板尺寸，位置围绕原灯条居中 | ✅ |
| 18 | 把灯条拖离贴着的边 30dp 以上 | 自动还原成面板（角落贴双边时只看贴着的那条边） | ✅ |

模拟器复现技巧（调试用）：`adb root` 后直接改 `/data/data/com.aicu.tomato.light/shared_prefs/tomato_light.xml` 的 `stage/spent/runStart` 再造临期快照，能免等 25 分钟验证状态迁移；`dumpsys notification --noredact` 抓通知文案；`dumpsys window windows` 看 `mAttrs` 与 `mFrame` 核对窗口实际位置（**`lp.y` 相对 app bounds，本机 `mAppBounds.top=136`，实际屏幕 y = lp.y + 136**）。

第二轮实测（角标 / 抓手 / 贴边灯条）又抓到 1 个逻辑缺陷：

| 现象 | 根因 | 修法 |
|---|---|---|
| 贴在上边缘的横条拖到屏幕中间也不还原面板 | 判"离边缘多远"取四条边的最小值，而贴角的灯条同时贴着两条边（左边 0），另一条边把还原拦住了 | 记 `barEdge`（0 左 / 1 右 / 2 上 / 3 下），只按"贴着的那条边"判断；重启后按落点离哪条边更近反推 |


## 未做（二期）

- 接母体 `LightPort` / 状态上报（当前完全离线自持）。
- 开机自恢复（本轮移除了 `RECEIVE_BOOT_COMPLETED`，不留空权限）。
- 长休、每 4 个番茄的长休节拍、专注力档位（P9 那套在 `core/`，不在本期）。
- 系统真模糊（若未来 Android 开放跨窗口 blur 给三方悬浮窗，再评估）。
