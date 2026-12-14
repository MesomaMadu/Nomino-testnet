package io.nomino.app.audio

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import io.nomino.app.MainActivity
import io.nomino.app.R

/**
 * High-priority incoming call notification & native device ringtone controller.
 * Uses the user's configured default Android ringtone (RingtoneManager.TYPE_RINGTONE),
 * IMPORTANCE_HIGH / CATEGORY_CALL full-screen alert, and battery-optimization exemption helpers
 * so incoming calls ring reliably even when Nomino is in the background.
 */
class IncomingCallNotifier(private val context: Context) {
    private val appContext = context.applicationContext
    private val notificationManager =
        appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    @Volatile
    private var activeRingtone: Ringtone? = null

    @Volatile
    private var ringingCallId: String? = null

    init {
        ensureChannels()
    }

    fun ensureChannels() {
        // Delete legacy channels that previously cached a notification ringtone so OS never plays a duplicate sound
        runCatching { notificationManager.deleteNotificationChannel("nomino_incoming_calls") }
        runCatching { notificationManager.deleteNotificationChannel("nomino_incoming_calls_v2") }

        val incomingChannel = NotificationChannel(
            CHANNEL_INCOMING_CALLS,
            "Incoming Calls",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "High-priority visual alerts for incoming Nomino calls (ringtone is played exclusively by the app)"
            setSound(null, null)
            enableVibration(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setBypassDnd(true)
        }
        notificationManager.createNotificationChannel(incomingChannel)
    }

    fun startRinging(callId: String, callerLabel: String, callerIdFormatted: String) {
        if (ringingCallId == callId) return
        stopRinging()
        ringingCallId = callId

        // 1. Play user's own system default ringtone
        runCatching {
            val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
            val ringtone = RingtoneManager.getRingtone(appContext, uri)
            if (ringtone != null) {
                ringtone.audioAttributes = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    ringtone.isLooping = true
                }
                ringtone.play()
                activeRingtone = ringtone
            }
        }

        // 2. Post HIGH-PRIORITY incoming call notification with full-screen intent
        if (!hasNotificationPermission(appContext)) return
        runCatching {
            ensureChannels()
            val launchIntent = Intent(appContext, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("incoming_call_id", callId)
            }
            val fullScreenPi = PendingIntent.getActivity(
                appContext,
                NOTIFICATION_ID_INCOMING,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val notification = NotificationCompat.Builder(appContext, CHANNEL_INCOMING_CALLS)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("Incoming call")
                .setContentText("$callerLabel · $callerIdFormatted")
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setSilent(true)
                .setSound(null)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(fullScreenPi)
                .setFullScreenIntent(fullScreenPi, true)
                .build()
            notificationManager.notify(NOTIFICATION_ID_INCOMING, notification)
        }
    }

    fun stopRinging() {
        ringingCallId = null
        val r = activeRingtone
        activeRingtone = null
        runCatching { r?.stop() }
        runCatching { notificationManager.cancel(NOTIFICATION_ID_INCOMING) }
    }

    companion object {
        const val CHANNEL_INCOMING_CALLS = "nomino_incoming_calls_silent_v3"
        const val NOTIFICATION_ID_INCOMING = 4401

        fun isBatteryOptimizationIgnored(context: Context): Boolean {
            val pm = context.applicationContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
            return pm?.isIgnoringBatteryOptimizations(context.packageName) ?: false
        }

        fun hasNotificationPermission(context: Context): Boolean {
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.POST_NOTIFICATIONS,
                ) == PackageManager.PERMISSION_GRANTED
            } else {
                true
            }
        }

        @SuppressLint("BatteryLife")
        fun buildBatteryOptimizationIntent(context: Context): Intent {
            return Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${context.packageName}")
            }
        }
    }
}
