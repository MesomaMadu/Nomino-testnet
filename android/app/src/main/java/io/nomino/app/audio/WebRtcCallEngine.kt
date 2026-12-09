package io.nomino.app.audio

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.DataChannel
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.audio.JavaAudioDeviceModule

/**
 * Native Android WebRTC voice engine wired to Nomino's /api/web/signal endpoints.
 * Handles STUN + TURN ICE config, SDP offer/answer negotiation, ICE trickle, and mute control.
 */
class WebRtcCallEngine(
    private val context: Context,
    private val onLocalOffer: (callId: String, sdp: String) -> Unit,
    private val onLocalAnswer: (callId: String, sdp: String) -> Unit,
    private val onLocalIce: (callId: String, candidateJson: JSONObject) -> Unit,
    private val onConnected: (callId: String) -> Unit,
    private val onFailed: (callId: String) -> Unit,
) {
    private var factory: PeerConnectionFactory? = null
    private var peerConnection: PeerConnection? = null
    private var audioSource: AudioSource? = null
    private var localAudioTrack: AudioTrack? = null
    private var activeCallId: String? = null
    private var remoteDescriptionSet = false
    private val pendingRemoteIce = mutableListOf<IceCandidate>()
    private var pendingOfferSdp: String? = null

    @Synchronized
    private fun ensureFactory(): PeerConnectionFactory {
        factory?.let { return it }
        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(context.applicationContext)
                .setEnableInternalTracer(false)
                .createInitializationOptions(),
        )
        val audioDeviceModule = JavaAudioDeviceModule.builder(context.applicationContext)
            .setUseHardwareAcousticEchoCanceler(true)
            .setUseHardwareNoiseSuppressor(true)
            .createAudioDeviceModule()
        val created = PeerConnectionFactory.builder()
            .setAudioDeviceModule(audioDeviceModule)
            .createPeerConnectionFactory()
        factory = created
        return created
    }

    @Synchronized
    fun configureAndStart(
        callId: String,
        isOutgoing: Boolean,
        iceServersJson: JSONArray?,
        muted: Boolean,
    ) {
        if (activeCallId != null && activeCallId != callId) {
            close()
        }
        activeCallId = callId
        val pcf = ensureFactory()

        val iceServers = buildList {
            if (iceServersJson != null) {
                for (i in 0 until iceServersJson.length()) {
                    val obj = iceServersJson.optJSONObject(i) ?: continue
                    val urls = mutableListOf<String>()
                    val rawUrls = obj.opt("urls")
                    when (rawUrls) {
                        is String -> if (rawUrls.isNotBlank()) urls.add(rawUrls)
                        is JSONArray -> {
                            for (j in 0 until rawUrls.length()) {
                                val u = rawUrls.optString(j)
                                if (u.isNotBlank()) urls.add(u)
                            }
                        }
                    }
                    if (urls.isEmpty()) continue
                    val builder = PeerConnection.IceServer.builder(urls)
                    val user = obj.optString("username")
                    val cred = obj.optString("credential")
                    if (user.isNotBlank()) builder.setUsername(user)
                    if (cred.isNotBlank()) builder.setPassword(cred)
                    add(builder.createIceServer())
                }
            }
            if (isEmpty()) {
                add(PeerConnection.IceServer.builder("stun:stun.l.google.com:19302").createIceServer())
            }
        }

        val rtcConfig = PeerConnection.RTCConfiguration(iceServers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
        }

        val audioConstraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("googEchoCancellation", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("googAutoGainControl", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("googNoiseSuppression", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("googHighpassFilter", "true"))
        }

        if (audioSource == null) {
            audioSource = pcf.createAudioSource(audioConstraints)
        }
        if (localAudioTrack == null) {
            localAudioTrack = pcf.createAudioTrack("nomino-audio-0", audioSource).apply {
                setEnabled(!muted)
            }
        }

        if (peerConnection == null) {
            peerConnection = pcf.createPeerConnection(
                rtcConfig,
                object : PeerConnection.Observer {
                    override fun onIceCandidate(candidate: IceCandidate?) {
                        val c = candidate ?: return
                        val json = JSONObject()
                            .put("candidate", c.sdp)
                            .put("sdpMid", c.sdpMid)
                            .put("sdpMLineIndex", c.sdpMLineIndex)
                        onLocalIce(callId, json)
                    }

                    override fun onConnectionChange(newState: PeerConnection.PeerConnectionState?) {
                        when (newState) {
                            PeerConnection.PeerConnectionState.CONNECTED -> onConnected(callId)
                            PeerConnection.PeerConnectionState.FAILED -> onFailed(callId)
                            else -> Unit
                        }
                    }

                    override fun onIceConnectionChange(newState: PeerConnection.IceConnectionState?) {
                        when (newState) {
                            PeerConnection.IceConnectionState.CONNECTED,
                            PeerConnection.IceConnectionState.COMPLETED,
                            -> onConnected(callId)
                            PeerConnection.IceConnectionState.FAILED -> onFailed(callId)
                            else -> Unit
                        }
                    }

                    override fun onSignalingChange(state: PeerConnection.SignalingState?) = Unit
                    override fun onIceConnectionReceivingChange(receiving: Boolean) = Unit
                    override fun onIceGatheringChange(state: PeerConnection.IceGatheringState?) = Unit
                    override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>?) = Unit
                    override fun onAddStream(stream: MediaStream?) = Unit
                    override fun onRemoveStream(stream: MediaStream?) = Unit
                    override fun onDataChannel(channel: DataChannel?) = Unit
                    override fun onRenegotiationNeeded() = Unit
                    override fun onAddTrack(receiver: RtpReceiver?, streams: Array<out MediaStream>?) {
                        (receiver?.track() as? AudioTrack)?.setEnabled(true)
                    }
                },
            )
            localAudioTrack?.let { track ->
                peerConnection?.addTrack(track, listOf("nomino-stream"))
            }
        }

        if (isOutgoing) {
            createAndSendOffer(callId)
        } else {
            val queued = pendingOfferSdp
            if (queued != null) {
                pendingOfferSdp = null
                handleRemoteOffer(callId, queued)
            }
        }
    }

    private fun createAndSendOffer(callId: String) {
        val pc = peerConnection ?: return
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"))
        }
        pc.createOffer(
            object : SimpleSdpObserver() {
                override fun onCreateSuccess(desc: SessionDescription?) {
                    val sdp = desc ?: return
                    pc.setLocalDescription(
                        object : SimpleSdpObserver() {
                            override fun onSetSuccess() {
                                onLocalOffer(callId, sdp.description)
                            }
                        },
                        sdp,
                    )
                }
            },
            constraints,
        )
    }

    @Synchronized
    fun handleRemoteOffer(callId: String, sdp: String) {
        val pc = peerConnection
        if (pc == null || activeCallId != callId) {
            pendingOfferSdp = sdp
            return
        }
        pc.setRemoteDescription(
            object : SimpleSdpObserver() {
                override fun onSetSuccess() {
                    remoteDescriptionSet = true
                    flushPendingIce()
                    val constraints = MediaConstraints().apply {
                        mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
                        mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"))
                    }
                    pc.createAnswer(
                        object : SimpleSdpObserver() {
                            override fun onCreateSuccess(answer: SessionDescription?) {
                                val ans = answer ?: return
                                pc.setLocalDescription(
                                    object : SimpleSdpObserver() {
                                        override fun onSetSuccess() {
                                            onLocalAnswer(callId, ans.description)
                                        }
                                    },
                                    ans,
                                )
                            }
                        },
                        constraints,
                    )
                }
            },
            SessionDescription(SessionDescription.Type.OFFER, sdp),
        )
    }

    @Synchronized
    fun handleRemoteAnswer(callId: String, sdp: String) {
        val pc = peerConnection ?: return
        if (activeCallId != callId) return
        pc.setRemoteDescription(
            object : SimpleSdpObserver() {
                override fun onSetSuccess() {
                    remoteDescriptionSet = true
                    flushPendingIce()
                }
            },
            SessionDescription(SessionDescription.Type.ANSWER, sdp),
        )
    }

    @Synchronized
    fun handleRemoteIce(callId: String, candidateJson: JSONObject) {
        if (activeCallId != callId) return
        val sdp = candidateJson.optString("candidate")
        if (sdp.isBlank()) return
        val mid = candidateJson.optString("sdpMid", "0")
        val idx = candidateJson.optInt("sdpMLineIndex", 0)
        val candidate = IceCandidate(mid, idx, sdp)
        if (remoteDescriptionSet && peerConnection != null) {
            peerConnection?.addIceCandidate(candidate)
        } else {
            pendingRemoteIce.add(candidate)
        }
    }

    @Synchronized
    private fun flushPendingIce() {
        val pc = peerConnection ?: return
        for (c in pendingRemoteIce) {
            pc.addIceCandidate(c)
        }
        pendingRemoteIce.clear()
    }

    @Synchronized
    fun setMuted(muted: Boolean) {
        localAudioTrack?.setEnabled(!muted)
    }

    @Synchronized
    fun close() {
        activeCallId = null
        remoteDescriptionSet = false
        pendingOfferSdp = null
        pendingRemoteIce.clear()
        runCatching { localAudioTrack?.setEnabled(false) }
        runCatching { localAudioTrack?.dispose() }
        localAudioTrack = null
        runCatching { audioSource?.dispose() }
        audioSource = null
        runCatching { peerConnection?.close() }
        runCatching { peerConnection?.dispose() }
        peerConnection = null
    }

    private open class SimpleSdpObserver : SdpObserver {
        override fun onCreateSuccess(desc: SessionDescription?) = Unit
        override fun onSetSuccess() = Unit
        override fun onCreateFailure(error: String?) = Unit
        override fun onSetFailure(error: String?) = Unit
    }
}
