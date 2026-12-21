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
import androidx.core.app.Person
import androidx.core.content.ContextCompat
import io.nomino.app.MainActivity
import io.nomino.app.R

/**
 * Synchronized native Android CallStyle notification & device ringtone controller.
 *
 * - Incoming call: High-priority lock-screen & heads-up CallStyle notification with native
 *   Answer (opens app directly into priority Caller UI and picks up) and Decline (hangs up
 *   directly from notification panel without opening app) buttons.
 * - Ongoing / Active call: Updates the same notification ID into a live CallStyle.forOngoingCall
 *   notification with synchronized timer and Hang Up button so both panel and app stay 100% in sync.
 * - Ringtone is played exclusively by the app via RingtoneManager.TYPE_RINGTONE while the
 *   notification channel itself stays strictly silent (zero duplicate ringtone conflict).
 */
class IncomingCallNotifier(private val context: Context) {
    private val appContext = context.applicationContext
    private val notificationManager =
        appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    @Volatile
    private var activeRingtone: Ringtone? = null

    @Volatile
    private var ringingCallId: String? = null

    @Volatile
    private var ongoingCallKey: String? = null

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
            description = "High-priority lock-screen and heads-up call notifications (ringtone is played exclusively by Nomino)"
            setSound(null, null)
            enableVibration(false)
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE

        }
        notificationManager.createNotificationChannel(incomingChannel)

        val ongoingChannel = NotificationChannel(
            CHANNEL_ONGOING_CALLS,
            "Ongoing Calls",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Live status bar notification while you are on a Nomino call"
            setSound(null, null)
            enableVibration(false)
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        }
        notificationManager.createNotificationChannel(ongoingChannel)
    }

    fun startRinging(callId: String, callerLabel: String, callerIdFormatted: String, expiresAt: Long) {
        val remaining = expiresAt - System.currentTimeMillis()
        if (remaining <= 0) return
        if (ringingCallId == callId) return
        stopRingtoneOnly()
        ongoingCallKey = null
        ringingCallId = callId
        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
            if (ringingCallId == callId) stopRinging()
        }, remaining)

        // 1. Play user's own system default ringtone exclusively from the app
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

        // 2. Post synchronized HIGH-PRIORITY CallStyle incoming notification (lock screen + heads-up)
        if (!hasNotificationPermission(appContext)) return
        runCatching {
            ensureChannels()
            val openCallPi = buildActivityPendingIntent(
                action = ACTION_OPEN_CALL,
                callId = callId,
                requestCode = REQ_OPEN_CALL,
            )
            val answerCallPi = buildActivityPendingIntent(
                action = ACTION_ANSWER_CALL,
                callId = callId,
                requestCode = REQ_ANSWER_CALL,
            )
            val declineCallPi = buildBroadcastPendingIntent(
                action = ACTION_DECLINE_CALL,
                callId = callId,
                requestCode = REQ_DECLINE_CALL,
            )

            val callerPerson = Person.Builder()
                .setName(callerLabel.ifBlank { "Nomino Caller" })
                .setImportant(true)
                .build()

            val callStyle = NotificationCompat.CallStyle.forIncomingCall(
                callerPerson,
                declineCallPi,
                answerCallPi,
            )

            val notification = NotificationCompat.Builder(appContext, CHANNEL_INCOMING_CALLS)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(callerLabel.ifBlank { "Incoming call" })
                .setContentText("Incoming Nomino call · $callerIdFormatted")
                .setSubText("Nomino Voice")
                .setStyle(callStyle)
                .addPerson(callerPerson)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setSilent(true)
                .setSound(null)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(openCallPi)
                .setTimeoutAfter(remaining)
                .setFullScreenIntent(openCallPi, true)
                .build()
            notificationManager.notify(NOTIFICATION_ID_CALL, notification)
            NominoCallPresenceService.start(appContext, NOTIFICATION_ID_CALL, notification, false)
        }
    }

    /**
     * Updates the call notification into an ongoing CallStyle notification with live timer
     * and Hang Up action so the notification shade stays 100% synced with the in-app call.
     */
    fun showOngoingCall(
        callId: String,
        peerLabel: String,
        phaseLabel: String,
        startedAtMs: Long?,
    ) {
        stopRingtoneOnly()
        ringingCallId = null
        val key = "$callId:$phaseLabel:${startedAtMs != null}"
        if (ongoingCallKey == key) return
        ongoingCallKey = key

        if (!hasNotificationPermission(appContext)) return
        runCatching {
            ensureChannels()
            val openCallPi = buildActivityPendingIntent(
                action = ACTION_OPEN_CALL,
                callId = callId,
                requestCode = REQ_OPEN_CALL,
            )
            val hangUpPi = buildBroadcastPendingIntent(
                action = ACTION_END_CALL,
                callId = callId,
                requestCode = REQ_END_CALL,
            )

            val peerPerson = Person.Builder()
                .setName(peerLabel.ifBlank { "Nomino Call" })
                .setImportant(true)
                .build()

            val callStyle = NotificationCompat.CallStyle.forOngoingCall(
                peerPerson,
                hangUpPi,
            )

            val builder = NotificationCompat.Builder(appContext, CHANNEL_ONGOING_CALLS)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(peerLabel.ifBlank { "Nomino Call" })
                .setContentText(phaseLabel)
                .setSubText("Nomino Voice")
                .setStyle(callStyle)
                .addPerson(peerPerson)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setSilent(true)
                .setSound(null)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(openCallPi)

            if (startedAtMs != null && startedAtMs > 0L) {
                builder.setWhen(startedAtMs)
                builder.setUsesChronometer(true)
                builder.setShowWhen(true)
            } else {
                builder.setShowWhen(false)
            }

            val notification = builder.build()
            notificationManager.notify(NOTIFICATION_ID_CALL, notification)
            NominoCallPresenceService.start(appContext, NOTIFICATION_ID_CALL, notification, startedAtMs != null)
        }
    }

    private fun stopRingtoneOnly() {
        val r = activeRingtone
        activeRingtone = null
        runCatching { r?.stop() }
    }

    fun missed(id: String) {
        if (!hasNotificationPermission(appContext)) return
        ensureChannels()
        val notification = NotificationCompat.Builder(appContext, CHANNEL_ONGOING_CALLS)
            .setSmallIcon(R.mipmap.ic_launcher).setContentTitle("Missed Nomino call")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setAutoCancel(true)
            .setContentIntent(buildActivityPendingIntent(ACTION_OPEN_CALL, id, REQ_OPEN_CALL)).build()
        notificationManager.notify("missed", id.hashCode(), notification)
    }

    fun cancelInvitation(id: String) {
        if (ringingCallId == id) stopRinging()
    }

    fun stopRinging() {
        appContext.getSharedPreferences("nomino_call_actions", Context.MODE_PRIVATE)
            .edit().remove("answer").apply()
        NominoCallPresenceService.stop(appContext)
        ringingCallId = null
        ongoingCallKey = null
        stopRingtoneOnly()
        runCatching { notificationManager.cancel(NOTIFICATION_ID_CALL) }
    }

    private fun buildActivityPendingIntent(
        action: String,
        callId: String,
        requestCode: Int,
    ): PendingIntent {
        val intent = Intent(appContext, MainActivity::class.java).apply {
            this.action = action
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_CALL_ID, callId)
            putExtra(EXTRA_CALL_ACTION, action)
            if (action == ACTION_ANSWER_CALL) {
                val nonce = java.util.UUID.randomUUID().toString()
                appContext.getSharedPreferences("nomino_call_actions", Context.MODE_PRIVATE)
                    .edit().putString("answer", "$callId/$nonce").apply()
                putExtra("answer_nonce", nonce)
            }
        }
        return PendingIntent.getActivity(
            appContext,
            requestCode xor callId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun buildBroadcastPendingIntent(
        action: String,
        callId: String,
        requestCode: Int,
    ): PendingIntent {
        val intent = Intent(appContext, CallNotificationActionReceiver::class.java).apply {
            this.action = action
            putExtra(EXTRA_CALL_ID, callId)
        }
        return PendingIntent.getBroadcast(
            appContext,
            requestCode xor callId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    companion object {
        fun consumeAnswer(context: Context, intent: Intent, id: String): Boolean {
            val nonce = intent.getStringExtra("answer_nonce") ?: return false
            val store = context.getSharedPreferences("nomino_call_actions", Context.MODE_PRIVATE)
            if (id.isBlank() || store.getString("answer", null) != "$id/$nonce") return false
            store.edit().remove("answer").apply()
            return true
        }

        private var instance: IncomingCallNotifier? = null
        @Synchronized fun shared(context: Context): IncomingCallNotifier =
            instance ?: IncomingCallNotifier(context.applicationContext).also { instance = it }

        const val CHANNEL_INCOMING_CALLS = "nomino_incoming_calls_silent_v3"
        const val CHANNEL_ONGOING_CALLS = "nomino_ongoing_calls_v1"
        const val NOTIFICATION_ID_CALL = 4401

        const val ACTION_OPEN_CALL = "io.nomino.app.action.OPEN_CALL"
        const val ACTION_ANSWER_CALL = "io.nomino.app.action.ANSWER_CALL"
        const val ACTION_DECLINE_CALL = "io.nomino.app.action.DECLINE_CALL"
        const val ACTION_END_CALL = "io.nomino.app.action.END_CALL"
        const val EXTRA_CALL_ID = "incoming_call_id"
        const val EXTRA_CALL_ACTION = "incoming_call_action"

        private const val REQ_OPEN_CALL = 4410
        private const val REQ_ANSWER_CALL = 4411
        private const val REQ_DECLINE_CALL = 4412
        private const val REQ_END_CALL = 4413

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
