package com.guikesong.app.data.net

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** 服务端返回非 2xx 时抛出；message 优先取服务端的中文错误文案。 */
class ApiException(val status: Int, message: String) : Exception(message)

/**
 * 极薄的 JSON 客户端：只依赖 JDK 的 HttpURLConnection，不引入 Retrofit/OkHttp。
 *
 * 目标服务就是仓库里的 `web/server.py`（静态 + /api/ai 代理 + /api/sync），
 * 因此路径与 Web 版完全一致，Android 不需要另写一套业务逻辑。
 */
object ServerApi {

    suspend fun get(base: String, path: String, timeoutMs: Int = 15_000): JSONObject =
        withContext(Dispatchers.IO) { request(base, path, "GET", null, timeoutMs) }

    suspend fun post(base: String, path: String, body: JSONObject, timeoutMs: Int = 120_000): JSONObject =
        withContext(Dispatchers.IO) { request(base, path, "POST", body.toString(), timeoutMs) }

    private fun request(base: String, path: String, method: String, body: String?, timeoutMs: Int): JSONObject {
        val url = URL(base.trimEnd('/') + path)
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 8_000
            readTimeout = timeoutMs
            setRequestProperty("Accept", "application/json")
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }
        try {
            if (body != null) {
                conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val json = if (text.isBlank()) JSONObject() else JSONObject(text)
            if (code !in 200..299) {
                throw ApiException(code, messageOf(json, code))
            }
            if (!json.optBoolean("ok", true)) {
                throw ApiException(code, messageOf(json, code))
            }
            return json
        } finally {
            conn.disconnect()
        }
    }

    private fun messageOf(json: JSONObject, code: Int): String {
        val error = json.optJSONObject("error")
        if (error != null) {
            val message = error.optString("message")
            if (message.isNotBlank()) return message
        }
        val raw = json.optString("error")
        if (raw.isNotBlank()) return raw
        return "服务返回 HTTP $code"
    }
}
