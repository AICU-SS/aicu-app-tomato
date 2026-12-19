package com.aicu.tomato.light

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/**
 * 番茄灯的自绘层：玻璃底 + 光晕 + 计时 + 三枚角标，全部在这里画，不依赖任何 XML 布局。
 * 触摸：单指拖窗、双指缩放、点按走 body 语义、点角标走角标语义。
 */
class LightView(context: Context) : View(context) {

    interface Host {
        fun moveBy(dx: Float, dy: Float)
        fun onResize(wDp: Float, hDp: Float)
        fun onTapBody()
        fun onBadge(badge: Badge)
        /** 手指离开窗口：交给宿主判断要不要贴边收成灯条（带本次手势的总位移，用来判方向） */
        fun onDragEnd(dx: Float, dy: Float)
        /** 点/长按灯条，要求回到面板 */
        fun onExpand()
        /** 长按「关闭本轮」角标：彻底收灯（停服务、撤通知），不是只关本轮 */
        fun onQuit()
    }

    enum class Badge { MUTE, SHRINK, CLOSE }

    /** 四种形态：面板 / 圆灯 / 竖条 / 横条（后两者由贴边触发，与 PC 版灯条同语义） */
    enum class Form { PANEL, ROUND, BAR_V, BAR_H }

    var light: TomatoLight? = null
    var host: Host? = null

    /** 灯控链路状态（线 B 手机适配）：只画一个 3px 小点，不弹错、不打断计时 */
    var lampStatus: LampStatus = LampStatus()
        set(v) { field = v; invalidate() }

    /** 用户的"透明度"设定，乘到所有绘制透明度上 */
    var dim: Float = 1f

    var form: Form = Form.PANEL
        set(v) {
            field = v
            invalidate()
        }

    val round: Boolean get() = form == Form.ROUND
    private val bar: Boolean get() = form == Form.BAR_V || form == Form.BAR_H

    private val density = resources.displayMetrics.density
    private fun dp(v: Float) = v * density

    private val glass = GlassPainter(density)

