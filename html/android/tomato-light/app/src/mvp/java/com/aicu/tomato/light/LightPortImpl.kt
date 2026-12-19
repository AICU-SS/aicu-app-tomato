package com.aicu.tomato.light

import android.content.Context

/**
 * mvp flavor：纯本机演示版，不含任何连硬件 / 网络代码（本文件零 import java.net.*）。
 * 端口的全部方法都是 no-op，状态恒为 LOCAL_ONLY——这是 flavor 的硬边界，
 * 不是"暂时没实现"。要接硬件请装 hw flavor（com.aicu.tomato.light）。
 */
class LightPortImpl(ctx: Context) : LightPort {

    override val status: LampStatus = LampStatus(LampState.LOCAL_ONLY, "演示版 · 仅计时")

    override fun setListener(cb: (LampStatus) -> Unit) = Unit

    override fun sendMode(mode: Int, paused: Boolean, durationSec: Int) = Unit

    override fun setEndpoint(host: String) = Unit

    override fun getEndpoint(): String = ""

    override fun close() = Unit
}
