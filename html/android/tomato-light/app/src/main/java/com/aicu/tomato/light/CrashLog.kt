package com.aicu.tomato.light

import android.content.Context
import android.os.Build
import android.util.Log
import java.io.BufferedReader
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * 诊断日志落地（零第三方依赖，不引 ACRA）。
 *
 * 解决两件事：
 *  1. 崩溃时只有 logcat，用户手机上等于零证据 → 未捕获异常写 `filesDir/crash-*.txt`，保留最近 5 份；
 *  2. 渲染看门狗降级这类"没崩但要留痕"的事 → 追加一行到 `filesDir/notes.log`，只留最后 20 行。
 *
 * ⚠️ 两条体积纪律（本工程 release 包从 73 KB 起步，涨 1 KB 都要说明理由）：
 *  1. 不用 `File.readText / writeText / readLines`——那是 `kotlin.io` 扩展，会把 `FilesKt`
 *     （FileTreeWalk、copyTo 一整族）拖进 dex；
 *  2. 不用 `sortedByDescending / takeLast / joinToString / buildString` 这类集合扩展——
 *     会连带拖进 `kotlin.collections` + `kotlin.comparisons` 大半个包。
 *  本文件因此全部是手写循环 + `java.io` 原生流。实测这一条值约 15 KB。
 */
object CrashLog {

    private const val KEEP_CRASH = 5
    private const val NOTE_FILE = "notes.log"
    private const val NOTE_KEEP = 20
    private const val CRASH_PREFIX = "crash-"

    /** 进程一起来就装，晚于 Application.onCreate 的崩溃就抓不到了 */
    fun install(ctx: Context) {
        val app = ctx.applicationContext
        val prev = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            runCatching { writeCrash(app, t, e) }
            prev?.uncaughtException(t, e)
        }
    }

    private fun writeCrash(ctx: Context, t: Thread, e: Throwable) {
        val stamp = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())
        val sb = StringBuilder(2048)
        sb.append("app=").append(ctx.packageName).append('\n')
        sb.append("version=").append(BuildConfig.VERSION_NAME)
            .append('(').append(BuildConfig.VERSION_CODE).append(")\n")
        sb.append("android=").append(Build.VERSION.RELEASE)
            .append(" / sdk ").append(Build.VERSION.SDK_INT).append('\n')
        sb.append("thread=").append(t.name).append('\n')
        sb.append("at=")
            .append(SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date())).append('\n')
        sb.append('\n')
        sb.append(Log.getStackTraceString(e))
        writeText(File(ctx.filesDir, "$CRASH_PREFIX$stamp.txt"), sb.toString())
        prune(ctx)
    }

    /** 只留最新 KEEP_CRASH 份：文件名带时间戳，按名字比较即按时间比较 */
    private fun prune(ctx: Context) {
        val all = crashFiles(ctx)
        while (all.size > KEEP_CRASH) {
            var oldest = 0
            for (i in 1 until all.size) if (all[i].name < all[oldest].name) oldest = i
            runCatching { all[oldest].delete() }
            all.removeAt(oldest)
        }
    }

    private fun crashFiles(ctx: Context): MutableList<File> {
        val out = ArrayList<File>()
        val arr = ctx.filesDir.listFiles() ?: return out
        for (f in arr) if (f.name.startsWith(CRASH_PREFIX)) out.add(f)
        return out
    }

    private fun newest(ctx: Context): File? {
        var best: File? = null
        for (f in crashFiles(ctx)) {
            val b = best
            if (b == null || f.name > b.name) best = f
        }
        return best
    }

    /** 没崩但值得留痕的一次性事件（渲染降级、灯离线、协议拒绝…） */
    fun note(ctx: Context, line: String) {
        runCatching {
            val f = File(ctx.filesDir, NOTE_FILE)
            val kept = ArrayList<String>()
            if (f.exists()) {
                BufferedReader(InputStreamReader(FileInputStream(f), Charsets.UTF_8)).use { r ->
                    var s = r.readLine()
                    while (s != null) {
                        kept.add(s)
                        s = r.readLine()
                    }
                }
            }
            kept.add(SimpleDateFormat("MM-dd HH:mm:ss", Locale.US).format(Date()) + "  " + line)
            while (kept.size > NOTE_KEEP) kept.removeAt(0)
            val sb = StringBuilder()
            for (i in 0 until kept.size) {
                if (i > 0) sb.append('\n')
                sb.append(kept[i])
            }
            writeText(f, sb.toString())
        }
    }

    fun count(ctx: Context): Int = crashFiles(ctx).size

    /** 有崩溃或有事件记录，设置页才显示入口（干净安装时不摆一个空按钮） */
    fun hasRecord(ctx: Context): Boolean =
        crashFiles(ctx).isNotEmpty() || File(ctx.filesDir, NOTE_FILE).exists()

    /** 给设置页对话框用：事件记录在前，最新一次崩溃在后 */
    fun dump(ctx: Context): String {
        val sb = StringBuilder(1024)
        val note = File(ctx.filesDir, NOTE_FILE)
        if (note.exists()) {
            sb.append("· 事件记录（最近 20 行）\n").append(readText(note)).append('\n')
        }
        val latest = newest(ctx)
        if (latest != null) {
            sb.append("· 最近一次崩溃：").append(latest.name).append('\n')
            val body = readText(latest)
            sb.append(if (body.length > 4000) body.substring(0, 4000) + "\n…（已截断）" else body)
        }
        val out = sb.toString().trim()
        return if (out.isEmpty()) "还没有任何记录。" else out
    }

    // ---------------- 纯 java.io 的读写 ----------------

    private fun writeText(f: File, text: String) {
        FileOutputStream(f).use { it.write(text.toByteArray(Charsets.UTF_8)) }
    }

    private fun readText(f: File): String {
        val sb = StringBuilder()
        BufferedReader(InputStreamReader(FileInputStream(f), Charsets.UTF_8)).use { r ->
            var line = r.readLine()
            while (line != null) {
                sb.append(line).append('\n')
                line = r.readLine()
            }
        }
        return sb.toString()
    }
}
