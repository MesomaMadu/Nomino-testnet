package io.nomino.app;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;

/**
 * Native Android voice-call audio routing for WebRTC calls.
 * Switches AudioManager into MODE_IN_COMMUNICATION (engaging hardware AEC) and toggles
 * between the built-in earpiece/headset and loudspeaker on Android 8 through Android 16+.
 */
@CapacitorPlugin(name = "AudioRoute")
public class AudioRoutePlugin extends Plugin {

    private boolean speakerOn = false;

    private AudioManager audioManager() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    @PluginMethod
    public void startCallAudio(PluginCall call) {
        boolean speaker = Boolean.TRUE.equals(call.getBoolean("speaker", false));
        applyRoute(true, speaker);
        JSObject ret = new JSObject();
        ret.put("speaker", speakerOn);
        call.resolve(ret);
    }

    @PluginMethod
    public void setSpeaker(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        applyRoute(true, enabled);
        JSObject ret = new JSObject();
        ret.put("speaker", speakerOn);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopCallAudio(PluginCall call) {
        resetAudio();
        JSObject ret = new JSObject();
        ret.put("speaker", false);
        call.resolve(ret);
    }

    public void resetAudio() {
        AudioManager am = audioManager();
        if (am == null) return;
        speakerOn = false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                am.clearCommunicationDevice();
            } else {
                am.setSpeakerphoneOn(false);
            }
            am.setMode(AudioManager.MODE_NORMAL);
        } catch (Exception ignored) {
            // Best-effort cleanup when exiting call audio mode.
        }
    }

    private void applyRoute(boolean inCall, boolean speaker) {
        AudioManager am = audioManager();
        if (am == null) return;
        speakerOn = speaker;
        try {
            am.setMode(inCall ? AudioManager.MODE_IN_COMMUNICATION : AudioManager.MODE_NORMAL);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                List<AudioDeviceInfo> devices = am.getAvailableCommunicationDevices();
                AudioDeviceInfo target = null;
                if (speaker) {
                    target = findDevice(devices, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER);
                } else {
                    // Prefer wired/Bluetooth headset if connected; otherwise use the phone earpiece.
                    target = findDevice(devices, AudioDeviceInfo.TYPE_WIRED_HEADSET);
                    if (target == null) target = findDevice(devices, AudioDeviceInfo.TYPE_USB_HEADSET);
                    if (target == null) target = findDevice(devices, AudioDeviceInfo.TYPE_BLE_HEADSET);
                    if (target == null) target = findDevice(devices, AudioDeviceInfo.TYPE_BLUETOOTH_SCO);
                    if (target == null) target = findDevice(devices, AudioDeviceInfo.TYPE_BUILTIN_EARPIECE);
                }
                if (target != null) {
                    am.setCommunicationDevice(target);
                } else {
                    am.clearCommunicationDevice();
                }
            } else {
                am.setSpeakerphoneOn(speaker);
            }
        } catch (Exception ignored) {
            // Fallback gracefully on OEM devices that restrict specific communication devices.
        }
    }

    private AudioDeviceInfo findDevice(List<AudioDeviceInfo> devices, int type) {
        for (AudioDeviceInfo d : devices) {
            if (d.getType() == type) return d;
        }
        return null;
    }
}
