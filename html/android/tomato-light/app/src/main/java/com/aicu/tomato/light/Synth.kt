package com.aicu.tomato.light

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * 运行时合成音效：不落任何音频文件，与 PC 版 PlaySound 合成同一路子。
 * 频率/节奏对着固件 v0.0.0-mvp 的投币音与过关音来；21 音是近似复刻，不是采样还原。
 */
object Synth {

    private const val RATE = 44100
    private val lock = Any()
    private var worker: Thread? = null

    /** 启动投币音：800Hz 100ms → 1000Hz 150ms */
    fun coin() = play(intArrayOf(800, 100, 1000, 150))

    /** 完成过关音：21 音上行琶音 */
    fun clear() = play(
        intArrayOf(
            1047, 110, 1319, 110, 1568, 110, 2093, 160,
            1760, 110, 2093, 110, 2637, 200,
            2093, 110, 2349, 110, 2637, 110, 3136, 240,
            2093, 110, 2637, 110, 3136, 110, 4186, 320,
            3136, 110, 3520, 110, 4186, 110, 4699, 360,
            4186, 140, 5274, 420
        )
    )

    private fun play(notes: IntArray) {
        synchronized(lock) {
            worker?.interrupt()
            worker = Thread({ render(notes) }, "tomato-synth").apply {
                isDaemon = true
                start()
            }
        }
    }

    private fun render(notes: IntArray) {
        var total = 0
        var i = 0
        while (i + 1 < notes.size) {
            total += notes[i + 1] * RATE / 1000
            i += 2
        }
        if (total <= 0) return
        val buf = ShortArray(total)
        var pos = 0
        i = 0
        while (i + 1 < notes.size) {
            val freq = notes[i]
            val ms = notes[i + 1]
            val n = ms * RATE / 1000
            val attack = min(n, RATE / 200)   // 5ms 起音，避免爆音
            val release = min(n, RATE / 60)   // 16ms 收尾
            for (k in 0 until n) {
                var env = 0.40f
                if (k < attack) env *= k.toFloat() / attack
                if (k > n - release) env *= (n - k).toFloat() / release
                val t = k.toDouble() / RATE
                val v = sin(2.0 * PI * freq * t) * env
                if (pos + k < buf.size) buf[pos + k] = (v * Short.MAX_VALUE * 0.85).toInt().toShort()
            }
            pos += n
            i += 2
        }

        val bytes = buf.size * 2
        val minBuf = AudioTrack.getMinBufferSize(
            RATE,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(4096)
        val track = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setSampleRate(RATE)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setTransferMode(AudioTrack.MODE_STREAM)
            // 流模式：缓冲区取音效长度与设备最小缓冲的较大值，避免静态模式对小缓冲的硬校验
            .setBufferSizeInBytes(maxOf(bytes, minBuf * 2))
            .build()
        try {
            track.play()
            var off = 0
            while (off < buf.size) {
                val n = track.write(buf, off, min(buf.size - off, minBuf))
                if (n <= 0) break
                off += n
            }
            Thread.sleep((buf.size.toLong() * 1000L / RATE) + 80L)
        } catch (_: InterruptedException) {
            // 立刻收到新音效：直接放弃这一条
        } catch (_: Exception) {
            // 音频不可用（被占用/无输出）时静默，不影响计时
        } finally {
            runCatching { track.stop() }
            runCatching { track.release() }
        }
    }
}
