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
    }

    enum class Badge { MUTE, SHRINK, CLOSE }

    var light: TomatoLight? = null
    var host: Host? = null

    /** 用户的"透明度"设定，乘到所有绘制透明度上 */
    var dim: Float = 1f

    /** 圆灯形态 */
    var round: Boolean = false
        set(v) {
            field = v
            invalidate()
        }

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

    init {
        isClickable = true
        isFocusable = false
    }

    override fun onDraw(canvas: Canvas) {
        val lg = light ?: return
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 1f || h <= 1f) return
        val now = SystemClock.elapsedRealtime()
        if (round) drawRoundLight(canvas, lg, w, h, now) else drawPanelLight(canvas, lg, w, h, now)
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

    // ---------------- 角标 ----------------

    private fun layoutBadges(w: Float) {
        val r = dp(9f)
        val gap = dp(6f)
        var x = w - dp(11f) - r
        val y = dp(11f) + r
        for (i in 0 until 3) {
            badgeRects[i].set(x - r, y - r, x + r, y + r)
            x -= (2 * r + gap)
        }
    }

    private fun badgeAt(x: Float, y: Float): Badge? {
        for (i in 0 until 3) {
            if (badgeRects[i].contains(x, y)) {
                return when (i) {
                    0 -> Badge.MUTE
                    1 -> Badge.SHRINK
                    else -> Badge.CLOSE
                }
            }
        }
        return null
    }

    private fun drawBadge(canvas: Canvas, index: Int, active: Boolean, alpha: Float) {
        val box = badgeRects[index]
        val cx = box.centerX()
        val cy = box.centerY()
        val rr = box.width() / 2f

        badgeBg.color = Color.argb((255 * 0.10f * alpha).toInt().coerceIn(0, 255), 255, 255, 255)
        canvas.drawCircle(cx, cy, rr, badgeBg)

        glyphPaint.style = Paint.Style.STROKE
        glyphPaint.strokeWidth = dp(1.6f)
        glyphPaint.color = if (active) Color.rgb(0, 208, 154) else Color.WHITE
        glyphPaint.alpha = (255 * (if (active) 0.95f else 0.78f) * alpha).toInt().coerceIn(0, 255)

        val g = dp(3.6f)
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
                mode = 0
            }
            MotionEvent.ACTION_POINTER_DOWN -> {
                if (e.pointerCount >= 2) {
                    mode = 2
                    pinchStart = spacing(e)
                    pinchW = width.toFloat()
                    pinchH = height.toFloat()
                }
            }
            MotionEvent.ACTION_MOVE -> {
                if (mode == 2 && e.pointerCount >= 2) {
                    val s = spacing(e)
                    if (pinchStart > 1f && s > 1f) {
                        val k = (s / pinchStart).coerceIn(0.25f, 3.0f)
                        host?.onResize(pinchW / density * k, pinchH / density * k)
                    }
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
                if (!moved && !far && mode != 2) {
                    val held = SystemClock.elapsedRealtime() - downAt > 600L
                    if (round) {
                        // 圆灯没有角标：长按回面板，短按走 body 语义
                        if (held) host?.onBadge(Badge.SHRINK) else host?.onTapBody()
                    } else {
                        val badge = badgeAt(e.x, e.y)
                        if (badge != null) host?.onBadge(badge) else host?.onTapBody()
                    }
                }
                mode = 0
                moved = false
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