    private val timerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.create("sans-serif-light", Typeface.NORMAL)
        textAlign = Paint.Align.CENTER
    }
    private val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.create("sans-serif", Typeface.NORMAL)
        textAlign = Paint.Align.CENTER
    }
    private val glyphPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val badgeBg = Paint(Paint.ANTI_ALIAS_FLAG)
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG)

    private val rect = RectF()
    private val badgeRects = Array(3) { RectF() }
    private val gripRect = RectF()

    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop.toFloat()
    private var mode = 0 // 0=空闲 1=拖动 2=缩放
    // 拖动必须用屏幕坐标：窗口会跟着手指移动，view 内坐标每帧都在变，
    // 用 e.x 做差会让位移被自己吃掉一半（真机实测只走 44%）
    private var lastRawX = 0f
    private var lastRawY = 0f
    private var downRawX = 0f
    private var downRawY = 0f
    private var downAt = 0L
    private var moved = false
    private var pinchStart = 0f
    private var pinchW = 0f
    private var pinchH = 0f
    private var resizeW0 = 0f
    private var resizeH0 = 0f

    /**
     * 渲染看门狗：连续 3 帧画挂就永久降级成"纯色块 + 剩余时间"。
     * 起因是真实发生过的一次 `Matrix.setScale` NPE —— 画挂的是 onDraw，服务还活着，
     * 结果每帧都崩在主线程上，灯变成一块死玻璃。降级要保证"最差情况下还能看时间"。
     */
    private var drawFails = 0
    private var degraded = false

    init {
        isClickable = true
        isFocusable = false
    }

    override fun onDraw(canvas: Canvas) {
        if (degraded) {
            drawDegraded(canvas)
            return
        }
        try {
            drawNormal(canvas)
            drawFails = 0
        } catch (t: Throwable) {
            drawFails++
            android.util.Log.e("LightView", "onDraw failed $drawFails/3", t)
            if (drawFails >= 3) {
                degraded = true
                context?.let { CrashLog.note(it, "渲染降级：" + (t.message ?: t.javaClass.simpleName)) }
                runCatching { drawDegraded(canvas) }
            }
        }
    }

    private fun drawNormal(canvas: Canvas) {
        val lg = light ?: return
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 1f || h <= 1f) return
        val now = SystemClock.elapsedRealtime()
        when (form) {
            Form.ROUND -> drawRoundLight(canvas, lg, w, h, now)
            Form.BAR_V, Form.BAR_H -> drawBarLight(canvas, lg, w, h, now)
            Form.PANEL -> drawPanelLight(canvas, lg, w, h, now)
        }
    }

    /** 保底形态：不碰 GlassPainter，只画底色 + 状态色描边 + 时间。 */
    private fun drawDegraded(canvas: Canvas) {
        val lg = light ?: return
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 1f || h <= 1f) return
        val r = min(w, h) * 0.11f
        rect.set(0f, 0f, w, h)

        fillPaint.color = Color.rgb(18, 21, 27)
        fillPaint.alpha = 245
        canvas.drawRoundRect(rect, r, r, fillPaint)

        glyphPaint.style = Paint.Style.STROKE
        glyphPaint.strokeWidth = dp(1.5f)
        glyphPaint.color = GlassPainter.stageAccent(lg.stage)
        glyphPaint.alpha = 200
        canvas.drawRoundRect(rect, r, r, glyphPaint)

        val now = SystemClock.elapsedRealtime()
        val text = when (lg.stage) {
            Stage.IDLE -> "25:00"
            Stage.COMPLETED -> "完成"
            else -> mmss(lg.remainingMs(now))
        }
        timerPaint.textSize = min(w, h) * (if (bar) 0.46f else 0.26f)
        timerPaint.color = Color.WHITE
        timerPaint.alpha = 235
        canvas.drawText(text, w / 2, h / 2 + timerPaint.textSize * 0.34f, timerPaint)

        if (!bar && !round) {
            labelPaint.textSize = min(w, h) * 0.06f
            labelPaint.color = Color.rgb(148, 163, 184)
            labelPaint.alpha = 200
            canvas.drawText("简化显示", w / 2, h * 0.72f, labelPaint)
        }
    }

    // ---------------- 面板形态 ----------------

    private fun drawPanelLight(canvas: Canvas, lg: TomatoLight, w: Float, h: Float, now: Long) {
        val r = min(w, h) * 0.11f
        rect.set(0f, 0f, w, h)
        val accent = GlassPainter.stageAccent(lg.stage)
        val b = GlassPainter.breath(now, if (lg.isActive()) 0.3 else 0.12)
        val op = dim.coerceIn(0.3f, 1f)

        // 底玻璃：四种状态都有，区别只在后面叠什么
        when (lg.stage) {
            Stage.FOCUS -> {
                glass.drawPanel(canvas, rect, r, 0.40f * op)
                glass.drawVignette(canvas, w / 2, h / 2, hypot(w, h) / 2f, 0.30f * op)
                val maxR = min(w, h) * 0.62f * (0.45f + 0.55f * b)
                glass.drawGlow(canvas, w / 2, h / 2, maxR, accent, (0.30f + 0.70f * b) * op)
            }
            Stage.BREAK -> {
                glass.drawPanel(canvas, rect, r, 0.36f * op)
                // 半透明暖黄：能透出后面的桌面
                fillPaint.color = Color.rgb(253, 203, 110)
                fillPaint.alpha = (255 * 0.62f * op).toInt()
                canvas.drawRoundRect(rect, r, r, fillPaint)
            }
            Stage.COMPLETED -> {
                glass.drawPanel(canvas, rect, r, 0.40f * op)
                fillPaint.color = Color.rgb(232, 120, 88)
                fillPaint.alpha = (255 * 0.55f * op).toInt()
                canvas.drawRoundRect(rect, r, r, fillPaint)
                val maxR = min(w, h) * 0.70f * (0.5f + 0.5f * b)
                glass.drawGlow(canvas, w / 2, h / 2, maxR, accent, 0.55f * op)
            }
            Stage.IDLE -> {
                glass.drawPanel(canvas, rect, r, 0.42f * op)
                glass.drawVignette(canvas, w / 2, h / 2, hypot(w, h) / 2f, 0.18f * op)
                glass.drawGlow(canvas, w / 2, h / 2, min(w, h) * 0.42f * (0.4f + 0.6f * b), accent, 0.35f * b * op)
            }
        }

        // 文字
        val timerSize = min(w, h) * 0.26f
        timerPaint.textSize = timerSize
        timerPaint.color = when (lg.stage) {
            Stage.BREAK -> Color.rgb(44, 32, 12)
            else -> Color.WHITE
        }
        timerPaint.alpha = (255 * 0.95f * op).toInt().coerceIn(0, 255)
        val cy = h * 0.5f + timerSize * 0.34f
        val text = when (lg.stage) {
            Stage.IDLE -> "25:00"
            Stage.COMPLETED -> "完成"
            else -> mmss(lg.remainingMs(now))
        }
        canvas.drawText(text, w / 2, cy, timerPaint)

        // 副标题
        labelPaint.textSize = min(w, h) * 0.075f
        labelPaint.alpha = (255 * 0.55f * op).toInt().coerceIn(0, 255)
        labelPaint.color = when (lg.stage) {
            Stage.BREAK -> Color.rgb(70, 52, 20)
            else -> Color.rgb(226, 232, 240)
        }
        val sub = when (lg.stage) {
            Stage.IDLE -> "点一下开始"
            Stage.FOCUS -> if (lg.isPaused()) "已暂停 · 点一下继续" else "专注中"
            Stage.BREAK -> if (lg.isPaused()) "已暂停 · 点一下继续" else "休息一下"
            Stage.COMPLETED -> "点一下，再来一个"
        }
        canvas.drawText(sub, w / 2, h * 0.72f, labelPaint)

        // 三枚角标：待机与专注/休息都可用；专注/休息时半隐
        val badgeAlpha = when (lg.stage) {
            Stage.FOCUS, Stage.BREAK -> 0.75f * op
            else -> 1.0f * op
        }
        layoutBadges(w)
        drawBadge(canvas, 0, lg.muted, badgeAlpha)
        drawBadge(canvas, 1, false, badgeAlpha)
        drawBadge(canvas, 2, false, badgeAlpha)

        // 右下角缩放抓手：单指拖它比双指捏合好找，也给鼠标/触控笔留了条路
        layoutGrip(w, h)
        if (!gripRect.isEmpty) drawGrip(canvas, if (lg.isActive()) 0.20f * op else 0.38f * op)

        drawLampDot(canvas, w, h, op)
    }

    /**
     * 灯控状态小点（线 B A6）：LINKED 绿 / OFFLINE 红 / LOCAL_ONLY 灰。
     * 贴左下角，离右上角三枚角标与右下抓手都远，互不干扰。
     * 面板太小就省略——不为一个小点挤掉正文。
     */
    private fun drawLampDot(canvas: Canvas, w: Float, h: Float, op: Float) {
        if (min(w, h) < dp(96f)) return
        val color = when (lampStatus.state) {
            LampState.LINKED -> Color.rgb(0, 208, 154)
            LampState.OFFLINE -> Color.rgb(232, 120, 88)
            LampState.LOCAL_ONLY -> Color.rgb(120, 130, 145)
        }
        fillPaint.color = color
        fillPaint.alpha = (255 * 0.75f * op).toInt().coerceIn(0, 255)
        val r = dp(3.5f)
        val x = dp(14f) + r
        val y = h - dp(14f) - r
        canvas.drawCircle(x, y, r, fillPaint)
    }

    private fun layoutGrip(w: Float, h: Float) {
        val s = dp(36f)
        // 太小的面板放抓手会挤掉正文，直接不给
        if (min(w, h) < dp(96f)) gripRect.setEmpty() else gripRect.set(w - s, h - s, w, h)
    }

    private fun drawGrip(canvas: Canvas, alpha: Float) {
        val a = (255 * alpha.coerceIn(0f, 1f)).toInt().coerceIn(0, 255)
        if (a <= 0) return
        glyphPaint.style = Paint.Style.STROKE
        glyphPaint.strokeWidth = dp(1.6f)
        glyphPaint.strokeCap = Paint.Cap.ROUND
        glyphPaint.color = Color.WHITE
        glyphPaint.alpha = a
        val x = gripRect.right - dp(7f)
        val y = gripRect.bottom - dp(7f)
        for (i in 0 until 3) {
            val o = dp(4f) * i
            canvas.drawLine(x - o, y, x, y - o, glyphPaint)
        }
    }

    // ---------------- 圆灯形态 ----------------

    private fun drawRoundLight(canvas: Canvas, lg: TomatoLight, w: Float, h: Float, now: Long) {
        val cx = w / 2
        val cy = h / 2
        val r = min(w, h) / 2f - dp(1f)
        val accent = GlassPainter.stageAccent(lg.stage)
        val b = GlassPainter.breath(now, if (lg.isActive()) 0.3 else 0.12)
        val op = dim.coerceIn(0.3f, 1f)

        if (lg.stage == Stage.BREAK) {
            glass.drawCircleGlass(canvas, cx, cy, r, 0.30f * op)
            fillPaint.color = Color.rgb(253, 203, 110)
            fillPaint.alpha = (255 * 0.80f * op).toInt()
            canvas.drawCircle(cx, cy, r, fillPaint)
        } else {
            glass.drawCircleGlass(canvas, cx, cy, r, 0.46f * op)
            glass.drawGlow(canvas, cx, cy, r * 1.25f, accent, (0.35f + 0.65f * b) * op)
        }

        // 环：颜色与呼吸都保留，圆灯一眼能看出状态
        glyphPaint.style = Paint.Style.STROKE
        glyphPaint.strokeWidth = dp(4f)
        glyphPaint.color = accent
        glyphPaint.alpha = (255 * (0.30f + 0.55f * b) * op).toInt().coerceIn(0, 255)
        canvas.drawCircle(cx, cy, r - dp(3f), glyphPaint)

        // 够大才显示分钟，更小只留光环
        if (min(w, h) >= dp(64f) && lg.stage != Stage.IDLE) {
            timerPaint.textSize = r * 0.78f
            timerPaint.color = if (lg.stage == Stage.BREAK) Color.rgb(58, 42, 16) else Color.WHITE
            timerPaint.alpha = (255 * 0.95f * op).toInt().coerceIn(0, 255)
            val mins = ((lg.remainingMs(now) + 59_999L) / 60_000L).toInt()
            canvas.drawText(mins.toString(), cx, cy + r * 0.28f, timerPaint)
        }
    }

    // ---------------- 灯条形态（贴边后） ----------------

    private fun drawBarLight(canvas: Canvas, lg: TomatoLight, w: Float, h: Float, now: Long) {
        val vertical = form == Form.BAR_V
        val accent = GlassPainter.stageAccent(lg.stage)
        val b = GlassPainter.breath(now, if (lg.isActive()) 0.3 else 0.12)
        val op = dim.coerceIn(0.3f, 1f)
        val thick = min(w, h)
        val r = thick / 2f
        rect.set(0f, 0f, w, h)

        glass.drawPanel(canvas, rect, r, 0.44f * op)
        // 状态色薄染：休息态暖黄要更实，其它态只染一层，避免盖住玻璃质感
        val warm = lg.stage == Stage.BREAK
        fillPaint.color = if (warm) Color.rgb(253, 203, 110) else accent
        fillPaint.alpha = (255 * (if (warm) 0.62f else 0.26f) * op).toInt().coerceIn(0, 255)
        canvas.drawRoundRect(rect, r, r, fillPaint)

        // 呼吸与颜色都留在灯条上：整条外面兜一层同色光晕
        glass.drawGlow(
            canvas, w / 2, h / 2, max(w, h) * (0.50f + 0.18f * b), accent,
            (0.16f + 0.34f * b) * op
        )

        val text = when (lg.stage) {
            Stage.IDLE -> "25:00"
            Stage.COMPLETED -> "完成"
            else -> mmss(lg.remainingMs(now))
        }
        timerPaint.color = if (warm) Color.rgb(44, 32, 12) else Color.WHITE
        timerPaint.alpha = (255 * 0.95f * op).toInt().coerceIn(0, 255)

        canvas.save()
        if (vertical) {
            // 竖条：文字转 90°，沿条身读；条太短就只留分钟
            canvas.rotate(-90f, w / 2, h / 2)
            val span = h
            val size = min(thick * 0.52f, span * 0.42f)
            timerPaint.textSize = size
            val t = if (span < dp(96f)) text.substringBefore(':') else text
            canvas.drawText(t, w / 2, h / 2 + size * 0.34f, timerPaint)
        } else {
            val size = min(thick * 0.50f, w * 0.30f)
            timerPaint.textSize = size
            canvas.drawText(text, w / 2, h / 2 + size * 0.34f, timerPaint)
        }
        canvas.restore()
    }

    // ---------------- 角标 ----------------

    // 角标按触摸屏来定尺寸：视觉直径 36dp，命中区再放大 6dp（直径 48dp = Material
    // 触摸目标下限）。窄面板按宽度等比收缩，最小 110dp 面板时三枚仍放得下。
    private fun layoutBadges(w: Float) {
        val r = badgeRadius(w)
        val gap = r * 0.55f
        val margin = r * 0.85f
        var x = w - margin - r
        val y = margin + r
        for (i in 0 until 3) {
            badgeRects[i].set(x - r, y - r, x + r, y + r)
            x -= (2 * r + gap)
        }
    }

    private fun badgeRadius(w: Float = width.toFloat()) = min(dp(18f), w * 0.095f)

    /**
     * 命中判定：每枚按"圆心 + 半径"的圆来算，取圆心最近的那枚。
     * 旧版用外扩矩形并按 0→1→2 顺序先命中先返回，圆直径放大后相邻命中圈会重叠，
     * 接缝处点右边那枚会误触发左边那枚。
     */
    private fun badgeAt(x: Float, y: Float): Badge? {
        val pad = min(dp(6f), badgeRadius() * 0.34f)
        var best = -1
        var bestD = Float.MAX_VALUE
        for (i in 0 until 3) {
            val box = badgeRects[i]
            val dx = x - box.centerX()
            val dy = y - box.centerY()
            val d = hypot(dx, dy)
            if (d <= box.width() / 2f + pad && d < bestD) {
                bestD = d
                best = i
            }
        }
        return when (best) {
            0 -> Badge.MUTE
            1 -> Badge.SHRINK
            2 -> Badge.CLOSE
            else -> null
        }
    }

    private fun drawBadge(canvas: Canvas, index: Int, active: Boolean, alpha: Float) {
        val box = badgeRects[index]
        val cx = box.centerX()
        val cy = box.centerY()
        val rr = box.width() / 2f

        badgeBg.color = Color.argb((255 * 0.18f * alpha).toInt().coerceIn(0, 255), 255, 255, 255)
        canvas.drawCircle(cx, cy, rr, badgeBg)

        glyphPaint.style = Paint.Style.STROKE
        glyphPaint.strokeWidth = min(dp(2.4f), rr * 0.135f)
        glyphPaint.color = if (active) Color.rgb(0, 208, 154) else Color.WHITE
        glyphPaint.alpha = (255 * (if (active) 0.95f else 0.80f) * alpha).toInt().coerceIn(0, 255)

        // 图形占圆直径的 0.55（旧版 0.40 显得圈大图小），窄面板时跟着半径一起缩
        val g = min(dp(8.5f), rr * 0.55f)
        when (index) {
            0 -> { // 喇叭：静音时加一道斜杠
                val p = Path()
                p.moveTo(cx - g, cy - g * 0.55f)
                p.lineTo(cx - g * 0.35f, cy - g * 0.55f)
                p.lineTo(cx + g * 0.1f, cy - g)
                p.lineTo(cx + g * 0.1f, cy + g)
                p.lineTo(cx - g * 0.35f, cy + g * 0.55f)
                p.lineTo(cx - g, cy + g * 0.55f)
                p.close()
                canvas.drawPath(p, glyphPaint)
                if (active) {
                    canvas.drawLine(cx - g, cy + g, cx + g, cy - g, glyphPaint)
                } else {
                    val arc = RectF(cx + g * 0.1f, cy - g * 0.8f, cx + g * 1.5f, cy + g * 0.8f)
                    canvas.drawArc(arc, -55f, 110f, false, glyphPaint)
                }
            }
            1 -> { // 缩成圆灯：向内收的双箭头
                canvas.drawLine(cx - g, cy - g, cx + g * 0.2f, cy + g * 0.2f, glyphPaint)
                canvas.drawLine(cx + g, cy + g, cx - g * 0.2f, cy - g * 0.2f, glyphPaint)
                canvas.drawLine(cx - g, cy - g, cx - g * 0.1f, cy - g, glyphPaint)
                canvas.drawLine(cx - g, cy - g, cx - g, cy - g * 0.1f, glyphPaint)
                canvas.drawLine(cx + g, cy + g, cx + g * 0.1f, cy + g, glyphPaint)
                canvas.drawLine(cx + g, cy + g, cx + g, cy + g * 0.1f, glyphPaint)
            }
            else -> { // 关闭本轮
                canvas.drawLine(cx - g, cy - g, cx + g, cy + g, glyphPaint)
                canvas.drawLine(cx + g, cy - g, cx - g, cy + g, glyphPaint)
            }
        }
    }

    // ---------------- 触摸 ----------------

    override fun onTouchEvent(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                lastRawX = e.rawX
                lastRawY = e.rawY
                downRawX = e.rawX
                downRawY = e.rawY
                downAt = SystemClock.elapsedRealtime()
                moved = false
                // 3 = 拖右下角抓手缩放（只有面板形态有抓手）
                mode = if (form == Form.PANEL && !gripRect.isEmpty && gripRect.contains(e.x, e.y)) 3 else 0
                resizeW0 = width.toFloat()
                resizeH0 = height.toFloat()
            }
            MotionEvent.ACTION_POINTER_DOWN -> {
                // 圆灯固定尺寸、灯条太窄，都不接受捏合缩放
                if (e.pointerCount >= 2 && form == Form.PANEL) {
                    mode = 2
                    pinchStart = spacing(e)
                    pinchW = width.toFloat()
                    pinchH = height.toFloat()
                }
            }
            MotionEvent.ACTION_POINTER_UP -> {
                // 抬起一根手指就退出缩放，否则剩下那根手指会变成"拖不动"
                if (e.pointerCount - 1 < 2) mode = 0
            }
            MotionEvent.ACTION_MOVE -> {
                if (mode == 2 && e.pointerCount >= 2) {
                    val s = spacing(e)
                    if (pinchStart > 1f && s > 1f) {
                        val k = (s / pinchStart).coerceIn(0.25f, 3.0f)
                        host?.onResize(pinchW / density * k, pinchH / density * k)
                    }
                } else if (mode == 3) {
                    host?.onResize(
                        (resizeW0 + e.rawX - downRawX) / density,
                        (resizeH0 + e.rawY - downRawY) / density
                    )
                    if (!moved && hypot(e.rawX - downRawX, e.rawY - downRawY) > touchSlop) moved = true
                } else if (mode != 2) {
                    val dx = e.rawX - lastRawX
                    val dy = e.rawY - lastRawY
                    if (!moved && hypot(e.rawX - downRawX, e.rawY - downRawY) > touchSlop) moved = true
                    if (moved) {
                        host?.moveBy(dx, dy)
                        lastRawX = e.rawX
                        lastRawY = e.rawY
                    }
                }
            }
            MotionEvent.ACTION_UP -> {
                val far = hypot(e.rawX - downRawX, e.rawY - downRawY) > touchSlop
                val wasDrag = moved || (far && mode == 0)
                if (!moved && !far && mode != 2 && mode != 3) {
                    val held = SystemClock.elapsedRealtime() - downAt > 600L
                    when {
                        // 圆灯/灯条没有角标：长按或点一下都回面板（短按圆灯仍走 body 语义）
                        bar -> host?.onExpand()
                        round -> if (held) host?.onExpand() else host?.onTapBody()
                        else -> {
                            val badge = badgeAt(e.x, e.y)
                            when {
                                // 长按「关闭本轮」= 彻底收灯（停服务 + 撤通知），短按仍只关本轮
                                badge == Badge.CLOSE && held -> host?.onQuit()
                                badge != null -> host?.onBadge(badge)
                                else -> host?.onTapBody()
                            }
                        }
                    }
                }
                mode = 0
                moved = false
                // 拖完把落点交给宿主：贴边就收成灯条，把灯条拖离边缘就还原成面板
                if (wasDrag) host?.onDragEnd(e.rawX - downRawX, e.rawY - downRawY)
            }
            MotionEvent.ACTION_CANCEL -> {
                mode = 0
                moved = false
            }
        }
        return true
    }

    private fun spacing(e: MotionEvent): Float {
        if (e.pointerCount < 2) return 0f
        val dx = e.getRawX(0) - e.getRawX(1)
        val dy = e.getRawY(0) - e.getRawY(1)
        return hypot(dx, dy)
    }

    private fun mmss(ms: Long): String {
        val total = (ms / 1000L).coerceAtLeast(0L)
        return String.format("%02d:%02d", total / 60L, total % 60L)
    }
}
