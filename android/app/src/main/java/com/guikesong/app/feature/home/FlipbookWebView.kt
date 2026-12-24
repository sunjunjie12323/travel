package com.guikesong.app.feature.home

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import java.io.ByteArrayOutputStream

/**
 * 真 3D 翻页书（StPageFlip 引擎，来自 create-photo-flipbook-ui 技能运行时）。
 * 页面内容 = 原生 PageBitmapRenderer 渲染的位图，JS 桥回传翻页与触点。
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun FlipbookWebView(
    pages: List<Bitmap>,
    keepPage: Int,
    drawMode: Boolean,
    onFlip: (Int) -> Unit,
    onPageClick: (Float, Float) -> Unit,
    onDrawPath: (List<Pair<Float, Float>>) -> Unit,
    modifier: Modifier = Modifier,
) {
    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            WebView(ctx).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = true
                val bridge = NativeBridge(this, onFlip, onPageClick, onDrawPath)
                addJavascriptInterface(bridge, "Native")
                webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String) {
                        val state = webStates.getOrPut(view) { WebState() }
                        state.loaded = true
                        state.lastHash = pages.hashCode()
                        pushPages(view, pages, keepPage)
                    }
                }
                loadUrl("file:///android_asset/flipbook.html")
            }
        },
        update = { view ->
            val state = webStates.getOrPut(view) { WebState() }
            if (state.loaded) {
                view.evaluateJavascript("setDrawMode($drawMode)", null)
                val key = pages.hashCode()
                if (state.lastHash != key) {
                    state.lastHash = key
                    pushPages(view, pages, keepPage)
                }
            }
        },
    )
}

private class NativeBridge(
    private val view: WebView,
    private val onFlip: (Int) -> Unit,
    private val onPageClick: (Float, Float) -> Unit,
    private val onDrawPath: (List<Pair<Float, Float>>) -> Unit,
) {
    private val path = mutableListOf<Pair<Float, Float>>()

    @JavascriptInterface
    fun onFlip(page: Int) {
        view.post { onFlip(page) }
    }

    @JavascriptInterface
    fun onPageClick(x: Float, y: Float) {
        view.post { onPageClick(x, y) }
    }

    @JavascriptInterface
    fun onDrawPoint(x: Float, y: Float, isStart: Boolean) {
        if (isStart) path.clear()
        path.add(x to y)
    }

    @JavascriptInterface
    fun onDrawEnd() {
        if (path.size > 1) {
            val snapshot = path.toList()
            view.post { onDrawPath(snapshot) }
        }
        path.clear()
    }
}

private class WebState {
    var loaded: Boolean = false
    var lastHash: Int = 0
}

private val webStates = java.util.WeakHashMap<WebView, WebState>()

private fun pushPages(view: WebView, pages: List<Bitmap>, keepPage: Int) {
    if (pages.isEmpty()) return
    val urls = pages.joinToString(",") { "\"${it.toDataUrl()}\"" }
    view.evaluateJavascript("setPages([$urls], $keepPage)", null)
}

private fun Bitmap.toDataUrl(): String {
    val baos = ByteArrayOutputStream()
    compress(Bitmap.CompressFormat.JPEG, 87, baos)
    return "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
}
