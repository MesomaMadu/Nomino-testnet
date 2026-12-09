package io.nomino.app.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.math.BigInteger
import java.util.concurrent.TimeUnit

private const val ORIGIN = "https://usenomino.vercel.app"
private const val API_BASE = "$ORIGIN/api"
private const val ARC_RPC_URL = "https://rpc.testnet.arc.network"
private const val ARC_USDC_ADDRESS = "0x3600000000000000000000000000000000000000"
private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()

class ApiException(val statusCode: Int, val code: String, message: String) : IOException(message)

/**
 * Persists the __Host-sid session cookie across app restarts in app-private SharedPreferences.
 */
class PersistentSessionCookieJar(context: Context) : CookieJar {
    private val prefs = context.getSharedPreferences("nomino_session_cookies", Context.MODE_PRIVATE)
    private val lock = Any()

    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        synchronized(lock) {
            val editor = prefs.edit()
            for (cookie in cookies) {
                if (cookie.name == "__Host-sid") {
                    if (cookie.value.isBlank() || cookie.expiresAt <= System.currentTimeMillis()) {
                        editor.remove("__Host-sid")
                    } else {
                        editor.putString("__Host-sid", cookie.value)
                    }
                }
            }
            editor.apply()
        }
    }

    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        if (!url.host.endsWith("vercel.app")) return emptyList()
        val value = synchronized(lock) { prefs.getString("__Host-sid", null) } ?: return emptyList()
        if (value.isBlank()) return emptyList()
        return listOf(
            Cookie.Builder()
                .name("__Host-sid")
                .value(value)
                .hostOnlyDomain(url.host)
                .path("/")
                .secure()
                .httpOnly()
                .build(),
        )
    }

    fun clear() {
        synchronized(lock) {
            prefs.edit().remove("__Host-sid").apply()
        }
    }

    fun hasSession(): Boolean = synchronized(lock) {
        !prefs.getString("__Host-sid", null).isNullOrBlank()
    }
}

class NominoApi(context: Context) {
    private val cookieJar = PersistentSessionCookieJar(context.applicationContext)
    private val client = OkHttpClient.Builder()
        .cookieJar(cookieJar)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()

    fun hasStoredSession(): Boolean = cookieJar.hasSession()

