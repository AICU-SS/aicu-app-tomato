# 番茄灯 · Android 端原生悬浮灯（`html/android/tomato-light/`）

一盏**常驻最前**的专注灯。与 `html/pc/tomato-light-mvp/` 同级、同视觉语言、同状态机，
但不是把 PC 版塞进模拟器：形态换成了 Android 系统自带的悬浮窗层。

- 点一下灯 = 开始 25 分钟专注；点开始后**窗口里不再有任何控件**，只剩光晕与计时。
- 单指拖动、双指捏合缩放（缩到 110dp 以下自动变圆灯，下限 56dp）。
- 右上角三枚角标：**静音 / 缩成圆灯 / 关闭本轮**（PC 版红黄绿角标的语义重映射）。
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

输出：`app\build\outputs\apk\release\app-release.apk`（**58.4 KB**，R8 + shrinkResources，用 debug 密钥签名，仅供自装）。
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
| `Prefs.kt` | `SharedPreferences`：位置、尺寸、不透明度、圆灯态、上列 Snapshot 字段 |
| `GlassPainter.kt` | 磨砂玻璃绘制：竖向渐变 `#1E2129→#0C0D10` + 64×64 噪点 tile + 1dp 白边 + 顶部内高光；`stageAccent` 四态强调色；`breath()` 0.3Hz（待机 0.12Hz） |
| `LightView.kt` | 自绘视图：面板四态、圆灯态、角标、触摸分发（拖动 / 捏合 / 点按优先命中角标） |
| `Synth.kt` | 运行时合成音效（`AudioTrack` PCM，不落音频文件）：投币音 800→1000Hz，完成音 21 音上行琶音 |
| `OverlayService.kt` | 前台服务 + `TYPE_APPLICATION_OVERLAY` 窗口 + 100ms 驱动循环 + 常驻通知 + 熄屏停帧 + 位置尺寸落盘 + 边界夹取 |
| `SetupActivity.kt` | 授权引导页（纯代码 UI，无 XML 布局）：三项检查、不透明度 SeekBar、显示/收起、ROM 提示 |
| `AndroidManifest.xml` | `specialUse` 前台服务类型 + `PROPERTY_SPECIAL_USE_FGS_SUBTYPE=pomodoro_timer_overlay` |
| `res/drawable/ic_tomato.xml` | 应用图标与通知小图标（矢量，随 R8 后仍很小） |

版本：`com.aicu.tomato.light` / versionName 0.1.1 / versionCode 1 / minSdk 31 / targetSdk 35。

## 已知限制（预期行为，不是 bug）

1. **系统真模糊没有**：Android 不允许第三方 App 给自己的悬浮窗贴系统 blur，采屏（MediaProjection）也被排除。所以玻璃是 L1 伪磨砂 + L2 纯半透明两级降级——观感接近 PC 版，但严格说不是系统级背景虚化。
2. **别的 App 可以把灯藏掉**：银行/支付类 App 会设 `HIDE_OVERLAY_WINDOWS`，进入这类页面临时看不到灯属正常。
3. **锁屏与权限弹窗不显示**：系统层级高于悬浮窗，同样不做对抗。
4. **常驻通知去不掉**：Android 不允许"长期后台计时却不显示通知"。要彻底退出请点通知里的「收灯」。
5. **贴边收灯条不做**：手机上贴边会和系统返回手势打架，改用捏合缩圆灯。
6. **未上机实测**：当前只做到「本机编译通过 + release APK 58.4 KB + aapt2 校验清单正确」。运行时（尤其各 ROM 的悬浮窗与电池策略）需要装机后逐条走下面的验收。

## 验收清单（装机后逐条走）

| # | 动作 | 期望 |
|---|---|---|
| 1 | 装 APK → 打开 | 引导页三项状态正确反映真实权限 |
| 2 | 不授悬浮窗直接点「显示悬浮灯」 | 提示"先授予悬浮窗权限"并跳设置，不崩 |
| 3 | 授全三项 → 显示 | 灯出现在上次位置；看不清就调不透明度 |
| 4 | 拖动 | 跟手，松手不出屏，重启 App 位置还在 |
| 5 | 双指放大/缩小 | 连续缩放；缩到 110dp 以下变圆灯；最小 56dp |
| 6 | 点灯 | 投币音 + 进入专注；此后界面无控件，只有光晕与倒计时 |
| 7 | 专注中点一下 | 暂停（计时冻结）；再点继续 |
| 8 | 等 25 分钟 | 切休息（暖黄）+ 完成音（若未静音）|
| 9 | 点静音角标 | 之后不再出声；状态落盘 |
| 10 | 熄屏 5 分钟再亮屏 | 计时正确推进（不错停），画面立即恢复 |
| 11 | 下拉通知 | 文案随剩余时间变化，「收灯」能停服务并移除窗口 |
| 12 | 关闭本轮角标 | 回待机（灯还在），不是杀掉服务 |

## 未做（二期）

- 接母体 `LightPort` / 状态上报（当前完全离线自持）。
- 开机自恢复（本轮移除了 `RECEIVE_BOOT_COMPLETED`，不留空权限）。
- 长休、每 4 个番茄的长休节拍、专注力档位（P9 那套在 `core/`，不在本期）。
- 系统真模糊（若未来 Android 开放跨窗口 blur 给三方悬浮窗，再评估）。
