package com.guikesong.web

import android.content.res.AssetManager
import android.util.Log
import fi.iki.elonen.NanoHTTPD
import java.io.ByteArrayInputStream
import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

/**
 * App 内的本机 HTTP 服务：静态资源来自 assets（即仓库 web/），以 /api 开头的请求转发到后端。
 * 绑定 127.0.0.1 固定端口，页面 origin 因此稳定，localStorage / IndexedDB / Cookie 才不会丢。
 */
class LocalServer(
    private val assets: AssetManager,
    port: Int,
    private val backend: () -> String,
) : NanoHTTPD("127.0.0.1", port) {

    override fun serve(session: IHTTPSession): Response {
        val path = session.uri.substringBefore('?')
        return try {
            when {
                path == "/api" || path.startsWith("/api/") -> proxy(session, path)
                session.method != Method.GET && session.method != Method.HEAD ->
                    plain(Response.Status.METHOD_NOT_ALLOWED, "method not allowed")
                else -> static(session, path)
            }
        } catch (e: Exception) {
            Log.e(TAG, "serve $path failed", e)
            plain(Response.Status.INTERNAL_ERROR, "internal error")
        }
    }

    // ---------------------------------------------------------------- 静态

    private fun static(session: IHTTPSession, rawPath: String): Response {
        val path = if (rawPath == "/") "/index.html" else rawPath
        // sw.js 不随 APK 提供：资源来自 APK，注册 Service Worker 只会引入第二层缓存
        if (path == "/sw.js") return plain(Response.Status.NOT_FOUND, "not found")
        val name = path.trimStart('/')
        if (name.isEmpty() || name.contains("..") || name.contains('\\') || name.split('/').any { it.startsWith("_") || it.startsWith(".") }) {
            return plain(Response.Status.NOT_FOUND, "not found")
        }
        val length = assetLength(name) ?: return plain(Response.Status.NOT_FOUND, "not found")
        val mime = mimeFor(name)
        val range = session.headers["range"]
        val response: Response
        if (range != null && range.startsWith("bytes=")) {
            val spec = range.removePrefix("bytes=").substringBefore(',')
            val startText = spec.substringBefore('-')
            val endText = spec.substringAfter('-', "")
            val start = if (startText.isEmpty()) (length - (endText.toLongOrNull() ?: 0L)).coerceAtLeast(0) else startText.toLongOrNull() ?: 0L
            val end = if (startText.isEmpty() || endText.isEmpty()) length - 1 else (endText.toLongOrNull() ?: (length - 1)).coerceAtMost(length - 1)
            if (start >= length || start > end) {
                response = newFixedLengthResponse(Response.Status.RANGE_NOT_SATISFIABLE, "text/plain", "")
                response.addHeader("Content-Range", "bytes " + "*" + "/" + length)
            } else {
                val stream = skipped(assets.open(name), start)
                response = newFixedLengthResponse(Response.Status.PARTIAL_CONTENT, mime, stream, end - start + 1)
                response.addHeader("Content-Range", "bytes $start-$end/$length")
            }
        } else {
            response = newFixedLengthResponse(Response.Status.OK, mime, assets.open(name), length)
        }
        response.addHeader("Accept-Ranges", "bytes")
        securityHeaders(response)
        // index.html 与脚本带 ?v= 版本号，资源固定在 APK 内，允许本地缓存；入口页不缓存，免得升级后读到旧壳
        response.addHeader("Cache-Control", if (name.endsWith(".html")) "no-cache" else "public, max-age=3600")
        return response
    }

    /** 资源总长；不存在返回 null。未压缩资产可直接取 fd 长度，压缩的只能读流计数。 */
    private fun assetLength(name: String): Long? {
        try {
            return assets.openFd(name).use { it.length }
        } catch (_: IOException) {
            // 压缩资产没有 fd，落到下面按流计数
        }
        return try {
            assets.open(name).use { input ->
                val buf = ByteArray(64 * 1024)
                var total = 0L
                while (true) {
                    val read = input.read(buf)
                    if (read < 0) break
                    total += read
                }
                total
            }
        } catch (_: IOException) {
            null
        }
    }

    private fun skipped(input: InputStream, count: Long): InputStream {
        var left = count
        while (left > 0) {
            val n = input.skip(left)
            if (n <= 0) {
                if (input.read() < 0) break
                left -= 1
            } else left -= n
        }
        return input
    }

    private fun mimeFor(name: String): String = when (name.substringAfterLast('.', "").lowercase(Locale.ROOT)) {
        "html" -> "text/html; charset=utf-8"
        "js", "mjs", "cjs" -> "text/javascript; charset=utf-8"
        "css" -> "text/css; charset=utf-8"
        "json" -> "application/json; charset=utf-8"
        "webmanifest" -> "application/manifest+json; charset=utf-8"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        "gif" -> "image/gif"
        "ico" -> "image/x-icon"
        "glb" -> "model/gltf-binary"
        "gltf" -> "model/gltf+json"
        "ktx2" -> "image/ktx2"
        "wasm" -> "application/wasm"
        "woff2" -> "font/woff2"
        "woff" -> "font/woff"
        "ttf" -> "font/ttf"
        "otf" -> "font/otf"
        "mp3" -> "audio/mpeg"
        "ogg" -> "audio/ogg"
        "wav" -> "audio/wav"
        "mp4" -> "video/mp4"
        "webm" -> "video/webm"
        "txt" -> "text/plain; charset=utf-8"
        else -> "application/octet-stream"
    }

    // 与 web/server.py 的 CSP 保持一致（需要改时两边一起改）
    private fun securityHeaders(r: Response) {
        r.addHeader("X-Content-Type-Options", "nosniff")
        r.addHeader("Referrer-Policy", "same-origin")
        r.addHeader("Content-Security-Policy", CSP)
    }

    private fun plain(status: Response.IStatus, text: String): Response {
        val r = newFixedLengthResponse(status, "text/plain; charset=utf-8", text)
        securityHeaders(r)
        return r
    }

    // ---------------------------------------------------------------- /api 转发

    private fun proxy(session: IHTTPSession, path: String): Response {
        // 只转发 /api 下的路径；规范化后仍必须以 /api/ 开头，且不含 .. 与反斜杠
        if (path.contains("..") || path.contains('\\') || !(path == "/api" || path.startsWith("/api/"))) {
            return plain(Response.Status.NOT_FOUND, "not found")
        }
        val base = try { URL(backend()) } catch (e: Exception) { return backendDown("后端地址无效") }
        val query = session.queryParameterString?.let { "?$it" } ?: ""
        val target = URL(base.protocol, base.host, base.port, path + query)
        val aiPath = path.startsWith("/api/ai/")
        val hostHeader = if (base.port == -1 || base.port == base.defaultPort) base.host else "${base.host}:${base.port}"
        val origin = "${base.protocol}://$hostHeader"

        val conn = try {
            (target.openConnection() as HttpURLConnection).apply {
                requestMethod = session.method.name
                connectTimeout = 8_000
                readTimeout = if (aiPath) 120_000 else 30_000
                instanceFollowRedirects = false
                useCaches = false
                for ((k, v) in session.headers) {
                    when (k.lowercase(Locale.ROOT)) {
                        "host", "origin", "referer", "content-length", "connection", "accept-encoding", "transfer-encoding", "expect" -> {}
                        "content-type", "cookie", "accept", "accept-language", "user-agent", "authorization", "x-guikesong-sync" -> setRequestProperty(k, v)
                        else -> {}
                    }
                }
                setRequestProperty("Host", hostHeader)
                if (session.headers["origin"] != null) setRequestProperty("Origin", origin)
                setRequestProperty("Accept-Encoding", "identity")
            }
        } catch (e: Exception) {
            return backendDown("无法连接后端")
        }

        return try {
            val hasBody = session.method == Method.POST || session.method == Method.PUT || session.method == Method.PATCH
            if (hasBody) {
                val length = session.headers["content-length"]?.toLongOrNull() ?: 0L
                conn.doOutput = true
                if (length > 0) {
                    // 流式转发：不整块读进内存，大图 POST 不会被截断或撑爆堆
                    conn.setFixedLengthStreamingMode(length)
                    conn.outputStream.use { out ->
                        val buf = ByteArray(64 * 1024)
                        var left = length
                        val input = session.inputStream
                        while (left > 0) {
                            val n = input.read(buf, 0, minOf(buf.size.toLong(), left).toInt())
                            if (n < 0) throw IOException("请求体提前结束")
                            out.write(buf, 0, n)
                            left -= n
                        }
                    }
                } else {
                    conn.setFixedLengthStreamingMode(0)
                    conn.outputStream.close()
                }
            }
            val code = conn.responseCode
            val stream = (if (code >= 400) conn.errorStream else conn.inputStream) ?: ByteArrayInputStream(ByteArray(0))
            val contentType = conn.contentType ?: "application/octet-stream"
            val declared = conn.getHeaderField("Content-Length")?.toLongOrNull()
            val body = ClosingStream(stream, conn)
            val response = if (declared != null) {
                newFixedLengthResponse(statusFor(code), contentType, body, declared)
            } else {
                newChunkedResponse(statusFor(code), contentType, body)
            }
            // NanoHTTPD 的 addHeader 对同名头是覆盖。后端每条路由只发一条 Set-Cookie，够用；
            // 若后端将来同时下发多条，这里只会保留最后一条。
            conn.headerFields["Set-Cookie"]?.forEach { response.addHeader("Set-Cookie", it) }
            response.addHeader("Cache-Control", "no-store")
            securityHeaders(response)
            response
        } catch (e: IOException) {
            conn.disconnect()
            Log.w(TAG, "backend unreachable: ${e.javaClass.simpleName} ${e.message}")
            backendDown("后端不可达：${e.message ?: e.javaClass.simpleName}")
        } catch (e: Exception) {
            conn.disconnect()
            Log.e(TAG, "proxy failed", e)
            backendDown("转发失败")
        }
    }

    private fun backendDown(message: String): Response {
        val safe = message.replace("\\", "\\\\").replace("\"", "\\\"")
        val json = "{\"ok\":false,\"error\":{\"code\":\"backend_unreachable\",\"message\":\"$safe\"}}"
        val r = newFixedLengthResponse(Response.Status.lookup(502) ?: Response.Status.INTERNAL_ERROR, "application/json; charset=utf-8", json)
        r.addHeader("Cache-Control", "no-store")
        securityHeaders(r)
        return r
    }

    private fun statusFor(code: Int): Response.IStatus = Response.Status.lookup(code) ?: object : Response.IStatus {
        override fun getDescription() = "$code"
        override fun getRequestStatus() = code
    }

    private class ClosingStream(input: InputStream, private val conn: HttpURLConnection) : FilterInputStream(input) {
        override fun close() {
            try { super.close() } finally { conn.disconnect() }
        }
    }

    companion object {
        private const val TAG = "LocalServer"
        const val CSP = "default-src 'self'; " +
            "img-src 'self' data: blob: https:; " +
            "media-src 'self' data: blob:; " +
            "style-src 'self' 'unsafe-inline'; " +
            "script-src 'self' 'unsafe-inline'; " +
            "font-src 'self' data:; " +
            "connect-src 'self' blob: https://geocoding-api.open-meteo.com https://api.open-meteo.com; " +
            "worker-src 'self' blob:; " +
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"
    }
}
