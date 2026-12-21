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
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

private const val ORIGIN = "https://usenomino.vercel.app"
private const val API_BASE = "$ORIGIN/api"
private const val ARC_USDC_ADDRESS = "0x3600000000000000000000000000000000000000"
const val ARC_CALL_ESCROW_ADDRESS = "0x5393128dccfd8f22bd252c3de1e0cd5af63a2555"

private val ARC_RPC_URLS = listOf(
    "https://rpc.testnet.arc.io",
    "https://rpc.blockdaemon.testnet.arc.io",
    "https://rpc.drpc.testnet.arc.io",
    "https://rpc.quicknode.testnet.arc.io",
)
private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()

class ApiException(val statusCode: Int, val code: String, message: String) : IOException(message)

/**
 * Persists the __Host-sid session cookie across app restarts in app-private SharedPreferences.
 */
class PersistentSessionCookieJar(context: Context) : CookieJar {
    private val prefs = context.getSharedPreferences("nomino_session_cookies", Context.MODE_PRIVATE)
    private val lock = Any()

    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        if (!url.isHttps || url.host != "usenomino.vercel.app") return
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
        if (!url.isHttps || url.host != "usenomino.vercel.app") return emptyList()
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

    private val rpcClient = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .writeTimeout(8, TimeUnit.SECONDS)
        .build()

    fun hasStoredSession(): Boolean = cookieJar.hasSession()

