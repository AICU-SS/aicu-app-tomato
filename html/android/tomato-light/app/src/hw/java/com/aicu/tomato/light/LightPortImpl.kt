package com.aicu.tomato.light

import android.content.Context
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

/**
 * hw flavor 的真灯控端口：HTTP → POST /api/aicu/cmd + GET /ping。
 *
 * 三条纪律（14 档 §6 / 17 档 §4）：
 *  1. 全部网络在独立 HandlerThread，OverlayService 的 100ms tick 只读 status，绝不发请求；
 *  2. 异常一律吞掉转成 OFFLINE/LOCAL_ONLY，不把 HTTP 错误抛进绘制循环；
 *  3. 灯不在 → 纯本地计时，UI 只有一个小点，60s 后自动重试，重连成功补发当前 mode。
 *
 * 固件是 strstr 解析器（14 档 §1.1 三条红线）：命令码只发一位数、src 只用 "android"
 * （不撞 ARM/DISARM/PING token）、数字字段各自独立不与别的数字相邻成子串。
 */
class LightPortImpl(ctx: Context) : LightPort {

    companion object {
        private const val TAG = "LightPort"
        private const val TIMEOUT_MS = 1500
        private const val MAX_TRIES = 3          // 首发 + 最多重试 2 次（17 档 A1），全程同 id
        private const val SEND_INTERVAL_MS = 1000L // A3：自限 1 条/秒
        private const val RETRY_AFTER_MS = 60_000L // A6：离线 60s 后重试
        private const val KEY_ENDPOINT = "endpoint"
        /** 本端协议版本，与 14 档 §2.3 / protocol.html 的 v 对齐 */
        private const val PROTO_VERSION = 1
    }

    private val app = ctx.applicationContext
    private val sp = app.getSharedPreferences("tomato_lamp", Context.MODE_PRIVATE)

    private val thread = HandlerThread("tomato-lamp").apply { start() }
    private val bg = Handler(thread.looper)
    private val fg = Handler(Looper.getMainLooper())

    @Volatile
    private var _status = LampStatus()
    override val status: LampStatus get() = _status

    private var listener: ((LampStatus) -> Unit)? = null

    // 只在 bg 线程读写
    private var endpoint: String = ""
    private var canControl: Boolean = false      // caps 是否含 set_mode
    private var escalation: Boolean = false      // proto 比本端高 → 拒绝执行
    private var lastPingAt: Long = 0L
    private var lastSendAt: Long = 0L
    private var pending: Command? = null
    private var flushScheduled = false
    private var retryScheduled = false
    private var lastCommand: Command? = null     // 断连重连后补发用
    private var idSeq = 0

    private data class Command(
        val mode: Int,
        val paused: Boolean,
        val durationSec: Int,
        val id: String
    )

    init {
        endpoint = normalize(sp.getString(KEY_ENDPOINT, "").orEmpty())
        // 重启后先按缓存地址协商；地址为空则维持 LOCAL_ONLY，不打扰用户
        if (endpoint.isNotEmpty()) bg.post { doPing() }
    }

    // ---------------- LightPort ----------------

    override fun setListener(cb: (LampStatus) -> Unit) {
        listener = cb
        cb(_status) // 立刻同步一次当前状态
    }

    override fun sendMode(mode: Int, paused: Boolean, durationSec: Int) {
        bg.post {
            if (endpoint.isEmpty() || !canControl || escalation) return@post
            val sec = durationSec.coerceIn(0, 7200)
            val c = Command(mode.coerceIn(0, 3), paused, sec, nextId())
            pending = c // 1 秒内的重复请求被合并，只保留最新一条（A3）
            scheduleFlush()
        }
    }

    override fun setEndpoint(host: String) {
        val normalized = normalize(host)
        sp.edit().putString(KEY_ENDPOINT, normalized).apply()
        bg.post {
            endpoint = normalized
            resetLink()
            if (endpoint.isEmpty()) {
                publish(LampState.LOCAL_ONLY, "仅计时", "未填灯地址")
            } else {
                publish(LampState.LOCAL_ONLY, "协商中 · $endpoint", "")
                doPing()
            }
        }
    }

