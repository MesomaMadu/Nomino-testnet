package io.nomino.app.audio

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.content.ContextCompat

/** Only runs for an actual call. Never opens a microphone in response to a push. */
class NominoCallPresenceService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notification = intent?.getParcelableExtra("notification", Notification::class.java)
        if (notification == null) {
            stopSelf(startId)
            return START_NOT_STICKY
        }
        val phone = ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL
        val mic = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        val type = if (intent.getBooleanExtra("audio", false)) phone or mic else phone
        runCatching { startForeground(intent.getIntExtra("id", 4401), notification, type) }
            .recoverCatching { startForeground(intent.getIntExtra("id", 4401), notification, phone) }
            .onFailure { stopSelf(startId) }
        return START_NOT_STICKY
    }
    companion object {
        fun start(context: Context, id: Int, notification: Notification, audio: Boolean) {
            val intent = Intent(context, NominoCallPresenceService::class.java)
                .putExtra("id", id).putExtra("notification", notification).putExtra("audio", audio)
            runCatching { ContextCompat.startForegroundService(context, intent) }
        }
        fun stop(context: Context) {
            context.stopService(Intent(context, NominoCallPresenceService::class.java))
        }
    }
}