    private suspend fun requestJson(
        path: String,
        method: String = "GET",
        body: JSONObject? = null,
    ): String = withContext(Dispatchers.IO) {
        val builder = Request.Builder()
            .url("$API_BASE$path")
            .header("Origin", ORIGIN)
            .header("Accept", "application/json")
        if (method != "GET") {
            val payload = (body ?: JSONObject()).toString().toRequestBody(JSON_MEDIA)
            builder.method(method, payload)
        } else {
            builder.get()
        }

        client.newCall(builder.build()).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                val errCode = runCatching { JSONObject(text).optString("error", "request-failed") }
                    .getOrDefault("request-failed")
                throw ApiException(res.code, errCode, friendlyError(errCode, res.code))
            }
            text
        }
    }

    suspend fun exchangeNativeCode(code: String) {
        requestJson("/auth/native-exchange", "POST", JSONObject().put("code", code))
    }

    suspend fun getAccount(): NominoAccount {
        val obj = JSONObject(requestJson("/web/account"))
        return NominoAccount(
            nominoId = obj.optString("nominoId"),
            handle = obj.optString("handle").takeIf { it.isNotBlank() && it != "null" },
            displayName = obj.optString("displayName").takeIf { it.isNotBlank() && it != "null" },
            ratePerSecond = obj.optString("ratePerSecond").takeIf { it.isNotBlank() && it != "null" },
            rateConfirmed = obj.optBoolean("rateConfirmed", false),
            address = obj.optString("address").takeIf { it.isNotBlank() && it != "null" },
        )
    }

    suspend fun checkUsername(username: String): UsernameCheck {
        val obj = JSONObject(requestJson("/usernames/$username"))
        return UsernameCheck(
            available = obj.optBoolean("available", false),
            reason = obj.optString("reason").takeIf { it.isNotBlank() && it != "null" },
        )
    }

    suspend fun claimUsername(username: String) {
        requestJson("/me/username", "PUT", JSONObject().put("username", username))
    }

    suspend fun saveProfile(handle: String, displayName: String, ratePerSecond: String?) {
        val payload = JSONObject()
            .put("handle", handle)
            .put("displayName", displayName)
            .put("ratePerSecond", ratePerSecond ?: JSONObject.NULL)
        requestJson("/web/account", "PUT", payload)
    }

    suspend fun getContacts(): List<NominoContact> {
        val arr = JSONArray(requestJson("/web/contacts"))
        return buildList {
            for (i in 0 until arr.length()) {
                val item = arr.getJSONObject(i)
                val id = item.optString("nominoId")
                if (id.isNotBlank()) {
                    add(
                        NominoContact(
                            nominoId = id,
                            handle = item.optString("handle").takeIf { it.isNotBlank() && it != "null" },
                            displayName = item.optString("displayName").takeIf { it.isNotBlank() && it != "null" },
                        ),
                    )
                }
            }
        }
    }

    suspend fun updateContact(target: String, remove: Boolean = false) {
        val payload = JSONObject().put("target", target)
        if (remove) payload.put("remove", true)
        requestJson("/web/contacts", "PUT", payload)
    }

    suspend fun getRecents(): List<NominoRecent> {
        val arr = JSONArray(requestJson("/web/recents"))
        return buildList {
            for (i in 0 until arr.length()) {
                val item = arr.getJSONObject(i)
                add(
                    NominoRecent(
                        id = item.optString("id"),
                        at = item.optString("at"),
                        peer = item.optString("peer"),
                        direction = item.optString("direction", "outgoing"),
                        reason = item.optString("reason", "completed"),
                        seconds = item.optInt("seconds", 0),
                        amount = item.optString("amount", "0"),
                    ),
                )
            }
        }
    }

    suspend fun lookupCreator(handle: String): CreatorPreview? {
        val clean = handle.trim().removePrefix("@").lowercase()
        if (clean.isBlank()) return null
        return try {
            val obj = JSONObject(requestJson("/web/creator/$clean"))
            CreatorPreview(
                handle = obj.optString("handle", clean),
                displayName = obj.optString("displayName").takeIf { it.isNotBlank() && it != "null" },
                ratePerSecond = obj.optString("ratePerSecond", "1"),
                isDefault = obj.optBoolean("isDefault", true),
            )
        } catch (e: ApiException) {
            if (e.statusCode == 404) null else throw e
        }
    }

    suspend fun logout() {
        runCatching { requestJson("/auth/logout", "POST") }
        cookieJar.clear()
    }

    suspend fun getArcUsdcBalance(address: String): Double? = withContext(Dispatchers.IO) {
        val clean = address.removePrefix("0x").lowercase()
        if (clean.length != 40) return@withContext null
        val callData = "0x70a08231" + clean.padStart(64, '0')
        val rpcBody = JSONObject()
            .put("jsonrpc", "2.0")
            .put("id", 1)
            .put("method", "eth_call")
            .put(
                "params",
                JSONArray()
                    .put(JSONObject().put("to", ARC_USDC_ADDRESS).put("data", callData))
                    .put("latest"),
            )
        val req = Request.Builder()
            .url(ARC_RPC_URL)
            .post(rpcBody.toString().toRequestBody(JSON_MEDIA))
            .build()
        runCatching {
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@use null
                val hex = JSONObject(res.body?.string().orEmpty()).optString("result", "")
                if (!hex.startsWith("0x") || hex.length <= 2) return@use 0.0
                val raw = BigInteger(hex.removePrefix("0x"), 16)
                raw.toDouble() / 1_000_000.0
            }
        }.getOrNull()
    }

    private fun friendlyError(code: String, status: Int): String = when (code) {
        "username-taken" -> "That username is already taken."
        "reserved-username" -> "That username is reserved. Try another."
        "invalid-username" -> "Use 3–20 lowercase letters, numbers, or underscores."
        "invalid-target" -> "Enter a valid @handle or 12-character Nomino ID."
        "invalid-code" -> "Sign-in code expired. Please sign in again."
        "rate-limited" -> "Too many requests. Wait a moment and try again."
        "unauthorized" -> "Your session expired. Sign in again."
        else -> if (status >= 500) "Nomino server is temporarily busy." else "Request failed ($code)."
    }
}