    override fun getEndpoint(): String = endpoint

    override fun close() {
        bg.removeCallbacksAndMessages(null)
        fg.removeCallbacksAndMessages(null)
        thread.quitSafely()
    }

    // ---------------- 协商（A2） ----------------

    private fun doPing() {
        if (endpoint.isEmpty()) return
        val (ok, body, err) = request("GET", "http://$endpoint/ping", null)
        if (ok) {
            val proto = intField(body, "proto")
            escalation = proto > PROTO_VERSION
            val caps = body.contains("\"caps\"", ignoreCase = true)
            // 14 档 §3.5：老固件没有 proto/caps → 退到 v1 最小集（set_mode 恒可用）
            canControl = when {
                escalation -> false
                !caps -> true
                else -> body.contains("set_mode", ignoreCase = true)
            }
            lastPingAt = SystemClock.elapsedRealtime()
            if (escalation) {
                publish(LampState.LOCAL_ONLY, "固件较新 · 请升级 App", "proto=$proto")
            } else if (!canControl) {
                publish(LampState.LOCAL_ONLY, "灯不支持控灯 · 仅计时", "caps 无 set_mode")
            } else {
                publish(LampState.LINKED, "已连接 · $endpoint", "")
                // A6：重连成功 → 补发断线前最后一条 mode
                lastCommand?.let { pending = it; scheduleFlush() }
            }
        } else {
            canControl = false
            publish(LampState.OFFLINE, "离线 · ${RETRY_AFTER_MS / 1000}s 后重试", err)
            scheduleRetry()
        }
    }

    private fun resetLink() {
        canControl = false
        escalation = false
        lastPingAt = 0L
        lastCommand = null
        pending = null
        retryScheduled = false
    }

    // ---------------- 发送（A1 + A3） ----------------

    private fun scheduleFlush() {
        if (flushScheduled) return
        flushScheduled = true
        bg.postDelayed({ flushScheduled = false; flush() }, delayToSend())
    }

    private fun delayToSend(): Long {
        val since = SystemClock.elapsedRealtime() - lastSendAt
        return if (lastSendAt == 0L || since >= SEND_INTERVAL_MS) 0L else SEND_INTERVAL_MS - since
    }

    private fun flush() {
        val c = pending ?: return
        if (SystemClock.elapsedRealtime() - lastSendAt < SEND_INTERVAL_MS) {
            scheduleFlush() // 还差一点，再等
            return
        }
        pending = null
        lastSendAt = SystemClock.elapsedRealtime()
        lastCommand = c // 记住当前 mode，断线重连后补发
        val json = buildCmd(c)
        var lastErr = ""
        for (i in 0 until MAX_TRIES) {
            val (ok, body, err) = request("POST", "http://$endpoint/api/aicu/cmd", json)
            if (ok) {
                Log.d(TAG, "cmd sent id=${c.id} mode=${c.mode}")
                publish(LampState.LINKED, "已连接 · $endpoint", "")
                return
            }
            lastErr = err
            // 4xx（unknown_cmd / bad_mode）不重试：说明固件比客户端旧，退到能力表允许的子集
            if (err.startsWith("HTTP 4")) {
                canControl = false
                publish(LampState.LOCAL_ONLY, "固件不认此命令 · 仅计时", err)
                return
            }
        }
        publish(LampState.OFFLINE, "离线 · ${RETRY_AFTER_MS / 1000}s 后重试", lastErr)
        scheduleRetry()
    }

    private fun buildCmd(c: Command): String {
        // cmd 只发一位数；src 固定 "android" 不撞 ARM/DISARM/PING/SET_MODE；id 8 hex
        return String.format(
            Locale.US,
            "{\"cmd\":1,\"mode\":%d,\"duration_sec\":%d,\"v\":%d,\"paused\":%d,\"id\":\"%s\",\"src\":\"android\"}",
            c.mode, c.durationSec, PROTO_VERSION, if (c.paused) 1 else 0, c.id
        )
    }

