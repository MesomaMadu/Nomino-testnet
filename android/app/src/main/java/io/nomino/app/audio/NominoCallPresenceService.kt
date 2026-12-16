package io.nomino.app.audio

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import io.nomino.app.MainActivity
import io.nomino.app.R

/**
 * Lightweight foreground keep-alive service (remoteMessaging type on Android 14+)
 * so incoming Nomino calls ring and surface heads-up CallStyle notifications
 * immediately even when the user is in another app or the phone is locked.
 */
class NominoCallPresenceService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        ensureChannel()
        val notification = buildPresenceNotification()
        val started = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    NOTIFICATION_ID_PRESENCE,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING,
                )
            } else {
                startForeground(NOTIFICATION_ID_PRESENCE, notification)
            }
        }.isSuccess

        if (!started) {
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onDestroy() {
        runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
        super.onDestroy()
    }

    private fun ensureChannel() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_PRESENCE,
            "Background Call Availability",
            NotificationManager.IMPORTANCE_MIN,
        ).apply {
            description = "Keeps Nomino ready to receive incoming calls while you use other apps or when your screen is locked"
            setSound(null, null)
            enableVibration(false)
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_SECRET
        }
        nm.createNotificationChannel(channel)
    }

    private fun buildPresenceNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val openPi = PendingIntent.getActivity(
            this,
            REQ_OPEN_PRESENCE,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_PRESENCE)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Nomino")
            .setContentText("Ready for incoming voice calls")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_SECRET)
            .setSilent(true)
            .setOngoing(true)
            .setShowWhen(false)
            .setContentIntent(openPi)
            .build()
    }

    companion object {
        const val CHANNEL_PRESENCE = "nomino_call_presence_v1"
        const val NOTIFICATION_ID_PRESENCE = 4400
        private const val REQ_OPEN_PRESENCE = 4409
        private const val ACTION_START = "io.nomino.app.action.START_PRESENCE"
        private const val ACTION_STOP = "io.nomino.app.action.STOP_PRESENCE"

        fun start(context: Context) {
            if (!IncomingCallNotifier.hasNotificationPermission(context)) return
            val intent = Intent(context.applicationContext, NominoCallPresenceService::class.java).apply {
                action = ACTION_START
            }
            runCatching {
                ContextCompat.startForegroundService(context.applicationContext, intent)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context.applicationContext, NominoCallPresenceService::class.java).apply {
                action = ACTION_STOP
            }
            runCatching {
                context.applicationContext.stopService(intent)
            }
        }
    }
}
