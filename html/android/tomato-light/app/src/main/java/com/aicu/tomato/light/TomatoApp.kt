package com.aicu.tomato.light

import android.app.Application

/**
 * 只为一件早于任何界面的事存在：装崩溃处理器。
 * 放在 Application 而不是 Service/Activity，是因为进程刚起就崩的那一次最需要证据。
 */
class TomatoApp : Application() {
    override fun onCreate() {
        super.onCreate()
        CrashLog.install(this)
    }
}
