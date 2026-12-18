package com.aicu.tomato.light

import android.Manifest
import android.app.Activity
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
    private lateinit var opacityLabel: TextView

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

        root.addView(hint("怎么用：点一下灯 = 开始 25 分钟专注；专注中点一下 = 暂停 / 继续；右上角三枚角标分别是 静音 / 缩成圆灯 / 关闭本轮。"))
        root.addView(hint("国产 ROM 提示：小米 / 红米往「设置 → 应用设置 → 番茄灯 → 权限 → 后台弹出界面」里再开一次；华为 / 荣耀在「应用启动管理」里关掉自动管理。不开这两处，锁屏几分钟后灯会被系统清掉——这是 ROM 的策略，App 侧无法绕过。"))
        root.addView(hint("常驻通知一直存在是正常的：Android 不允许「长期在后台计时」却不显示通知。想彻底退出请在通知里点「收灯」。"))

        val sv = ScrollView(this).apply { addView(root) }
        setContentView(sv)
        refreshOpacity()
    }

    override fun onResume() {
        super.onResume()
        refresh()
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
