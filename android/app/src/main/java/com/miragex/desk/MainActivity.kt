package com.miragex.desk

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Fullscreen Android WebView shell hosting the responsive Mirage-X Desk mobile Dock UI
 * directly from the local embedded kernel, bridged to native VpnService via window.MirageXAndroid.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val bgExecutor = Executors.newSingleThreadExecutor()

    private val vpnPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode == RESULT_OK) {
                launchVpnService()
            } else {
                notifyWebVpnState(false)
            }
        }

    private val notifPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ -> }

    private val vpnStateListener: (Boolean) -> Unit = { running ->
        notifyWebVpnState(running)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            addJavascriptInterface(AndroidBridge(), "MirageXAndroid")
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val host = request?.url?.host ?: return false
                    if (host == "127.0.0.1" || host == "localhost") {
                        return false
                    }
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, request.url))
                    } catch (_: Throwable) {
                    }
                    return true
                }
            }
        }
        setContentView(webView)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    moveTaskToBack(true)
                }
            }
        })

        CoreProcessManager.addVpnListener(vpnStateListener)

        webView.loadDataWithBaseURL(
            null,
            """
            <!doctype html>
            <html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font-family:sans-serif;background:#0e1220;color:#e6e9f5;">
            <div style="text-align:center;">
              <div style="font-size:20px;font-weight:700;">Mirage-X</div>
              <div style="margin-top:8px;font-size:13px;opacity:0.75;">正在启动独立内核...</div>
            </div></body></html>
            """.trimIndent(),
            "text/html",
            "utf-8",
            null
        )

        val pendingDeepLink = intent?.dataString
        bgExecutor.execute {
            val ok = CoreProcessManager.ensureStarted(applicationContext)
            if (ok && !pendingDeepLink.isNullOrBlank() && pendingDeepLink.startsWith("miragex://")) {
                importShareLink(pendingDeepLink)
            }
            runOnUiThread {
                if (ok) {
                    webView.loadUrl(CoreProcessManager.UI_URL)
                } else {
                    webView.loadDataWithBaseURL(
                        null,
                        "<html><body style='font-family:sans-serif;padding:24px;'><h3>Mirage-X 内核启动失败</h3><p>请确认设备为 ARM64 架构并重试。</p></body></html>",
                        "text/html",
                        "utf-8",
                        null
                    )
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val link = intent.dataString ?: return
        if (link.startsWith("miragex://")) {
            bgExecutor.execute {
                if (CoreProcessManager.ensureStarted(applicationContext)) {
                    importShareLink(link)
                    runOnUiThread { webView.reload() }
                }
            }
        }
    }

    override fun onDestroy() {
        CoreProcessManager.removeVpnListener(vpnStateListener)
        bgExecutor.shutdown()
        super.onDestroy()
    }

    private fun requestVpnToggle(enable: Boolean) {
        runOnUiThread {
            if (!enable) {
                val stopIntent = Intent(this, MirageXVpnService::class.java)
                    .setAction(MirageXVpnService.ACTION_STOP)
                startService(stopIntent)
                return@runOnUiThread
            }
            val prep = VpnService.prepare(this)
            if (prep != null) {
                vpnPermissionLauncher.launch(prep)
            } else {
                launchVpnService()
            }
        }
    }

    private fun launchVpnService() {
        val intent = Intent(this, MirageXVpnService::class.java)
            .setAction(MirageXVpnService.ACTION_START)
        ContextCompat.startForegroundService(this, intent)
    }

    private fun notifyWebVpnState(running: Boolean) {
        runOnUiThread {
            val js =
                "window.dispatchEvent(new CustomEvent('miragex-android-vpn',{detail:{running:$running}}));"
            webView.evaluateJavascript(js, null)
        }
    }

    private fun importShareLink(link: String) {
        try {
            val escaped = link.replace("\\", "\\\\").replace("\"", "\\\"")
            val payload = """{"content":"$escaped"}""".toByteArray(Charsets.UTF_8)
            val conn = URL("http://${CoreProcessManager.CTL_ADDR}/api/miragex/nodes/import")
                .openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.connectTimeout = 3000
            conn.readTimeout = 3000
            conn.outputStream.use { it.write(payload) }
            conn.responseCode
            conn.disconnect()
        } catch (_: Throwable) {
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun isVpnRunning(): Boolean = CoreProcessManager.isVpnRunning()

        @JavascriptInterface
        fun toggleVpn(enable: Boolean) {
            requestVpnToggle(enable)
        }

        @JavascriptInterface
        fun getAppVersion(): String {
            return try {
                packageManager.getPackageInfo(packageName, 0).versionName ?: "1.1.0"
            } catch (_: Throwable) {
                "1.1.0"
            }
        }
    }
}
