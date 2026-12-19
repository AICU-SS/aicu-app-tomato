package com.aicu.tomato.light

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast

/**
 * 授权引导 + 简单设置。悬浮窗权限无法运行时授予，只能把用户导到系统设置，
 * 所以这个页面存在的意义就是"把三件事一次说清、逐项给按钮"。
 */
class SetupActivity : Activity() {

    private val prefs by lazy { Prefs(this) }

    private lateinit var rowOverlay: TextView
    private lateinit var rowNoti: TextView
    private lateinit var rowBattery: TextView
    private lateinit var btnShow: Button
    private lateinit var btnDiag: Button
    private lateinit var opacityLabel: TextView
    private lateinit var lampStatusText: TextView

    /** 设置页用的临时端口：只做"测试连接"的地址协商，不参与悬浮灯计时。 */
    private var testPort: LightPort? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(Color.rgb(14, 17, 22))
        }

        root.addView(title(getString(R.string.app_label) + " · 安卓端"))
        root.addView(
            TextView(this).apply {
                text = "v" + BuildConfig.VERSION_NAME + "（" + BuildConfig.VERSION_CODE + "）· " + packageName
                textSize = 12f
                setTextColor(Color.rgb(0, 208, 154))
                setPadding(0, 0, 0, dp(10))
            }
        )
        root.addView(
            hint(
                "一盏常驻最前的专注灯：四态同 PC 版，点开始后不显示任何控件，只剩光晕与计时。" +
                    "下面是它必须拿到的三项授权——悬浮窗决定它能不能浮在别的 App 上面，" +
                    "常驻通知是系统对「长期在后台」的强制要求，电池白名单决定它会不会被 ROM 清掉。"
            )
        )

        rowOverlay = row(root, "悬浮窗权限", "未授予", "去开启") { openOverlaySettings() }
        rowNoti = row(root, "通知权限", "检查中", "去开启") { askNotifications() }
        rowBattery = row(root, "电池不优化", "检查中", "去设置") { askBattery() }

        // 灯地址（线 B 手机适配）：只收 IPv4 私网地址，公网在端口层被拒。
        // mvp flavor 的端口是 no-op，这段 UI 仍显示但填了也没用——见下方提示。
        root.addView(hint("灯地址（可选）：填局域网里番茄灯的地址，如 192.168.1.7。留空 = 只做本机计时；填错或灯不在线也不影响计时，界面只出一个小点。"))
        val ipBox = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(6), 0, dp(6))
        }
        val ipEdit = EditText(this).apply {
            hint = "192.168.1.7"
            textSize = 14f
            setTextColor(Color.rgb(226, 232, 240))
            setHintTextColor(Color.rgb(110, 120, 135))
            inputType = android.text.InputType.TYPE_TEXT_VARIATION_URI
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        lampStatusText = TextView(this).apply {
            textSize = 12f
            setTextColor(Color.rgb(148, 163, 184))
            setPadding(dp(8), 0, 0, 0)
        }
        val btnTest = Button(this).apply {
            text = "测试"
            textSize = 12f
            setOnClickListener { testLamp(ipEdit.text.toString().trim()) }
        }
        ipBox.addView(ipEdit)
        ipBox.addView(lampStatusText)
        ipBox.addView(btnTest)
        root.addView(ipBox)

        opacityLabel = TextView(this).apply {
            setTextColor(Color.rgb(226, 232, 240))
            textSize = 14f
            setPadding(0, dp(16), 0, dp(6))
        }
        root.addView(opacityLabel)
        root.addView(
            SeekBar(this).apply {
                max = 70 // 30..100
                progress = prefs.opacity - 30
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(sb: SeekBar?, p: Int, fromUser: Boolean) {
                        prefs.opacity = 30 + p
                        refreshOpacity()
                    }
                    override fun onStartTrackingTouch(sb: SeekBar?) = Unit
                    override fun onStopTrackingTouch(sb: SeekBar?) = Unit
                })
            }
        )

        btnShow = Button(this).apply {
            text = "显示悬浮灯"
            setOnClickListener {
                if (!Settings.canDrawOverlays(this@SetupActivity)) {
                    Toast.makeText(this@SetupActivity, "先授予悬浮窗权限", Toast.LENGTH_SHORT).show()
                    openOverlaySettings()
                    return@setOnClickListener
                }
                OverlayService.show(this@SetupActivity)
                Toast.makeText(this@SetupActivity, "灯已经在屏幕上了，可拖动 / 双指缩放", Toast.LENGTH_SHORT).show()
                moveTaskToBack(true)
            }
        }
        root.addView(btnShow, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)).apply { topMargin = dp(20) })

        root.addView(
            Button(this).apply {
                text = "收起悬浮灯"
                setOnClickListener {
                    OverlayService.hide(this@SetupActivity)
                    Toast.makeText(this@SetupActivity, "已收起", Toast.LENGTH_SHORT).show()
                }
            },
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)).apply { topMargin = dp(8) }
        )

        // 只在真有记录时出现：干净安装不摆一个空按钮
        btnDiag = Button(this).apply {
            text = "诊断日志"
            isAllCaps = false
            visibility = ViewGroup.GONE
            setOnClickListener { showDiagnostics() }
        }
        root.addView(
            btnDiag,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(44)).apply { topMargin = dp(8) }
        )

        // 控灯协议页只属于连硬件版本：mvp 演示包里既没有这份文档，也不给入口
        if (BuildConfig.FLAVOR == "hw") {
            root.addView(
                Button(this).apply {
                    text = "查看控灯协议 v1"
                    isAllCaps = false
                    setOnClickListener {
                        startActivity(Intent(this@SetupActivity, ProtocolActivity::class.java))
                    }
                },
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(44)).apply { topMargin = dp(8) }
            )
        }

        // 许可入口：两个 flavor 都必须有（Apache 2.0 第 4 条要求随分发附许可）
        root.addView(
            Button(this).apply {
                text = "许可（Apache 2.0）"
                isAllCaps = false
                setOnClickListener {
                    startActivity(
                        Intent(this@SetupActivity, ProtocolActivity::class.java)
                            .putExtra(ProtocolActivity.EXTRA_DOC, ProtocolActivity.DOC_LICENSE)
                    )
                }
            },
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(44)).apply { topMargin = dp(8) }
        )

        root.addView(hint("怎么用：点一下灯 = 开始 25 分钟专注；专注中点一下 = 暂停 / 继续；右上角三枚角标分别是 静音 / 缩成圆灯 / 关闭本轮。"))
        root.addView(hint("国产 ROM 提示：小米 / 红米往「设置 → 应用设置 → 番茄灯 → 权限 → 后台弹出界面」里再开一次；华为 / 荣耀在「应用启动管理」里关掉自动管理。不开这两处，锁屏几分钟后灯会被系统清掉——这是 ROM 的策略，App 侧无法绕过。"))
        root.addView(hint("常驻通知一直存在是正常的：Android 不允许「长期在后台计时」却不显示通知。想彻底退出请在通知里点「收灯」。"))

        val sv = ScrollView(this).apply { addView(root) }
        setContentView(sv)
        refreshOpacity()

        // 回填上次保存的灯地址 + 当前链路状态（临时端口只读不计时，用完即关）
        testPort = LightPortImpl(this)
        testPort?.setListener { lampStatusText.text = it.detail }
        ipEdit.setText(testPort?.getEndpoint().orEmpty())
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    override fun onDestroy() {
        testPort?.close()
        super.onDestroy()
    }

    /** 测试连接：把地址落盘、触发协商，并让正在跑的服务一起重配；结果由端口回调写进 lampStatusText。 */
    private fun testLamp(host: String) {
        val port = testPort ?: return
        if (host.isEmpty()) {
            lampStatusText.text = "未填 · 仅计时"
            port.setEndpoint("")
        } else {
            lampStatusText.text = "协商中…"
            port.setEndpoint(host)
        }
        // 通知运行中的悬浮灯服务用新地址重协商（服务没跑也没关系，广播无人收即丢弃）
        val i = android.content.Intent(OverlayService.ACTION_LAMP_RECONFIG)
            .putExtra(OverlayService.EXTRA_LAMP_HOST, host)
        sendBroadcast(i)
    }

    private fun refresh() {
        val overlay = Settings.canDrawOverlays(this)
        rowOverlay.text = "悬浮窗权限　" + if (overlay) "已授予 ✓" else "未授予 ✕"
        rowOverlay.setTextColor(if (overlay) Color.rgb(0, 208, 154) else Color.rgb(232, 120, 88))

        val noti = if (Build.VERSION.SDK_INT >= 33) {
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
        rowNoti.text = "通知权限　" + if (noti) "已授予 ✓" else "未授予 ✕"
        rowNoti.setTextColor(if (noti) Color.rgb(0, 208, 154) else Color.rgb(232, 120, 88))

        val pm = getSystemService(POWER_SERVICE) as PowerManager
        val ok = pm.isIgnoringBatteryOptimizations(packageName)
        rowBattery.text = "电池不优化　" + if (ok) "已加入 ✓" else "未加入 ✕"
        rowBattery.setTextColor(if (ok) Color.rgb(0, 208, 154) else Color.rgb(232, 120, 88))

        val crashes = CrashLog.count(this)
        btnDiag.visibility = if (CrashLog.hasRecord(this)) ViewGroup.VISIBLE else ViewGroup.GONE
        btnDiag.text = if (crashes > 0) "诊断日志（崩溃 $crashes 次）" else "诊断日志"
    }

    /** 崩溃 / 渲染降级之类"没崩但值得看"的记录，就地展示 + 一键复制，不依赖任何外部服务 */
    private fun showDiagnostics() {
        val text = CrashLog.dump(this)
        AlertDialog.Builder(this)
            .setTitle("诊断日志")
            .setMessage(text)
            .setPositiveButton("复制") { _, _ ->
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("番茄灯诊断日志", text))
                Toast.makeText(this, "已复制到剪贴板", Toast.LENGTH_SHORT).show()
            }
            .setNegativeButton("关闭", null)
            .show()
    }

    private fun refreshOpacity() {
        opacityLabel.text = "不透明度　${prefs.opacity}%（30% 以下会淡到看不清）"
    }

    private fun openOverlaySettings() {
        runCatching {
            startActivity(
                Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
                )
            )
        }.onFailure { Toast.makeText(this, "这台机器没有该设置页", Toast.LENGTH_SHORT).show() }
    }

    private fun askNotifications() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 11)
                return
            }
        }
        runCatching {
            startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
        }
    }

    private fun askBattery() {
        runCatching {
            startActivity(
                Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:$packageName")
                )
            )
        }.onFailure {
            runCatching { startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
        }
    }

    // ---------------- 极简 UI 构件 ----------------

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun title(t: String) = TextView(this).apply {
        text = t
        textSize = 24f
        setTextColor(Color.WHITE)
        typeface = Typeface.create("sans-serif-light", Typeface.NORMAL)
        setPadding(0, 0, 0, dp(12))
    }

    private fun hint(t: String) = TextView(this).apply {
        text = t
        textSize = 13f
        setTextColor(Color.rgb(148, 163, 184))
        setLineSpacing(dp(4).toFloat(), 1f)
        setPadding(0, dp(14), 0, 0)
    }

    private fun row(
        parent: LinearLayout,
        name: String,
        status: String,
        action: String,
        onAction: () -> Unit
    ): TextView {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(10), 0, dp(10))
        }
        val label = TextView(this).apply {
            text = "$name　$status"
            textSize = 14f
            setTextColor(Color.rgb(226, 232, 240))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val btn = Button(this).apply {
            text = action
            textSize = 12f
            setOnClickListener { onAction() }
        }
        box.addView(label)
        box.addView(btn)
        parent.addView(box)
        return label
    }
}
