package com.aicu.tomato.light

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.VibratorManager
import android.provider.Settings
import android.view.Gravity
import android.view.WindowInsets
import android.view.WindowManager
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * 悬浮灯本体：前台服务 + TYPE_APPLICATION_OVERLAY 窗口 + 100ms 驱动循环。
 * 计时只认 elapsedRealtime；熄屏停帧但不停计时（与 PC 版"收灯条计时继续"同一口径）。
 */
class OverlayService : Service(), LightView.Host {

    companion object {
        const val ACTION_SHOW = "com.aicu.tomato.light.SHOW"
        const val ACTION_HIDE = "com.aicu.tomato.light.HIDE"
        private const val CH_ID = "tomato_light"
        private const val NOTI_ID = 1001
        private const val MIN_DP = 56f
        private const val MAX_W_DP = 360f
        private const val MAX_H_DP = 480f
        private const val ROUND_DP = 72f
        private const val BREAKPOINT_ROUND_DP = 110f
        /** 灯条粗细 / 长度 / 贴边阈值 / 离开边缘还原阈值 */
        private const val BAR_DP = 46f
        private const val BAR_MIN_LEN_DP = 150f
        private const val BAR_MAX_LEN_DP = 280f
        private const val SNAP_DP = 16f
        private const val UNSNAP_DP = 30f

        fun show(ctx: Context) {
            val i = Intent(ctx, OverlayService::class.java).setAction(ACTION_SHOW)
            ctx.startForegroundService(i)
        }

        fun hide(ctx: Context) {
            val i = Intent(ctx, OverlayService::class.java).setAction(ACTION_HIDE)
            ctx.startService(i)
        }
    }

    private lateinit var wm: WindowManager
    private lateinit var prefs: Prefs
    private lateinit var lp: WindowManager.LayoutParams
    private lateinit var handler: Handler

    private var view: LightView? = null
    private var light: TomatoLight? = null
    private var form = LightView.Form.PANEL
    /** 灯条贴的是哪条边：0=左 1=右 2=上 3=下（判断要不要弹回面板时只看这条边） */
    private var barEdge = 0
    private var shown = false
    private var screenOn = true
    private var lastSecond = -1L
    private var lastSaveAt = 0L
    private var posDirty = false

    private val density by lazy { resources.displayMetrics.density }

    private fun dp(v: Float) = (v * density).roundToInt()