    internal suspend fun requestJson(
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

        val call = client.newCall(builder.build())
        if (path.startsWith("/web/signal/") || path == "/web/android-push") call.timeout().timeout(6, TimeUnit.SECONDS)
        call.execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                val errCode = runCatching { JSONObject(text).optString("error", "request-failed") }
                    .getOrDefault("request-failed")
                throw ApiException(res.code, errCode, friendlyError(errCode, res.code))
            }
            text
        }
    }

    suspend fun exchangeNativeCode(code: String): String? {
        val obj = JSONObject(requestJson("/auth/native-exchange", "POST", JSONObject().put("code", code)))
        return obj.optString("refreshToken").takeIf { it.isNotBlank() && it != "null" }
    }

    suspend fun refreshNativeSession(refreshToken: String) {
        requestJson("/auth/native-refresh", "POST", JSONObject().put("refreshToken", refreshToken))
    }

    suspend fun revokeNativeRefresh(refreshToken: String) {
        runCatching {
            requestJson("/auth/native-revoke", "POST", JSONObject().put("refreshToken", refreshToken))
        }
    }

    suspend fun getAccount(): NominoAccount {
        val obj = JSONObject(requestJson("/web/account"))
        return NominoAccount(
            nominoId = obj.optString("nominoId"),
            handle = obj.optString("handle").takeIf { it.isNotBlank() && it != "null" },
            displayName = obj.optString("displayName").takeIf { it.isNotBlank() && it != "null" },
            avatarUrl = obj.optString("avatarUrl").takeIf { it.isNotBlank() && it != "null" },
            ratePerSecond = obj.optString("ratePerSecond").takeIf { it.isNotBlank() && it != "null" },
            rateConfirmed = obj.optBoolean("rateConfirmed", true),
            address = obj.optString("address").takeIf { it.isNotBlank() && it != "null" },
            email = obj.optString("email").takeIf { it.isNotBlank() && it != "null" },
        )
    }

    suspend fun checkUsername(username: String): UsernameCheck {
        val encoded = URLEncoder.encode(username, "UTF-8")
        val obj = JSONObject(requestJson("/usernames/$encoded"))
        return UsernameCheck(
            available = obj.optBoolean("available", false),
            reason = obj.optString("reason").takeIf { it.isNotBlank() && it != "null" },
        )
    }

    suspend fun claimUsername(username: String) {
        requestJson("/me/username", "PUT", JSONObject().put("username", username))
    }

    suspend fun linkWallet(address: String) {
        requestJson("/me/wallet", "PUT", JSONObject().put("address", address))
    }

    suspend fun uploadAvatar(avatarDataUrl: String?) {
        val payload = JSONObject().put("avatarUrl", avatarDataUrl ?: JSONObject.NULL)
        requestJson("/web/avatar", "PUT", payload)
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
                            avatarUrl = item.optString("avatarUrl").takeIf { it.isNotBlank() && it != "null" },
                            online = item.optBoolean("online", false),
                        ),
                    )
                }
            }
        }
    }

    suspend fun updateContact(target: String, remove: Boolean = false) {
        val clean = target.trim().replace("·", "").replace(" ", "")
        val payload = JSONObject().put("target", clean)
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
                        peerDisplayName = item.optString("peerDisplayName").takeIf { it.isNotBlank() && it != "null" },
                        peerAvatarUrl = item.optString("peerAvatarUrl").takeIf { it.isNotBlank() && it != "null" },
                        direction = item.optString("direction", "outgoing"),
                        reason = item.optString("reason", "completed"),
                        seconds = item.optInt("seconds", 0),
                        amount = item.optString("amount", "0"),
                    ),
                )
            }
        }
    }

    /**
     * Checks live Supabase Postgres directory for any @handle, plain username, or 12-char Nomino ID.
     */
    suspend fun lookupUser(target: String): UserLookupResult {
        val clean = target.trim().replace("·", "").replace(" ", "")
        val encoded = URLEncoder.encode(clean, "UTF-8")
        val obj = JSONObject(requestJson("/web/lookup/$encoded"))
        if (!obj.optBoolean("exists", false)) {
            return UserLookupResult(exists = false)
        }
        return UserLookupResult(
            exists = true,
            isSelf = obj.optBoolean("isSelf", false),
            nominoId = obj.optString("nominoId").takeIf { it.isNotBlank() && it != "null" },
            handle = obj.optString("handle").takeIf { it.isNotBlank() && it != "null" },
            displayName = obj.optString("displayName").takeIf { it.isNotBlank() && it != "null" },
            avatarUrl = obj.optString("avatarUrl").takeIf { it.isNotBlank() && it != "null" },
            ratePerSecond = obj.optString("ratePerSecond", "1"),
            isDefault = obj.optBoolean("isDefault", true),
            isContact = obj.optBoolean("isContact", false),
            online = obj.optBoolean("online", false),
        )
    }

    suspend fun registerPush(device: String, token: String?) {
        requestJson("/web/android-push", "PUT", JSONObject().put("device", device).put("token", token ?: JSONObject.NULL))
    }

    suspend fun inviteDeadline(id: String): Long {
        val response = JSONObject(requestJson("/web/signal/invite/$id"))
        return if (response.optBoolean("ringing")) response.optLong("expiresAt") else 0L
    }

    suspend fun signalPoll(device: String, after: Long): SignalPollResponse {
        val encodedDev = URLEncoder.encode(device, "UTF-8")
        val obj = JSONObject(requestJson("/web/signal/poll?device=$encodedDev&after=$after"))
        val arr = obj.optJSONArray("packets") ?: JSONArray()
        val packets = buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { add(it) }
            }
        }
        return SignalPollResponse(
            lastId = obj.optLong("lastId", after),
            packets = packets,
        )
    }

    suspend fun signalSend(device: String, message: JSONObject): List<JSONObject> {
        val payload = JSONObject()
            .put("device", device)
            .put("message", message)
        val obj = JSONObject(requestJson("/web/signal/send", "POST", payload))
        val arr = obj.optJSONArray("packets") ?: JSONArray()
        return buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { add(it) }
            }
        }
    }

    suspend fun logout() {
        runCatching { requestJson("/auth/logout", "POST") }
        cookieJar.clear()
    }

    /**
     * Reads ERC-20 Arc Testnet USDC balance with 4-node automatic RPC failover.
     */
    suspend fun getArcUsdcBalance(address: String): Double? = withContext(Dispatchers.IO) {
        val clean = address.removePrefix("0x").removePrefix("0X").lowercase()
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
            .toString()

        for (rpcUrl in ARC_RPC_URLS) {
            val result = runCatching {
                val req = Request.Builder()
                    .url(rpcUrl)
                    .header("Accept", "application/json")
                    .post(rpcBody.toRequestBody(JSON_MEDIA))
                    .build()
                rpcClient.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) return@use null
                    val body = JSONObject(res.body?.string().orEmpty())
                    if (body.has("error")) return@use null
                    val hex = body.optString("result", "")
                    if (!hex.startsWith("0x")) return@use null
                    val stripped = hex.removePrefix("0x").ifBlank { "0" }
                    val raw = BigInteger(stripped, 16)
                    raw.toDouble() / 1_000_000.0
                }
            }.getOrNull()
            if (result != null) return@withContext result
        }
        null
    }

    /**
     * Reads USDC allowance approved to the Arc CallEscrow contract (used alongside active call lock).
     */
    suspend fun getEscrowAllowanceUsdc(ownerAddress: String): Double? = withContext(Dispatchers.IO) {
        val ownerClean = ownerAddress.removePrefix("0x").removePrefix("0X").lowercase()
        val spenderClean = ARC_CALL_ESCROW_ADDRESS.removePrefix("0x").lowercase()
        if (ownerClean.length != 40) return@withContext null
        // allowance(address owner, address spender) = 0xdd62ed3e
        val callData = "0xdd62ed3e" + ownerClean.padStart(64, '0') + spenderClean.padStart(64, '0')
        val rpcBody = JSONObject()
            .put("jsonrpc", "2.0")
            .put("id", 2)
            .put("method", "eth_call")
            .put(
                "params",
                JSONArray()
                    .put(JSONObject().put("to", ARC_USDC_ADDRESS).put("data", callData))
                    .put("latest"),
            )
            .toString()

        for (rpcUrl in ARC_RPC_URLS) {
            val result = runCatching {
                val req = Request.Builder()
                    .url(rpcUrl)
                    .post(rpcBody.toRequestBody(JSON_MEDIA))
                    .build()
                rpcClient.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) return@use null
                    val body = JSONObject(res.body?.string().orEmpty())
                    if (body.has("error")) return@use null
                    val hex = body.optString("result", "")
                    if (!hex.startsWith("0x")) return@use null
                    val raw = BigInteger(hex.removePrefix("0x").ifBlank { "0" }, 16)
                    // Cap huge infinite approvals cleanly for display
                    if (raw > BigInteger.valueOf(1_000_000_000_000L)) 0.0 else raw.toDouble() / 1_000_000.0
                }
            }.getOrNull()
            if (result != null) return@withContext result
        }
        null
    }

    private fun friendlyError(code: String, status: Int): String = when (code) {
        "username-taken" -> "That username is already taken."
        "reserved-username" -> "That username is reserved. Try another."
        "invalid-username" -> "Use 3–20 lowercase letters, numbers, or underscores."
        "invalid-target" -> "Enter a valid @username or 12-digit Nomino ID."
        "user-not-found" -> "User not available on Nomino."
        "self-contact" -> "You cannot add your own account."
        "invalid-code" -> "Sign-in code expired. Please sign in again."
        "invalid-address" -> "Wallet address format is invalid."
        "invalid-avatar" -> "Profile photo is too large. Choose another image."
        "rate-limited" -> "Too many requests. Wait a moment and try again."
        "unauthorized" -> "Your session expired. Sign in again."
        else -> if (status >= 500) "Nomino server is temporarily busy." else "Request failed ($code)."
    }
}
