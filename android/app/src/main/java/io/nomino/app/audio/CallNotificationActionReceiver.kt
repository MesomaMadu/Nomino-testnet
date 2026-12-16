package io.nomino.app.audio

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

data class CallNotificationAction(
    val action: String,
    val callId: String,
)

/**
 * In-process synchronous event bus keeping the Android notification panel buttons
 * (Answer / Decline / End / Open) 100% in sync with NominoViewModel and MainActivity.
 */
object CallNotificationBridge {
    private val _actions = MutableSharedFlow<CallNotificationAction>(extraBufferCapacity = 8)
    val actions: SharedFlow<CallNotificationAction> = _actions.asSharedFlow()

    @Volatile
    var pendingAction: CallNotificationAction? = null

    fun dispatch(action: String, callId: String) {
        val event = CallNotificationAction(action = action, callId = callId)
        pendingAction = event
        _actions.tryEmit(event)
    }

    fun consumePending(): CallNotificationAction? {
        val event = pendingAction
        pendingAction = null
        return event
    }
}

/**
 * Handles Decline and Hang-Up taps directly from the Android notification shade or lock screen
 * without forcing the app UI to open.
 */
class CallNotificationActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val callId = intent.getStringExtra(IncomingCallNotifier.EXTRA_CALL_ID).orEmpty()
        when (action) {
            IncomingCallNotifier.ACTION_DECLINE_CALL,
            IncomingCallNotifier.ACTION_END_CALL,
            IncomingCallNotifier.ACTION_ANSWER_CALL,
            -> {
                CallNotificationBridge.dispatch(action, callId)
            }
        }
    }
}
