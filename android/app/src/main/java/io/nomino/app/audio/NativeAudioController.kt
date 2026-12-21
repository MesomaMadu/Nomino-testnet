package io.nomino.app.audio

import android.content.Context
import android.media.*

/** Audio focus and routing for calls outside Telecom. Never change the device-wide microphone mute. */
class NativeAudioController(context: Context) {
    private val manager = context.applicationContext.getSystemService(AudioManager::class.java)
    private var previous = AudioManager.MODE_NORMAL
    private var active = false
    @Volatile var interrupted = false
        private set
    var onFocusChanged: (Boolean) -> Unit = {}
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
        .setOnAudioFocusChangeListener { change ->
            if (active) {
                interrupted = change != AudioManager.AUDIOFOCUS_GAIN
                onFocusChanged(interrupted)
            }
        }.build()

    @Synchronized fun startCallAudio(speakerOn: Boolean = false) {
        if (active) return
        active = true
        previous = manager.mode
        interrupted = manager.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED
        manager.mode = AudioManager.MODE_IN_COMMUNICATION
        setSpeaker(speakerOn)
    }

    fun setSpeaker(enabled: Boolean) {
        if (!active) return
        val choices = if (enabled) listOf(AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) else listOf(
            AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
            AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_BUILTIN_EARPIECE)
        val devices = manager.availableCommunicationDevices
        choices.firstNotNullOfOrNull { kind -> devices.firstOrNull { it.type == kind } }?.let {
            runCatching { manager.setCommunicationDevice(it) }
        }
    }

    @Synchronized fun stopCallAudio() {
        if (!active) return
        active = false
        interrupted = false
        manager.abandonAudioFocusRequest(focus)
        manager.clearCommunicationDevice()
        manager.mode = previous
    }
}
