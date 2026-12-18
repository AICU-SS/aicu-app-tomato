package com.aicu.tomato.light

import android.content.Context

/** 本机落盘：位置 / 尺寸 / 不透明度 / 状态机快照。一期只此一处，不接母体。 */
class Prefs(ctx: Context) {

    private val sp = ctx.getSharedPreferences("tomato_light", Context.MODE_PRIVATE)

    var x: Int
        get() = sp.getInt("x", 40)
        set(v) = sp.edit().putInt("x", v).apply()

    var y: Int
        get() = sp.getInt("y", 240)
        set(v) = sp.edit().putInt("y", v).apply()

    var wDp: Int
        get() = sp.getInt("wdp", 200)
        set(v) = sp.edit().putInt("wdp", v).apply()

    var hDp: Int
        get() = sp.getInt("hdp", 260)
        set(v) = sp.edit().putInt("hdp", v).apply()

    /** 不透明度百分比 30–100 */
    var opacity: Int
        get() = sp.getInt("opacity", 100)
        set(v) = sp.edit().putInt("opacity", v.coerceIn(30, 100)).apply()

    /** 形态：PANEL / ROUND / BAR_V / BAR_H（贴边灯条也记住，重启就还是灯条） */
    var form: String
        get() = sp.getString("form", LightView.Form.PANEL.name) ?: LightView.Form.PANEL.name
        set(v) = sp.edit().putString("form", v).apply()

    /** 灯条长度（dp），贴边时记下来，还原时按原长度放回 */
    var barLen: Int
        get() = sp.getInt("barLen", 220)
        set(v) = sp.edit().putInt("barLen", v).apply()

    fun saveState(light: TomatoLight) {
        val s = light.snapshot()
        sp.edit()
            .putInt("stateSchema", STATE_SCHEMA)
            .putString("stage", s.stage.name)
            .putLong("spent", s.spent)
            .putLong("runStart", s.runStart)
            .putInt("completed", s.completed)
            .putBoolean("muted", s.muted)
            .putLong("lastRemain", s.lastRemain)
            .putLong("savedAt", s.savedAt)
            .apply()
    }

    fun loadState(): TomatoLight.Snapshot? {
        val name = sp.getString("stage", null) ?: return null
        // 快照版本：比自己新（未来版本写的）宁可当没有，避免按旧语义误读字段
        val schema = sp.getInt("stateSchema", 0)
        if (schema > STATE_SCHEMA) return null
        val stage = runCatching { Stage.valueOf(name) }.getOrNull()
        if (stage == null) {
            // 未知 stage（旧包/新包写入的枚举名变了）：不再整条丢弃——
            // 只把计时归零退回 IDLE，静音与历史完成数照常恢复
            return TomatoLight.Snapshot(
                stage = Stage.IDLE,
                spent = 0L,
                runStart = 0L,
                completed = sp.getInt("completed", 0),
                muted = sp.getBoolean("muted", false),
                lastRemain = TomatoLight.FOCUS_MS,
                savedAt = sp.getLong("savedAt", 0L)
            )
        }
        return TomatoLight.Snapshot(
            stage = stage,
            spent = sp.getLong("spent", 0L),
            runStart = sp.getLong("runStart", 0L),
            completed = sp.getInt("completed", 0),
            muted = sp.getBoolean("muted", false),
            lastRemain = sp.getLong("lastRemain", TomatoLight.FOCUS_MS),
            savedAt = sp.getLong("savedAt", 0L)
        )
    }

    companion object {
        /** 状态机快照的键集合版本。加键/改语义时 +1，并在 loadState 里按版本分支。 */
        const val STATE_SCHEMA = 1
    }
}
