package com.aicu.tomato.light

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * 只读文档页，一个 Activity 装两个用途，按 intent 里的 doc 参数选：
 *   - 默认（hw 专属）：assets/protocol.html，控灯协议 v1 —— 用 WebView 渲染
 *   - DOC_LICENSE：assets/LICENSE.txt，Apache 2.0 全文（两个 flavor 都有；第 4 条要求随分发附许可）
 *     纯文本用 TextView 显示：WebView 对 .txt 的 MIME 处理不稳定，实测在 API 31 AOSP WebView 上是空白页。
 * 不用系统浏览器打开——那会跳出 App、各家浏览器对本地文件的支持也不一致。
 * 没有网络、没有 JS 桥、禁文件访问。
 */
class ProtocolActivity : Activity() {

    companion object {
        const val EXTRA_DOC = "doc"
        const val DOC_LICENSE = "license"
    }

    private var web: WebView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val isLicense = intent.getStringExtra(EXTRA_DOC) == DOC_LICENSE

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(8, 17, 14))
        }

        root.addView(
            TextView(this).apply {
                text = if (isLicense)
                    "许可 · Apache 2.0 · 随 App v${BuildConfig.VERSION_NAME} 发行"
                else
                    "协议 v1 · 随 App v${BuildConfig.VERSION_NAME} 发行"
                textSize = 12f
                setTextColor(Color.rgb(143, 169, 160))
                setPadding(dp(20), dp(14), dp(20), dp(6))
            }
        )

        if (isLicense) {
            // 全文接近 11.5 KB，用等宽小字直接排：可滚、可选、不依赖 WebView
            val body = TextView(this).apply {
                text = readAsset("LICENSE.txt")
                textSize = 10f
                typeface = Typeface.MONOSPACE
                setTextColor(Color.rgb(206, 218, 213))
                setTextIsSelectable(true)
                setPadding(dp(20), dp(8), dp(20), dp(24))
            }
            root.addView(
                ScrollView(this).apply { addView(body) },
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
            )
        } else {
            web = WebView(this).apply {
                setBackgroundColor(Color.rgb(8, 17, 14))
                settings.javaScriptEnabled = false
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                loadUrl("file:///android_asset/protocol.html")
            }
            root.addView(
                web,
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
            )
        }

        setContentView(root)
    }

    /**
     * assets 里的文本按 UTF-8 读；读不到就显示一句说明，不让页面空着。
     * 刻意不用 `assets.open(..).bufferedReader().readText()`——那是 `kotlin.io` 扩展族，
     * 和 CrashLog 里同一条体积纪律：引用一个就带进一整族（实测 +2.7 KB 量级）。
     */
    private fun readAsset(name: String): String = try {
        val sb = StringBuilder(4096)
        java.io.InputStreamReader(assets.open(name), Charsets.UTF_8).use { r ->
            val buf = CharArray(4096)
            while (true) {
                val n = r.read(buf)
                if (n < 0) break
                sb.append(buf, 0, n)
            }
        }
        sb.toString()
    } catch (e: Exception) {
        "（读不到 ${name}：${e.message}）"
    }

    override fun onDestroy() {
        web?.destroy()
        web = null
        super.onDestroy()
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
}
