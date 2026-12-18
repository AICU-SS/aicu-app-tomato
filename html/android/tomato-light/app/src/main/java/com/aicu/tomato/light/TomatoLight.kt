package com.aicu.tomato.light

import android.os.SystemClock

/** 四态，与 PC 版 / 固件 v0.0.0-mvp 完全一致 */
enum class Stage { IDLE, FOCUS, BREAK, COMPLETED }

/** 一次 tick 里发生的阶段迁移 */
enum class Transition { NONE, FOCUS_DONE, BREAK_DONE }

/**
 * 纯逻辑状态机：只认 elapsedRealtime，不认墙上时钟。
 * 时间模型用「已花费 + 当前段起点」表达，暂停 = 把当前段折进已花费，恢复 = 重设起点。
 */
class TomatoLight {

    companion object {
        const val FOCUS_MS = 25L * 60L * 1000L
        const val BREAK_MS = 5L * 60L * 1000L
    }

    var stage: Stage = Stage.IDLE
        private set

    var muted: Boolean = false
    var completed: Int = 0
        private set

    /** 已累计花费（不含当前运行段） */
    private var spent = 0L

    /** 当前运行段起点；0 表示没在跑 */
    private var runStart = 0L

    fun totalMs(): Long = if (stage == Stage.BREAK) BREAK_MS else FOCUS_MS

    fun isActive(): Boolean = stage == Stage.FOCUS || stage == Stage.BREAK
    fun isRunning(): Boolean = isActive() && runStart > 0L
    fun isPaused(): Boolean = isActive() && runStart == 0L

    fun elapsedMs(now: Long = SystemClock.elapsedRealtime()): Long {
        val run = if (runStart > 0L) (now - runStart).coerceAtLeast(0L) else 0L
        return (spent + run).coerceAtMost(totalMs())
    }

    fun remainingMs(now: Long = SystemClock.elapsedRealtime()): Long =
        (totalMs() - elapsedMs(now)).coerceAtLeast(0L)

    fun progress(now: Long = SystemClock.elapsedRealtime()): Double =
        (elapsedMs(now).toDouble() / totalMs().toDouble()).coerceIn(0.0, 1.0)

    /** 开始一轮专注 */
    fun start(now: Long = SystemClock.elapsedRealtime()) {
        stage = Stage.FOCUS
        spent = 0L
        runStart = now
    }

    /** 暂停 / 继续 */
    fun togglePause(now: Long = SystemClock.elapsedRealtime()) {
        if (!isActive()) return
        if (runStart > 0L) {
            spent = elapsedMs(now)
            runStart = 0L
        } else {
            runStart = now
        }
    }

    /** 跳过当前阶段：专注 → 休息；休息 → 完成 */
    fun skip(now: Long = SystemClock.elapsedRealtime()) {
        when (stage) {
            Stage.FOCUS -> {
                stage = Stage.BREAK
                spent = 0L
                runStart = now
            }
            Stage.BREAK -> {
                stage = Stage.COMPLETED
                spent = 0L
                runStart = 0L
            }
            else -> Unit
        }
    }

    /** 中止本轮（✕ 的语义：只关本轮，不关灯） */
    fun abort() {
        stage = Stage.IDLE
        spent = 0L
        runStart = 0L
    }

    /** 完成态点一下 → 回到待机 */
    fun idle() {
        stage = Stage.IDLE
        spent = 0L
        runStart = 0L
    }

    /** 宿主每 tick 调一次：到点就迁移，返回迁移类型供放音与刷新通知 */
    fun tick(now: Long = SystemClock.elapsedRealtime()): Transition {
        if (runStart <= 0L) return Transition.NONE
        if (stage == Stage.FOCUS && remainingMs(now) <= 0L) {
            completed += 1
            stage = Stage.BREAK
            spent = 0L
            runStart = now
            return Transition.FOCUS_DONE
        }
        if (stage == Stage.BREAK && remainingMs(now) <= 0L) {
            stage = Stage.COMPLETED
            spent = 0L
            runStart = 0L
            return Transition.BREAK_DONE
        }
        return Transition.NONE
    }

    /** 落盘快照（进程被杀 / 重启后据 elapsedRealtime 反算） */
    data class Snapshot(
        val stage: Stage,
        val spent: Long,
        val runStart: Long,
        val completed: Int,
        val muted: Boolean,
        val lastRemain: Long,
        val savedAt: Long
    )

    fun snapshot(now: Long = SystemClock.elapsedRealtime()): Snapshot =
        Snapshot(stage, spent, runStart, completed, muted, remainingMs(now), now)

    fun restore(s: Snapshot?, now: Long = SystemClock.elapsedRealtime()) {
        if (s == null) return
        stage = s.stage
        completed = s.completed
        muted = s.muted
        spent = 0L
        runStart = 0L
        if (stage != Stage.FOCUS && stage != Stage.BREAK) return

        // elapsedRealtime 跨睡眠单调递增，只有重启才会"倒退"
        val rebooted = s.runStart > 0L && now < s.runStart
        if (s.runStart > 0L && !rebooted) {
            spent = s.spent
            runStart = s.runStart
            // 已经超时的，交给第一帧 tick 去迁移
        } else {
            // 暂停态或重启后：冻结在保存时的剩余量
            spent = (totalMs() - s.lastRemain).coerceIn(0L, totalMs())
            runStart = 0L
        }
    }
}
