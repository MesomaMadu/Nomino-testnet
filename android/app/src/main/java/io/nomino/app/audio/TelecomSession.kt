package io.nomino.app.audio

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.OutcomeReceiver
import android.telecom.*
import java.util.function.Consumer

/** Platform transactional calls are available throughout the supported range (minSdk 34). */
class TelecomSession(private val context: Context, private val onAnswerRequest: () -> Unit,
    private val onHangup: () -> Unit, private val onAudioChange: (Boolean) -> Unit) {
    private val executor = context.mainExecutor
    private val telecom = context.getSystemService(TelecomManager::class.java)
    private var current: String? = null
    private var control: CallControl? = null
    private var endpoints = emptyList<CallEndpoint>()
    private var incoming = false
    private var active = false
    private var systemAnswered = false
    private var held = false
    private var muted = false
    val onHold get() = held
    val suspended get() = held || muted
    val managed get() = control != null
    private val result = object : OutcomeReceiver<Void?, CallException> {
        override fun onResult(value: Void?) = Unit
        override fun onError(error: CallException) = Unit
    }
    fun begin(id: String, label: String, inbound: Boolean) {
        if (current == id) return
        end()
        current = id
        incoming = inbound
        runCatching {
            val handle = PhoneAccountHandle(ComponentName(context, NominoCallPresenceService::class.java), "nomino")
            telecom.registerPhoneAccount(PhoneAccount.builder(handle, "Nomino")
                .setCapabilities(PhoneAccount.CAPABILITY_SUPPORTS_TRANSACTIONAL_OPERATIONS)
                .setSupportedUriSchemes(listOf("nomino")).build())
            val attrs = CallAttributes.Builder(handle,
                if (inbound) CallAttributes.DIRECTION_INCOMING else CallAttributes.DIRECTION_OUTGOING,
                label, Uri.fromParts("nomino", id, null))
                .setCallType(CallAttributes.AUDIO_CALL)
                .setCallCapabilities(CallAttributes.SUPPORTS_SET_INACTIVE).build()
            val callbacks = object : CallControlCallback, CallEventCallback {
                override fun onAnswer(type: Int, done: Consumer<Boolean>) {
                    val permitted = current == id && inbound && context.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) ==
                        android.content.pm.PackageManager.PERMISSION_GRANTED
                    done.accept(permitted)
                    if (permitted) { systemAnswered = true; onAnswerRequest() }
                }
                override fun onDisconnect(cause: DisconnectCause, done: Consumer<Boolean>) {
                    done.accept(true)
                    if (current == id) { control = null; onHangup() }
                }
                private fun hold(value: Boolean, done: Consumer<Boolean>) {
                    if (current == id) { held = value; onAudioChange(suspended) }
                    done.accept(current == id)
                }
                override fun onSetActive(done: Consumer<Boolean>) = hold(false, done)
                override fun onSetInactive(done: Consumer<Boolean>) = hold(true, done)
                override fun onCallStreamingStarted(done: Consumer<Boolean>) = done.accept(false)
                override fun onCallEndpointChanged(endpoint: CallEndpoint) = Unit
                override fun onAvailableCallEndpointsChanged(list: List<CallEndpoint>) { if (current == id) endpoints = list }
                override fun onMuteStateChanged(value: Boolean) {
                    if (current == id) { muted = value; onAudioChange(suspended) }
                }
                override fun onCallStreamingFailed(reason: Int) = Unit
                override fun onEvent(name: String, extras: Bundle) = Unit
            }
            telecom.addCall(attrs, executor, object : OutcomeReceiver<CallControl, CallException> {
                override fun onResult(value: CallControl) {
                    if (current != id) {
                        value.disconnect(DisconnectCause(DisconnectCause.LOCAL), executor, result)
                        return
                    }
                    control = value
                    if (active) activate()
                }
                override fun onError(error: CallException) { if (current == id) control = null }
            }, callbacks, callbacks)
        }
    }
    fun activate() {
        active = true
        if (!incoming) control?.setActive(executor, result)
        else if (!systemAnswered) control?.answer(CallAttributes.AUDIO_CALL, executor, result)
    }
    fun route(speaker: Boolean) {
        val order = if (speaker) listOf(CallEndpoint.TYPE_SPEAKER) else listOf(
            CallEndpoint.TYPE_BLUETOOTH, CallEndpoint.TYPE_WIRED_HEADSET, CallEndpoint.TYPE_EARPIECE)
        order.firstNotNullOfOrNull { type -> endpoints.firstOrNull { it.endpointType == type } }?.let {
            control?.requestCallEndpointChange(it, executor, result)
        }
    }
    fun end() {
        current = null
        control?.disconnect(DisconnectCause(DisconnectCause.LOCAL), executor, result)
        control = null
        endpoints = emptyList()
        active = false
        held = false
        muted = false
        systemAnswered = false
    }
}
