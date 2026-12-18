package com.aicu.tomato.light

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.LinearLayout
import android.widget.TextView

/**
 * 协议页：只读 assets/protocol.html。
 * 不用系统浏览器打开——那会跳出 App、且各家浏览器对本地文件的支持不一致。
 * 这里一个 WebView 就够，约 30 行；没有网络、没有 JS 桥。
 */
class ProtocolActivity : Activity() {

    private var web: WebView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(8, 17, 14))
        }

        root.addView(
            TextView(this).apply {
                text = "协议 v1 · 随 App v${BuildConfig.VERSION_NAME} 发行"
                textSize = 12f
                setTextColor(Color.rgb(143, 169, 160))
                setPadding(dp(20), dp(14), dp(20), dp(6))
            }
        )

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

        setContentView(root)
    }

    override fun onDestroy() {
        web?.destroy()
        web = null
        super.onDestroy()
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
}
