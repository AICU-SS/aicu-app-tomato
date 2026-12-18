package com.aicu.tomato.light

import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import kotlin.math.cos
import kotlin.random.Random

/**
 * 伪磨砂玻璃（L1）与纯半透明（L2）两级。
 * L1 的做法照搬 PC 版 draw_glass()：竖向渐变底 + 抖动噪点 + 贴近边缘的白色高光。
 * 与 PC 版的差别只有一处——这里是 canvas 抗锯齿绘制，不再手工算覆盖度。
 */
class GlassPainter(private val density: Float) {

    // 顺序要紧：noiseShader 依赖 noiseTile；把 setLocalMatrix 放进 apply，
    // 避免在 buildNoiseTile() 里引用尚未初始化完的字段（那会在真机上抛 NPE）
    private val noiseTile: Bitmap = buildNoiseTile()
    private val noiseShader = BitmapShader(noiseTile, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT).apply {
        setLocalMatrix(Matrix().apply { setScale(1.6f, 1.6f) })
    }

    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val noisePaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val edgePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val solidPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG)

    private fun buildNoiseTile(): Bitmap {
        val n = 64
        val bmp = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888)
        val rnd = Random(20261218)
        val px = IntArray(n * n)
        for (i in px.indices) {
            val r = rnd.nextInt(100)
            px[i] = if (r < 18) {
                Color.argb(rnd.nextInt(10, 26), 0, 0, 0)       // 暗点
            } else {
                Color.argb(rnd.nextInt(8, 30), 255, 255, 255)  // 亮点
            }
        }
        bmp.setPixels(px, 0, n, 0, 0, n, n)
        return bmp
    }

    /** 底座竖向渐变：顶部 30,33,41 → 底部 12,13,16（与 PC 版同源） */
    private fun basePaint(top: Float, bottom: Float, alpha: Float): Paint {
        val a = (255 * alpha.coerceIn(0f, 1f)).toInt().coerceIn(0, 255)
        fillPaint.shader = LinearGradient(
            0f, top, 0f, bottom,
            Color.argb(a, 30, 33, 41),
            Color.argb(a, 12, 13, 16),
            Shader.TileMode.CLAMP
        )
        fillPaint.alpha = 255
        return fillPaint
    }

    /** 矩形面板的玻璃底 */
    fun drawPanel(canvas: Canvas, rect: RectF, radius: Float, alpha: Float) {
        val a = alpha.coerceIn(0f, 1f)
        canvas.drawRoundRect(rect, radius, radius, basePaint(rect.top, rect.bottom, a))

        // 噪点：只叠很薄一层，靠 TileMode 平铺，开销固定
        noisePaint.shader = noiseShader
        noisePaint.alpha = (255 * a * 0.55f).toInt().coerceIn(0, 255)
        canvas.drawRoundRect(rect, radius, radius, noisePaint)

        // 边缘白高光（PC 版是 edge<1.1px 的白线，这里给 1dp 描边 + 顶部更亮的内高光）
        edgePaint.strokeWidth = 1f * density
        edgePaint.color = Color.argb((255 * 0.13f * a).toInt(), 255, 255, 255)
        canvas.drawRoundRect(
            RectF(rect.left + 0.5f, rect.top + 0.5f, rect.right - 0.5f, rect.bottom - 0.5f),
            radius, radius, edgePaint
        )
        val hi = RectF(
            rect.left + radius * 0.35f,
            rect.top + 1f,
            rect.right - radius * 0.35f,
            rect.top + 3f * density
        )
        fillPaint.shader = LinearGradient(
            0f, hi.top, 0f, hi.bottom,
            Color.argb((255 * 0.20f * a).toInt().coerceIn(0, 255), 255, 255, 255),
            Color.argb(0, 255, 255, 255),
            Shader.TileMode.CLAMP
        )
        canvas.drawRect(hi, fillPaint)
    }

    /** 圆形（圆灯形态）的玻璃底 */
    fun drawCircleGlass(canvas: Canvas, cx: Float, cy: Float, r: Float, alpha: Float) {
        val a = alpha.coerceIn(0f, 1f)
        canvas.drawCircle(cx, cy, r, basePaint(cy - r, cy + r, a))
        noisePaint.shader = noiseShader
        noisePaint.alpha = (255 * a * 0.55f).toInt().coerceIn(0, 255)
        canvas.drawCircle(cx, cy, r, noisePaint)
        edgePaint.strokeWidth = 1f * density
        edgePaint.color = Color.argb((255 * 0.14f * a).toInt(), 255, 255, 255)
        canvas.drawCircle(cx, cy, r - 0.5f * density, edgePaint)
    }

    /** 呼吸光晕：亮度跟着 0.3Hz 呼吸走，谷底几乎看不见 */
    fun drawGlow(canvas: Canvas, cx: Float, cy: Float, radius: Float, color: Int, pulse: Float) {
        if (radius <= 0f) return
        val r = color shr 16 and 0xFF
        val g = color shr 8 and 0xFF
        val b = color and 0xFF
        val p = pulse.coerceIn(0f, 1f)
        glowPaint.shader = RadialGradient(
            cx, cy, radius,
            intArrayOf(
                Color.argb((255 * 0.55f * p).toInt().coerceIn(0, 255), r, g, b),
                Color.argb((255 * 0.22f * p).toInt().coerceIn(0, 255), r, g, b),
                Color.argb(0, r, g, b)
            ),
            floatArrayOf(0f, 0.55f, 1f),
            Shader.TileMode.CLAMP
        )
        glowPaint.alpha = 255
        canvas.drawCircle(cx, cy, radius, glowPaint)
    }

    /** 暗角：保证中央数字在任何底色上都看得清 */
    fun drawVignette(canvas: Canvas, cx: Float, cy: Float, radius: Float, strength: Float) {
        val s = (255 * strength.coerceIn(0f, 1f)).toInt().coerceIn(0, 255)
        glowPaint.shader = RadialGradient(
            cx, cy, radius.coerceAtLeast(1f),
            intArrayOf(Color.argb(0, 6, 9, 13), Color.argb(s, 6, 9, 13)),
            floatArrayOf(0.35f, 1f),
            Shader.TileMode.CLAMP
        )
        glowPaint.alpha = 255
        canvas.drawCircle(cx, cy, radius, glowPaint)
    }

    /** L2：纯半透明，只保留底色与圆角 */
    fun drawFlat(canvas: Canvas, path: Path, color: Int, alpha: Float) {
        solidPaint.color = color
        solidPaint.alpha = (255 * alpha.coerceIn(0f, 1f)).toInt()
        canvas.drawPath(path, solidPaint)
    }

    companion object {
        /** 呼吸曲线：brightness = (1 + cos(2πft)) / 2，f=0.3Hz（与固件 / PC 版一致） */
        fun breath(tMs: Long, hz: Double = 0.3): Float {
            val s = tMs / 1000.0
            return ((1.0 + cos(2.0 * Math.PI * hz * s)) / 2.0).toFloat().coerceIn(0f, 1f)
        }

        fun stageAccent(stage: Stage): Int = when (stage) {
            Stage.FOCUS -> Color.rgb(0, 208, 154)
            Stage.BREAK -> Color.rgb(253, 203, 110)
            Stage.COMPLETED -> Color.rgb(232, 120, 88)
            Stage.IDLE -> Color.rgb(0, 190, 148)
        }
    }
}
