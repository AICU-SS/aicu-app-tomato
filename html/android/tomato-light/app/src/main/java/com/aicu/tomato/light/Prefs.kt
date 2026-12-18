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

    /** 是否处于"圆灯"形态 */
    var round: Boolean
        get() = sp.getBoolean("round", false)
        set(v) = sp.edit().putBoolean("round", v).apply()

    fun saveState(light: TomatoLight) {
        val s = light.snapshot()
        sp.edit()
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
        val stage = runCatching { Stage.valueOf(name) }.getOrNull() ?: return null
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
}
