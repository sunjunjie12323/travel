package com.guikesong.web

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import java.io.IOException

class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private var server: LocalServer? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingWebPermission: PermissionRequest? = null
    private var pendingGeo: Pair<String, GeolocationPermissions.Callback>? = null
    private var camUri: Uri? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // 后端地址：--es backend 覆盖并持久化，否则用上次保存的，最后才是构建期默认值
        val prefs = getSharedPreferences("web", MODE_PRIVATE)
        intent?.getStringExtra("backend")?.takeIf { it.isNotBlank() }?.let { prefs.edit().putString("backend", it).apply() }

        if (!startServer(prefs)) return

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        web = WebView(this)
        setContentView(web)
        configure(web)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // 页面里 App.go 用 history.pushState 管理返回栈：能回退就让 WebView 回退；
                // 栈底（首页）再按返回才退出。键盘弹出时系统会先收起键盘，不会走到这里。
                if (web.canGoBack()) web.goBack() else finish()
            }
        })

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl("http://127.0.0.1:${BuildConfig.LOCAL_PORT}/index.html")
    }

    private fun startServer(prefs: android.content.SharedPreferences): Boolean {
        val s = LocalServer(assets, BuildConfig.LOCAL_PORT) { prefs.getString("backend", null) ?: BuildConfig.DEFAULT_BACKEND }
        return try {
            s.start(SOCKET_READ_TIMEOUT_MS, false)
            server = s
            Log.i(TAG, "local server on 127.0.0.1:${BuildConfig.LOCAL_PORT}, backend=${prefs.getString("backend", null) ?: BuildConfig.DEFAULT_BACKEND}")
            true
        } catch (e: IOException) {
            // 端口必须固定（决定页面 origin 与本地数据），被占用就明确失败，不换端口
            Log.e(TAG, "port ${BuildConfig.LOCAL_PORT} unavailable", e)
            Toast.makeText(this, "本机端口 ${BuildConfig.LOCAL_PORT} 被占用，无法启动", Toast.LENGTH_LONG).show()
            finish()
            false
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configure(view: WebView) {
        with(view.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            @Suppress("DEPRECATION") allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION") allowUniversalAccessFromFileURLs = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportZoom(false)
            builtInZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = false
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        view.setBackgroundColor(0xFFFAF8F3.toInt())
        view.overScrollMode = View.OVER_SCROLL_NEVER
        view.addJavascriptInterface(BlobBridge(), "AndroidBridge")

        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                if (uri.host == "127.0.0.1" && uri.port == BuildConfig.LOCAL_PORT) return false
                // 外链（飞猪预订、高德导航等）交给系统浏览器，不在 App 内 WebView 里打开
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) { true }
            }

            override fun onPageFinished(v: WebView, url: String) {
                // 页面里的 a[download] 指向 blob: URL，WebView 的 DownloadListener 拿不到 blob 内容；
                // 注入一次钩子：点击带 download 的 blob 链接时读出内容交给原生保存
                v.evaluateJavascript(BLOB_HOOK, null)
            }
        }

        view.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.w("WebConsole", "${m.message()} (${m.sourceId()}:${m.lineNumber()})")
                return true
            }

            override fun onShowFileChooser(v: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                val wantsCamera = params.isCaptureEnabled
                if (wantsCamera && ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(this@MainActivity, arrayOf(Manifest.permission.CAMERA), REQ_CAMERA_FOR_CHOOSER)
                    pendingChooserParams = params
                    return true
                }
                launchChooser(params)
                return true
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val needed = mutableListOf<String>()
                    for (res in request.resources) when (res) {
                        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> needed += Manifest.permission.CAMERA
                        PermissionRequest.RESOURCE_AUDIO_CAPTURE -> needed += Manifest.permission.RECORD_AUDIO
                    }
                    val missing = needed.filter { ContextCompat.checkSelfPermission(this@MainActivity, it) != PackageManager.PERMISSION_GRANTED }
                    if (missing.isEmpty()) {
                        request.grant(request.resources.filter { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }.toTypedArray())
                    } else {
                        pendingWebPermission?.deny()
                        pendingWebPermission = request
                        ActivityCompat.requestPermissions(this@MainActivity, missing.toTypedArray(), REQ_WEB_MEDIA)
                    }
                }
            }

            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                val fine = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                val coarse = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                if (fine || coarse) {
                    callback.invoke(origin, true, false)
                } else {
                    pendingGeo = origin to callback
                    ActivityCompat.requestPermissions(this@MainActivity, arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), REQ_GEO)
                }
            }
        }
    }

    private var pendingChooserParams: WebChromeClient.FileChooserParams? = null

    private fun launchChooser(params: WebChromeClient.FileChooserParams) {
        val pick = params.createIntent()
        val intents = mutableListOf<Intent>()
        if (params.isCaptureEnabled || params.acceptTypes.any { it.startsWith("image") }) {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, "guikesong_${System.currentTimeMillis()}.jpg")
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
            }
            camUri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
            camUri?.let { uri ->
                intents += Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, uri)
            }
        }
        val chooser = if (params.isCaptureEnabled && intents.isNotEmpty()) intents.removeAt(0)
        else Intent(Intent.ACTION_CHOOSER).putExtra(Intent.EXTRA_INTENT, pick).putExtra(Intent.EXTRA_INITIAL_INTENTS, intents.toTypedArray())
        try {
            @Suppress("DEPRECATION")
            startActivityForResult(chooser, REQ_FILE)
        } catch (e: Exception) {
            fileCallback?.onReceiveValue(null)
            fileCallback = null
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_FILE) return
        val cb = fileCallback ?: return
        fileCallback = null
        if (resultCode != Activity.RESULT_OK) {
            camUri?.let { runCatching { contentResolver.delete(it, null, null) } }
            camUri = null
            cb.onReceiveValue(null)
            return
        }
        val picked = android.webkit.WebChromeClient.FileChooserParams.parseResult(resultCode, data)
        val result = when {
            picked != null && picked.isNotEmpty() -> picked
            camUri != null -> arrayOf(camUri!!)
            else -> null
        }
        camUri = null
        cb.onReceiveValue(result)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        val granted = grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }
        when (requestCode) {
            REQ_WEB_MEDIA -> {
                val req = pendingWebPermission ?: return
                pendingWebPermission = null
                if (granted) req.grant(req.resources.filter { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }.toTypedArray())
                else req.deny()
            }
            REQ_GEO -> {
                val (origin, cb) = pendingGeo ?: return
                pendingGeo = null
                cb.invoke(origin, grantResults.any { it == PackageManager.PERMISSION_GRANTED }, false)
            }
            REQ_CAMERA_FOR_CHOOSER -> {
                val params = pendingChooserParams
                pendingChooserParams = null
                if (granted && params != null) launchChooser(params)
                else { fileCallback?.onReceiveValue(null); fileCallback = null }
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        if (::web.isInitialized) web.saveState(outState)
    }

    override fun onResume() { super.onResume(); if (::web.isInitialized) web.onResume() }
    override fun onPause() { if (::web.isInitialized) web.onPause(); super.onPause() }

    override fun onDestroy() {
        if (::web.isInitialized) { web.removeJavascriptInterface("AndroidBridge"); web.destroy() }
        server?.stop()
        super.onDestroy()
    }

    /** 页面里 blob 下载 → 原生写入 Downloads。分块传输避免一次性塞大字符串。 */
    inner class BlobBridge {
        private var name = "download"
        private var mime = "application/octet-stream"
        private val buffer = java.io.ByteArrayOutputStream()

        @JavascriptInterface fun begin(fileName: String, mimeType: String) {
            name = fileName.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "download" }
            mime = mimeType.ifBlank { "application/octet-stream" }
            buffer.reset()
        }

        @JavascriptInterface fun chunk(base64: String) {
            buffer.write(Base64.decode(base64, Base64.DEFAULT))
        }

        @JavascriptInterface fun end() {
            val bytes = buffer.toByteArray()
            buffer.reset()
            val ok = save(name, mime, bytes)
            Handler(Looper.getMainLooper()).post {
                Toast.makeText(this@MainActivity, if (ok) "已保存到「下载」：$name" else "保存失败", Toast.LENGTH_LONG).show()
            }
        }

        private fun save(fileName: String, mimeType: String, bytes: ByteArray): Boolean = try {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                if (Build.VERSION.SDK_INT >= 29) put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            if (uri == null) false else {
                contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                values.clear(); values.put(MediaStore.Downloads.IS_PENDING, 0)
                contentResolver.update(uri, values, null, null)
                true
            }
        } catch (e: Exception) {
            Log.e(TAG, "save download failed", e); false
        }
    }

    companion object {
        private const val TAG = "WebShell"
        private const val SOCKET_READ_TIMEOUT_MS = 120_000
        private const val REQ_FILE = 9001
        private const val REQ_WEB_MEDIA = 9002
        private const val REQ_GEO = 9003
        private const val REQ_CAMERA_FOR_CHOOSER = 9004

        // 捕获阶段拦截带 download 属性的 blob 链接点击：fetch 出内容，分块交给 AndroidBridge
        private const val BLOB_HOOK = """
(function(){
  if (window.__gksBlobHook) return; window.__gksBlobHook = true;
  document.addEventListener('click', function(ev){
    var a = ev.target && ev.target.closest ? ev.target.closest('a[download]') : null;
    if (!a || !a.href || a.href.indexOf('blob:') !== 0) return;
    ev.preventDefault(); ev.stopPropagation();
    fetch(a.href).then(function(r){ return r.blob(); }).then(function(b){
      AndroidBridge.begin(a.download || 'download', b.type || '');
      var CH = 1024 * 512, pos = 0;
      function next(){
        if (pos >= b.size) { AndroidBridge.end(); return; }
        var part = b.slice(pos, pos + CH); pos += CH;
        var fr = new FileReader();
        fr.onload = function(){ AndroidBridge.chunk(String(fr.result).split(',')[1] || ''); next(); };
        fr.readAsDataURL(part);
      }
      next();
    });
  }, true);
  // a.click() 对未挂载的 <a> 不会冒泡到 document：覆盖 HTMLAnchorElement.click 补上同样的处理
  var orig = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function(){
    if (this.hasAttribute('download') && this.href && this.href.indexOf('blob:') === 0) {
      var ev = new MouseEvent('click', { bubbles: true, cancelable: true });
      document.body.appendChild(this); this.dispatchEvent(ev); document.body.removeChild(this); return;
    }
    return orig.apply(this, arguments);
  };
})();
"""
    }
}