    // ---------------- 断连降级（A6） ----------------

    private fun scheduleRetry() {
        if (retryScheduled) return
        retryScheduled = true
        bg.postDelayed({
            retryScheduled = false
            if (endpoint.isEmpty()) return@postDelayed
            // 60s 后重新协商；失败会再排一次，成功则补发 lastCommand
            doPing()
        }, RETRY_AFTER_MS)
    }

    // ---------------- 状态发布 ----------------

    private fun publish(state: LampState, detail: String, reason: String) {
        val next = LampStatus(state, detail, reason)
        if (next != _status) {
            _status = next
            val cb = listener
            if (cb != null) fg.post { cb(next) }
        }
        if (reason.isNotEmpty()) CrashLog.note(app, "灯链路：$reason")
    }

    // ---------------- HTTP（零第三方依赖） ----------------

    /** 返回 (成功, 响应体, 错误描述)。所有 IO 异常都在这里吞掉，绝不外抛。 */
    private fun request(method: String, url: String, body: String?): Triple<Boolean, String, String> {
        var conn: HttpURLConnection? = null
        return try {
            conn = URL(url).openConnection() as HttpURLConnection
            conn.requestMethod = method
            conn.connectTimeout = TIMEOUT_MS
            conn.readTimeout = TIMEOUT_MS
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            if (body != null) {
                conn.doOutput = true
                conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = conn.responseCode
            // 4xx/5xx 时 inputStream 会抛 IOException，必须走 errorStream，
            // 否则 err 变成异常类名，flush() 里的 "HTTP 4 不重试" 判断会失效
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.use { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).readText() } ?: ""
            if (code in 200..299) Triple(true, text, "")
            else Triple(false, text, "HTTP $code")
        } catch (t: Throwable) {
            Triple(false, "", t.javaClass.simpleName + ": " + (t.message ?: ""))
        } finally {
            conn?.disconnect()
        }
    }

    // ---------------- 小工具 ----------------

    private fun nextId(): String {
        idSeq = (idSeq + 1) and 0x7fffffff
        val v = SystemClock.elapsedRealtime().toInt() xor idSeq
        return String.format(Locale.US, "%08x", v)
    }

    private fun intField(json: String, key: String): Int = try {
        val p = json.indexOf("\"$key\"")
        if (p < 0) -1 else {
            val colon = json.indexOf(':', p)
            val num = json.substring(colon + 1).trim().takeWhile { it.isDigit() || it == '-' }
            num.toIntOrNull() ?: -1
        }
    } catch (t: Throwable) { -1 }

    /**
     * 归一化用户手填地址：去 scheme / 路径 / 查询，保留 host:port。
     *
     * 17 档 Q3 的真实边界在这里兑现：network_security_config 的 <domain> 对 IP
     * 只能精确匹配，无法按网段放行，所以 XML 那层整体放行了明文；"绝不用明文连公网"
     * 就靠这里的私网校验——公网 IP / 域名一律返回空串（= 不控灯），不给连的机会。
     * 只放行 IPv4 私网三段 + 回环；这是番茄灯的场景，不需要 IPv6 与公网。
     */
    private fun normalize(raw: String): String {
        var h = raw.trim()
        if (h.isEmpty()) return ""
        h = h.removePrefix("http://").removePrefix("https://")
        h = h.substringBefore("/").substringBefore("?").substringBefore("#")
        h = h.trim().trimEnd(':')
        if (h.isEmpty()) return ""
        val host = h.substringBeforeLast(':') // 去掉端口，留下 host 做校验
        val parts = host.split('.')
        if (parts.size != 4) return "" // 域名与 IPv6 都不收：只认 IPv4 点分十进制
        val b = parts.map { it.toIntOrNull() ?: return "" }
        if (b.any { it < 0 || it > 255 }) return ""
        val lan = b[0] == 10 ||
            (b[0] == 172 && b[1] in 16..31) ||
            (b[0] == 192 && b[1] == 168) ||
            (b[0] == 127) // 回环：本机跑固件 sim / PC 宿主时的调试路径
        return if (lan) h else ""
    }
}
