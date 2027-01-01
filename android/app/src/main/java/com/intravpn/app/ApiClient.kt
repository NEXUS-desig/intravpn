package com.intravpn.app

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class ApiException(message: String, val status: Int = 0) : Exception(message)

/** 极简 HTTP 客户端：基于 HttpURLConnection + org.json，避免引入额外网络库。 */
object ApiClient {
    @Volatile
    var baseUrl: String = "http://10.0.2.2:8000"

    @Volatile
    var token: String? = null

    suspend fun request(method: String, path: String, body: JSONObject? = null): JSONObject =
        withContext(Dispatchers.IO) {
            val conn = URL(baseUrl.trimEnd('/') + "/api/v1" + path).openConnection() as HttpURLConnection
            try {
                conn.requestMethod = method
                conn.connectTimeout = 10_000
                conn.readTimeout = 15_000
                conn.setRequestProperty("Content-Type", "application/json")
                conn.setRequestProperty("Accept", "application/json")
                token?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
                if (body != null) {
                    conn.doOutput = true
                    conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
                val json = if (text.isNotBlank()) runCatching { JSONObject(text) }.getOrNull() ?: JSONObject() else JSONObject()
                if (code !in 200..299) {
                    val detail = json.opt("detail")
                    val msg = when {
                        detail is String && detail.isNotBlank() -> detail
                        detail != null && detail != JSONObject.NULL -> detail.toString()
                        code == 401 -> "登录已失效，请重新登录"
                        else -> "请求失败（$code）"
                    }
                    throw ApiException(msg, code)
                }
                json
            } catch (e: ApiException) {
                throw e
            } catch (e: Exception) {
                throw ApiException("无法连接服务器：${e.message ?: "网络异常"}")
            } finally {
                conn.disconnect()
            }
        }
}

/** 本地会话与设备密钥（SharedPreferences，仅本应用私有目录可读）。 */
object Session {
    private const val PREF = "intravpn"
    private lateinit var prefs: SharedPreferences

    fun init(context: Context) {
        if (::prefs.isInitialized) return
        prefs = context.applicationContext.getSharedPreferences(PREF, Context.MODE_PRIVATE)
        ApiClient.baseUrl = prefs.getString("server_url", "http://10.0.2.2:8000") ?: "http://10.0.2.2:8000"
        ApiClient.token = prefs.getString("token", null)
    }

    fun saveLogin(serverUrl: String, token: String, email: String, name: String) {
        val url = serverUrl.trimEnd('/')
        prefs.edit()
            .putString("server_url", url)
            .putString("token", token)
            .putString("email", email)
            .putString("name", name)
            .apply()
        ApiClient.baseUrl = url
        ApiClient.token = token
    }

    fun logout() {
        prefs.edit().remove("token").apply()
        ApiClient.token = null
    }

    val isLoggedIn: Boolean get() = !ApiClient.token.isNullOrBlank()
    val email: String get() = prefs.getString("email", "") ?: ""
    val name: String get() = prefs.getString("name", "") ?: ""
    val serverUrl: String get() = ApiClient.baseUrl

    fun privateKey(deviceId: String): String? = prefs.getString("sk_$deviceId", null)

    fun savePrivateKey(deviceId: String, key: String) {
        prefs.edit().putString("sk_$deviceId", key).apply()
    }

    fun deletePrivateKey(deviceId: String) {
        prefs.edit().remove("sk_$deviceId").apply()
    }

    var currentDeviceId: String
        get() = prefs.getString("current_device", "") ?: ""
        set(value) {
            prefs.edit().putString("current_device", value).apply()
        }

    var fullTunnel: Boolean
        get() = prefs.getBoolean("full_tunnel", false)
        set(value) {
            prefs.edit().putBoolean("full_tunnel", value).apply()
        }
}