    private val screenOffReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
            when (intent.action) {
                Intent.ACTION_SCREEN_OFF -> screenOn = false
                Intent.ACTION_SCREEN_ON, Intent.ACTION_USER_PRESENT -> {
                    screenOn = true
                    view?.invalidate()
                }
            }
        }
    }

    private val loop = object : Runnable {
        override fun run() {
            tick()
            handler.postDelayed(this, 100L)
        }
    }

    override fun onCreate() {
        super.onCreate()
        wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        prefs = Prefs(this)
        handler = Handler(Looper.getMainLooper())
        val lg = TomatoLight()
        lg.restore(prefs.loadState())
        light = lg
        createChannel()
        registerReceiver(
            screenOffReceiver,
            IntentFilter().apply {
                addAction(Intent.ACTION_SCREEN_OFF)
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_USER_PRESENT)
            }
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_HIDE -> {
                stopEverything()
                return START_NOT_STICKY
            }
            else -> Unit
        }
        // 前台服务必须在 5 秒内 startForeground，先立起来再谈悬浮窗
        startForegroundCompat()
        if (!Settings.canDrawOverlays(this)) {
            stopEverything()
            return START_NOT_STICKY
        }
        if (!shown) showOverlay()
        handler.removeCallbacks(loop)
        handler.post(loop)
        return START_STICKY
    }

    // ---------------- 悬浮窗 ----------------

    private fun showOverlay() {
        val lg = light ?: return
        val form = runCatching { LightView.Form.valueOf(prefs.form) }
            .getOrDefault(LightView.Form.PANEL)
        val wPx = when (form) {
            LightView.Form.ROUND -> dp(ROUND_DP)
            LightView.Form.BAR_V -> dp(BAR_DP)
            LightView.Form.BAR_H -> dp(prefs.barLen.toFloat())
            LightView.Form.PANEL -> dp(prefs.wDp.toFloat())
        }
        val hPx = when (form) {
            LightView.Form.ROUND -> dp(ROUND_DP)
            LightView.Form.BAR_V -> dp(prefs.barLen.toFloat())
            LightView.Form.BAR_H -> dp(BAR_DP)
            LightView.Form.PANEL -> dp(prefs.hDp.toFloat())
        }

        lp = WindowManager.LayoutParams(
            wPx, hPx,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = prefs.x
            y = prefs.y
        }

        val v = LightView(this).apply {
            this.light = lg
            host = this@OverlayService
            dim = prefs.opacity / 100f
            this.form = form
        }
        this.form = form
        // 重启后按"离哪条边更近"反推灯条贴的是哪条边
        val area = availArea()
        barEdge = when (form) {
            LightView.Form.BAR_V ->
                if (lp.x <= area[0] - (lp.x + lp.width)) 0 else 1
            LightView.Form.BAR_H ->
                if (lp.y <= area[1] - (lp.y + lp.height)) 2 else 3
            else -> barEdge
        }
        view = v
        runCatching { wm.addView(v, lp) }
            .onFailure {
                // 权限被撤 / 窗口被拒：干净退出，不留半截服务
                shown = false
                stopEverything()
                return
            }
        // 先置 shown 再夹取：clampInto 里靠 shown 决定要不要 updateViewLayout，
        // 否则重启后落在屏幕外的坐标不会被纠回来
        shown = true
        clampInto()
    }

    private fun removeOverlay() {
        val v = view ?: return
        runCatching { wm.removeView(v) }
        view = null
        shown = false
    }

    private fun clampInto() {
        // 悬浮窗被系统按系统栏内缩摆放（fitTypes 含 STATUS_BARS / NAVIGATION_BARS），
        // 所以可用区域要减掉系统栏，否则右下会压到状态栏/导航栏底下去
        val metrics = wm.currentWindowMetrics
        val ins = metrics.windowInsets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars())
        val availW = metrics.bounds.width() - ins.left - ins.right
        val availH = metrics.bounds.height() - ins.top - ins.bottom
        lp.x = lp.x.coerceIn(0, max(0, availW - lp.width))
        lp.y = lp.y.coerceIn(0, max(0, availH - lp.height))
        if (shown) runCatching { wm.updateViewLayout(view, lp) }
    }

    /** 面板形态下的自由缩放（捏合 / 右下抓手）：缩到阈值以下自动变圆灯 */
    private fun applySize(wDp: Float, hDp: Float) {
        val w = dp(wDp.coerceIn(MIN_DP, MAX_W_DP))
        val h = dp(hDp.coerceIn(MIN_DP, MAX_H_DP))
        lp.width = w
        lp.height = h
        if (min(wDp, hDp) < BREAKPOINT_ROUND_DP) {
            setForm(LightView.Form.ROUND)
        } else {
            setForm(LightView.Form.PANEL)
            prefs.wDp = (w / density).roundToInt()
            prefs.hDp = (h / density).roundToInt()
        }
        clampInto()
    }

    private fun setForm(f: LightView.Form) {
        form = f
        view?.form = f
        prefs.form = f.name
    }

    /** 回到面板：尺寸取上次面板尺寸 */
    private fun backToPanel() {
        lp.width = dp(prefs.wDp.toFloat())
        lp.height = dp(prefs.hDp.toFloat())
        setForm(LightView.Form.PANEL)
        clampInto()
    }

    /** 可用区域（扣除系统栏）的宽高 */
    private fun availArea(): IntArray {
        val metrics = wm.currentWindowMetrics
        val ins = metrics.windowInsets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars())
        return intArrayOf(
            metrics.bounds.width() - ins.left - ins.right,
            metrics.bounds.height() - ins.top - ins.bottom
        )
    }

    /**
     * 贴边收成灯条：贴左右 → 竖条，贴上下 → 横条。
     * 反向也成立：把灯条拖离边缘超过 30dp 就还原成面板。
     */
    private fun snapOrRelease(dx: Float, dy: Float) {
        if (form == LightView.Form.ROUND) return

        val (availW, availH) = availArea().let { it[0] to it[1] }
        val dLeft = lp.x
        val dRight = availW - (lp.x + lp.width)
        val dTop = lp.y
        val dBottom = availH - (lp.y + lp.height)
        val snap = dp(if (form == LightView.Form.PANEL) SNAP_DP else UNSNAP_DP)
        val nearestH = min(dLeft, dRight)
        val nearestV = min(dTop, dBottom)
        val nearest = min(nearestH, nearestV)

        if (form != LightView.Form.PANEL) {
            // 已吸附：只有"贴着的那条边"离开超过阈值才弹回面板。
            // （灯条在角上时另一条边也贴着 0，但那条边不该拦住还原）
            val distToEdge = when (barEdge) {
                0 -> dLeft
                1 -> dRight
                2 -> dTop
                else -> dBottom
            }
            if (distToEdge <= snap) return
            val cx = lp.x + lp.width / 2
            val cy = lp.y + lp.height / 2
            lp.width = dp(prefs.wDp.toFloat())
            lp.height = dp(prefs.hDp.toFloat())
            lp.x = cx - lp.width / 2
            lp.y = cy - lp.height / 2
            setForm(LightView.Form.PANEL)
            clampInto()
            if (shown) runCatching { wm.updateViewLayout(view, lp) }
            savePos()
            view?.invalidate()
            return
        }

        // 面板：贴边就收成灯条
        if (nearest > snap) return
        // 两条边同时贴住时（角落）按手势的主方向定：横着拖→左右边缘竖条，竖着拖→上下横条
        val wantH = kotlin.math.abs(dx) >= kotlin.math.abs(dy)
        val useH = when {
            nearestH > snap -> false
            nearestV > snap -> true
            else -> wantH
        }
        val vertical = useH
        val spanDp = (if (vertical) lp.height else lp.width).toFloat() / density
        val len = dp(spanDp.coerceIn(BAR_MIN_LEN_DP, BAR_MAX_LEN_DP))
        prefs.barLen = (len / density).roundToInt()
        val thick = dp(BAR_DP)
        if (vertical) {
            val atStart = dLeft <= dRight
            val cy = lp.y + lp.height / 2
            lp.width = thick
            lp.height = len
            lp.x = if (atStart) 0 else max(0, availW - thick)
            lp.y = (cy - len / 2).coerceIn(0, max(0, availH - len))
            barEdge = if (atStart) 0 else 1
            setForm(LightView.Form.BAR_V)
        } else {
            val atTop = dTop <= dBottom
            val cx = lp.x + lp.width / 2
            lp.height = thick
            lp.width = len
            lp.y = if (atTop) 0 else max(0, availH - thick)
            lp.x = (cx - len / 2).coerceIn(0, max(0, availW - len))
            barEdge = if (atTop) 2 else 3
            setForm(LightView.Form.BAR_H)
        }
        light?.let { prefs.saveState(it) }
        clampInto()
        if (shown) runCatching { wm.updateViewLayout(view, lp) }
        savePos()
        view?.invalidate()
    }

    // ---------------- LightView.Host ----------------

    override fun moveBy(dx: Float, dy: Float) {
        lp.x += dx.roundToInt()
        lp.y += dy.roundToInt()
        clampInto()
        posDirty = true
    }

    override fun onResize(wDp: Float, hDp: Float) {
        applySize(wDp, hDp)
    }

    override fun onDragEnd(dx: Float, dy: Float) {
        snapOrRelease(dx, dy)
    }

    override fun onExpand() {
        if (form == LightView.Form.PANEL) return
        backToPanel()
        if (shown) runCatching { wm.updateViewLayout(view, lp) }
        savePos()
        view?.invalidate()
    }

    override fun onQuit() {
        // 长按「关闭本轮」= 彻底收灯。非静音时给一次短振动，让手指知道这一下不是只关本轮；
        // 静音态下用户明确表达了"别出声"，振动同理省掉（设置页的喇叭角标就是这条开关）
        if (light?.muted != true) runCatching {
            val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
            vm.defaultVibrator.vibrate(
                VibrationEffect.createOneShot(45L, VibrationEffect.DEFAULT_AMPLITUDE)
            )
        }
        stopEverything()
    }

    override fun onTapBody() {
        val lg = light ?: return
        when (lg.stage) {
            Stage.IDLE -> {
                lg.start()
                if (!lg.muted) Synth.coin()
            }
            Stage.FOCUS, Stage.BREAK -> lg.togglePause()
            Stage.COMPLETED -> lg.idle()
        }
        prefs.saveState(lg)
        updateNotification()
        view?.invalidate()
    }

    override fun onBadge(badge: LightView.Badge) {
        val lg = light ?: return
        when (badge) {
            LightView.Badge.MUTE -> {
                lg.muted = !lg.muted
                prefs.saveState(lg)
            }
            LightView.Badge.SHRINK -> {
                // 面板 ↔ 圆灯（灯条不在角标路径上，靠拖动和点按切换）
                if (form == LightView.Form.ROUND) {
                    backToPanel()
                } else {
                    lp.width = dp(ROUND_DP)
                    lp.height = dp(ROUND_DP)
                    setForm(LightView.Form.ROUND)
                    clampInto()
                }
                if (shown) runCatching { wm.updateViewLayout(view, lp) }
                savePos()
            }
            LightView.Badge.CLOSE -> {
                // 只关本轮，回待机；灯本身留着（要彻底收灯走通知「收灯」或引导页「收起悬浮灯」）
                lg.abort()
                prefs.saveState(lg)
                updateNotification()
            }
        }
        view?.invalidate()
    }

    // ---------------- 驱动循环 ----------------

    private fun tick() {
        val lg = light ?: return
        val now = SystemClock.elapsedRealtime()
        when (lg.tick(now)) {
            Transition.FOCUS_DONE -> {
                if (!lg.muted) Synth.coin()
                prefs.saveState(lg)
            }
            Transition.BREAK_DONE -> {
                if (!lg.muted) Synth.clear()
                prefs.saveState(lg)
            }
            Transition.NONE -> Unit
        }

        // 订阅者只在屏幕亮时重绘：熄屏不烧电，计时照样走
        if (screenOn) view?.invalidate()

        val sec = lg.remainingMs(now) / 1000L
        if (sec != lastSecond) {
            lastSecond = sec
            updateNotification()
        }
        if (now - lastSaveAt > 5000L) {
            lastSaveAt = now
            prefs.saveState(lg)
            savePos()
        }
    }

    private fun savePos() {
        if (!shown) return
        prefs.x = lp.x
        prefs.y = lp.y
        posDirty = false
    }

    // ---------------- 通知 ----------------

    private fun createChannel() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CH_ID) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CH_ID, "番茄灯计时", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "悬浮灯在后台计时时显示的常驻通知"
                    setShowBadge(false)
                    enableVibration(false)
                }
            )
        }
    }

    private fun buildNotification(): Notification {
        val lg = light
        val text = when (lg?.stage) {
            Stage.FOCUS -> if (lg.isPaused()) "专注已暂停 · ${mmss(lg.remainingMs())}" else "专注中 · ${mmss(lg.remainingMs())}"
            Stage.BREAK -> if (lg.isPaused()) "休息已暂停 · ${mmss(lg.remainingMs())}" else "休息中 · ${mmss(lg.remainingMs())}"
            Stage.COMPLETED -> "完成一个番茄 · 已完成 ${lg.completed} 个"
            else -> "待机 · 点悬浮灯开始 25 分钟专注"
        }
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, SetupActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stop = PendingIntent.getService(
            this, 1, Intent(this, OverlayService::class.java).setAction(ACTION_HIDE),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return Notification.Builder(this, CH_ID)
            .setSmallIcon(R.drawable.ic_tomato)
            .setContentTitle("番茄灯")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(open)
            .addAction(
                Notification.Action.Builder(
                    Icon.createWithResource(this, R.drawable.ic_tomato),
                    "收灯",
                    stop
                ).build()
            )
            .build()
    }

    private fun startForegroundCompat() {
        val n = buildNotification()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTI_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTI_ID, n)
        }
    }

    private fun updateNotification() {
        runCatching {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(NOTI_ID, buildNotification())
        }
    }

    private fun mmss(ms: Long): String {
        val t = (ms / 1000L).coerceAtLeast(0L)
        return String.format("%02d:%02d", t / 60L, t % 60L)
    }

    // ---------------- 收尾 ----------------

    private fun stopEverything() {
        light?.let { prefs.saveState(it) }
        savePos()
        handler.removeCallbacks(loop)
        removeOverlay()
        runCatching { unregisterReceiver(screenOffReceiver) }
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        handler.removeCallbacks(loop)
        light?.let { prefs.saveState(it) }
        runCatching { unregisterReceiver(screenOffReceiver) }
        removeOverlay()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
