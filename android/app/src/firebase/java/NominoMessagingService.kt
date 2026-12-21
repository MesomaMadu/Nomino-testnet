package io.nomino.app.audio

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import io.nomino.app.data.NominoApi
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.suspendCancellableCoroutine
import org.json.JSONObject
import java.util.UUID
import kotlin.coroutines.resume

object PushRegistration {
    suspend fun bind(api: NominoApi, device: String) {
        val token = suspendCancellableCoroutine<String?> { continuation ->
            FirebaseMessaging.getInstance().token.addOnCompleteListener {
                if (continuation.isActive) continuation.resume(if (it.isSuccessful) it.result else null)
            }
        }
        if (token != null) api.registerPush(device, token)
    }
}

class NominoMessagingService : FirebaseMessagingService() {
    private fun device() = getSharedPreferences("nomino_app_state", Context.MODE_PRIVATE).getString("device_id", null)

    override fun onNewToken(token: String) {
        val id = device() ?: return
        val api = NominoApi(applicationContext)
        if (api.hasStoredSession()) runCatching { runBlocking { api.registerPush(id, token) } }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val id = message.data["callId"] ?: return
        if (runCatching { UUID.fromString(id).toString() }.getOrNull() != id) return
        val notifier = IncomingCallNotifier.shared(applicationContext)
        val main = Handler(Looper.getMainLooper())
        if (message.data["action"] == "cancel") {
            main.post { notifier.cancelInvitation(id) }
            return
        }
        if (message.data["action"] != "invite") return
        val expires = message.data["expiresAt"]?.toLongOrNull() ?: return
        val device = device() ?: return
        val api = NominoApi(applicationContext)
        if (!api.hasStoredSession() || expires <= System.currentTimeMillis()) return
        runCatching {
            runBlocking {
                val deadline = minOf(expires, api.inviteDeadline(id))
                if (deadline <= System.currentTimeMillis()) return@runBlocking
                main.post { notifier.startRinging(id, "Nomino", "", deadline) }
                api.signalSend(device, JSONObject().put("t", "call:delivered").put("callId", id))
            }
        }
    }
}
