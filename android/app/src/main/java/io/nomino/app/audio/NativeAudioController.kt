package io.nomino.app.audio

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager

/**
 * Native Android 14+ communication audio router (earpiece vs speakerphone + mic mute).
 */
class NativeAudioController(context: Context) {
    private val audioManager =
        context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var previousMode: Int = AudioManager.MODE_NORMAL

    fun startCallAudio(speakerOn: Boolean = false) {
        runCatching {
            previousMode = audioManager.mode
            audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
            setSpeaker(speakerOn)
        }
    }

    fun setSpeaker(enabled: Boolean) {
        runCatching {
            val targetType = if (enabled) {
                AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
            } else {
                AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
            }
            val device = audioManager.availableCommunicationDevices.firstOrNull { it.type == targetType }
            if (device != null) {
                audioManager.setCommunicationDevice(device)
            }
        }
    }

    fun setMuted(muted: Boolean) {
        runCatching {
            audioManager.isMicrophoneMute = muted
        }
    }

    fun stopCallAudio() {
        runCatching {
            audioManager.isMicrophoneMute = false
            audioManager.clearCommunicationDevice()
            audioManager.mode = previousMode
        }
    }
}
