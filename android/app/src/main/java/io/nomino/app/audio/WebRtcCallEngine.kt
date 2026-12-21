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
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

/**
 * Thread-safe Native Android WebRTC voice engine wired to Nomino's /api/web/signal endpoints.
 *
 * Key invariants:
 * 1. EVERY WebRTC SDK operation (including PeerConnection.close()/dispose()) runs on a dedicated
 *    single-thread background executor — NEVER on Android's Main UI Thread (prevents ANR/hangs on hangup).
 * 2. Early rtc:offer and rtc:ice packets that arrive before rtc:config are buffered keyed by callId
 *    and flushed as soon as PeerConnection + remote description are ready.
 * 3. A monotonic generation counter immediately invalidates stale callbacks when a call ends.
 */
class WebRtcCallEngine(
    private val context: Context,
    private val onLocalOffer: (callId: String, sdp: String) -> Unit,
    private val onLocalAnswer: (callId: String, sdp: String) -> Unit,
    private val onLocalIce: (callId: String, candidateJson: JSONObject) -> Unit,
    private val onConnected: (callId: String) -> Unit,
    private val onFailed: (callId: String) -> Unit,
) {
    private val executor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "nomino-webrtc").apply { isDaemon = true }
    }
    private val generation = AtomicLong(0L)

    // Accessed ONLY on [executor] thread
    private var factory: PeerConnectionFactory? = null
    private var peerConnection: PeerConnection? = null
    private var audioSource: AudioSource? = null
    private var localAudioTrack: AudioTrack? = null
    private var activeCallId: String? = null
    private var activeGeneration: Long = 0L
    private var remoteDescriptionSet = false
    private var connectedReportedForCall: String? = null
    private var failedReportedForCall: String? = null
    private val pendingOfferByCallId = mutableMapOf<String, String>()
    private val pendingIceByCallId = mutableMapOf<String, MutableList<IceCandidate>>()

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

    fun configureAndStart(
        callId: String,
        isOutgoing: Boolean,
        iceServersJson: JSONArray?,
    ) {
        val gen = generation.incrementAndGet()
        executor.execute {
            if (generation.get() != gen) return@execute
            if (activeCallId != null && activeCallId != callId) {
                teardownPeerOnly()
            }
            activeCallId = callId
            activeGeneration = gen
            connectedReportedForCall = null
            failedReportedForCall = null

            val pcf = runCatching { ensureFactory() }.getOrNull() ?: run {
                if (generation.get() == gen) onFailed(callId)
                return@execute
            }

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
                // Always include fast, redundant STUN servers alongside server TURN/STUN config
                add(
                    PeerConnection.IceServer.builder(
                        listOf(
                            "stun:stun.l.google.com:19302",
                            "stun:stun1.l.google.com:19302",
                            "stun:stun.cloudflare.com:3478",
                        ),
                    ).createIceServer(),
                )
            }

            val rtcConfig = PeerConnection.RTCConfiguration(iceServers).apply {
                sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
                continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
                bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
                rtcpMuxPolicy = PeerConnection.RtcpMuxPolicy.REQUIRE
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
                    setEnabled(false)
                }
            }

            if (peerConnection == null) {
                peerConnection = pcf.createPeerConnection(
                    rtcConfig,
                    object : PeerConnection.Observer {
                        override fun onIceCandidate(candidate: IceCandidate?) {
                            if (generation.get() != gen) return
                            val c = candidate ?: return
                            val json = JSONObject()
                                .put("candidate", c.sdp)
                                .put("sdpMid", c.sdpMid)
                                .put("sdpMLineIndex", c.sdpMLineIndex)
                            onLocalIce(callId, json)
                        }

                        override fun onConnectionChange(newState: PeerConnection.PeerConnectionState?) {
                            if (generation.get() != gen) return
                            when (newState) {
                                PeerConnection.PeerConnectionState.CONNECTED -> notifyConnectedOnce(callId, gen)
                                PeerConnection.PeerConnectionState.DISCONNECTED, PeerConnection.PeerConnectionState.FAILED -> notifyFailedOnce(callId, gen)
                                else -> Unit
                            }
                        }

                        override fun onIceConnectionChange(newState: PeerConnection.IceConnectionState?) {
                            if (generation.get() != gen) return
                            when (newState) {
                                PeerConnection.IceConnectionState.CONNECTED,
                                PeerConnection.IceConnectionState.COMPLETED,
                                -> notifyConnectedOnce(callId, gen)
                                PeerConnection.IceConnectionState.DISCONNECTED, PeerConnection.IceConnectionState.FAILED -> notifyFailedOnce(callId, gen)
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
                            if (generation.get() != gen) return
                            (receiver?.track() as? AudioTrack)?.setEnabled(true)
                        }
                    },
                )
                localAudioTrack?.let { track ->
                    peerConnection?.addTrack(track, listOf("nomino-stream"))
                }
            }

            if (isOutgoing) {
                createAndSendOfferOnExecutor(callId, gen)
            } else {
                val queued = pendingOfferByCallId.remove(callId)
                if (queued != null) {
                    applyRemoteOfferOnExecutor(callId, queued, gen)
                }
            }
        }
    }

    private fun notifyConnectedOnce(callId: String, gen: Long) {
        executor.execute {
            if (generation.get() != gen || activeCallId != callId) return@execute
            if (connectedReportedForCall == callId) return@execute
            connectedReportedForCall = callId
            failedReportedForCall = null
            onConnected(callId)
        }
    }

    private fun notifyFailedOnce(callId: String, gen: Long) {
        executor.execute {
            if (generation.get() != gen || activeCallId != callId) return@execute
            if (failedReportedForCall == callId) return@execute
            failedReportedForCall = callId
            connectedReportedForCall = null
            onFailed(callId)
        }
    }

    private fun createAndSendOfferOnExecutor(callId: String, gen: Long) {
        val pc = peerConnection ?: return
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"))
        }
        pc.createOffer(
            object : SimpleSdpObserver() {
                override fun onCreateSuccess(desc: SessionDescription?) {
                    val sdp = desc ?: return
                    executor.execute {
                        if (generation.get() != gen || activeCallId != callId) return@execute
                        val curPc = peerConnection ?: return@execute
                        curPc.setLocalDescription(
                            object : SimpleSdpObserver() {
                                override fun onSetSuccess() {
                                    if (generation.get() == gen) {
                                        onLocalOffer(callId, sdp.description)
                                    }
                                }
                            },
                            sdp,
                        )
                    }
                }
            },
            constraints,
        )
    }

    fun handleRemoteOffer(callId: String, sdp: String) {
        executor.execute {
            if (peerConnection == null || activeCallId != callId) {
                pendingOfferByCallId[callId] = sdp
                return@execute
            }
            applyRemoteOfferOnExecutor(callId, sdp, activeGeneration)
        }
    }

    private fun applyRemoteOfferOnExecutor(callId: String, sdp: String, gen: Long) {
        val pc = peerConnection ?: return
        pc.setRemoteDescription(
            object : SimpleSdpObserver() {
                override fun onSetSuccess() {
                    executor.execute {
                        if (generation.get() != gen || activeCallId != callId) return@execute
                        remoteDescriptionSet = true
                        flushPendingIceOnExecutor(callId)
                        val curPc = peerConnection ?: return@execute
                        val constraints = MediaConstraints().apply {
                            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
                            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"))
                        }
                        curPc.createAnswer(
                            object : SimpleSdpObserver() {
                                override fun onCreateSuccess(desc: SessionDescription?) {
                                    val ans = desc ?: return
                                    executor.execute {
                                        if (generation.get() != gen || activeCallId != callId) return@execute
                                        val p = peerConnection ?: return@execute
                                        p.setLocalDescription(
                                            object : SimpleSdpObserver() {
                                                override fun onSetSuccess() {
                                                    if (generation.get() == gen) {
                                                        onLocalAnswer(callId, ans.description)
                                                    }
                                                }
                                            },
                                            ans,
                                        )
                                    }
                                }
                            },
                            constraints,
                        )
                    }
                }
            },
            SessionDescription(SessionDescription.Type.OFFER, sdp),
        )
    }

    fun handleRemoteAnswer(callId: String, sdp: String) {
        executor.execute {
            val pc = peerConnection ?: return@execute
            if (activeCallId != callId) return@execute
            val gen = activeGeneration
            pc.setRemoteDescription(
                object : SimpleSdpObserver() {
                    override fun onSetSuccess() {
                        executor.execute {
                            if (generation.get() != gen || activeCallId != callId) return@execute
                            remoteDescriptionSet = true
                            flushPendingIceOnExecutor(callId)
                        }
                    }
                },
                SessionDescription(SessionDescription.Type.ANSWER, sdp),
            )
        }
    }

    fun handleRemoteIce(callId: String, candidateJson: JSONObject) {
        val sdp = candidateJson.optString("candidate")
        if (sdp.isBlank()) return
        val mid = candidateJson.optString("sdpMid", "0")
        val idx = candidateJson.optInt("sdpMLineIndex", 0)
        val candidate = IceCandidate(mid, idx, sdp)
        executor.execute {
            if (activeCallId == callId && remoteDescriptionSet && peerConnection != null) {
                runCatching { peerConnection?.addIceCandidate(candidate) }
            } else {
                // Buffer early ICE candidates keyed by callId — NEVER drop them before rtc:config!
                pendingIceByCallId.getOrPut(callId) { mutableListOf() }.add(candidate)
            }
        }
    }

    private fun flushPendingIceOnExecutor(callId: String) {
        val pc = peerConnection ?: return
        val list = pendingIceByCallId.remove(callId) ?: return
        for (c in list) {
            runCatching { pc.addIceCandidate(c) }
        }
    }

    fun restartIce(callId: String) {
        executor.execute {
            val pc = peerConnection ?: return@execute
            if (callId != activeCallId || pc.signalingState() != PeerConnection.SignalingState.STABLE) return@execute
            pc.restartIce()
            createAndSendOfferOnExecutor(callId, activeGeneration)
        }
    }

    private var lastReceived = 0L
    private var lastLost = 0L

    fun sample(callId: String, report: (JSONObject, Boolean, Boolean) -> Unit) {
        executor.execute {
            val pc = peerConnection ?: return@execute
            if (activeCallId != callId) return@execute
            pc.getStats { stats ->
                executor.execute sample@{
                    if (pc !== peerConnection || activeCallId != callId) return@sample
                    val values = stats.statsMap.values
                    val pair = values.firstOrNull { it.type == "candidate-pair" && it.members["nominated"] == true && it.members["state"] == "succeeded" }
                    val input = values.firstOrNull { it.type == "inbound-rtp" }
                    fun count(key: String) = (input?.members?.get(key) as? Number)?.toLong() ?: 0L
                    val sent = (values.firstOrNull { it.type == "outbound-rtp" }
                        ?.members?.get("packetsSent") as? Number)?.toLong() ?: 0L
                    val received = count("packetsReceived")
                    val lost = count("packetsLost")
                    val jitter = ((input?.members?.get("jitter") as? Number)?.toDouble() ?: 0.0) * 1000
                    val rtt = ((pair?.members?.get("currentRoundTripTime") as? Number)?.toDouble() ?: 0.0) * 1000
                    val delta = (lost - lastLost).coerceAtLeast(0)
                    val loss = delta.toDouble() / (received - lastReceived + delta).coerceAtLeast(1)
                    val degraded = loss > .03 || jitter > 30 || rtt > 300
                    val poor = loss > .08 || jitter > 65 || rtt > 650
                    val stale = received == lastReceived && rtt > 800
                    lastReceived = received
                    lastLost = lost
                    val cap = if (poor) 12000 else if (degraded) 20000 else 36000
                    pc.senders.forEach { sender ->
                        val params = sender.parameters
                        if (params.encodings.firstOrNull()?.maxBitrateBps != cap && params.encodings.isNotEmpty()) {
                            params.encodings.first().maxBitrateBps = cap
                            sender.setParameters(params)
                        }
                    }
                    val relay = listOf("localCandidateId", "remoteCandidateId").any { key ->
                        val id = pair?.members?.get(key) as? String
                        id != null && stats.statsMap[id]?.members?.get("candidateType") == "relay"
                    }
                    val packet = JSONObject().put("relay", relay).put("sentPackets", sent)
                        .put("sent", pair?.members?.get("bytesSent") ?: 0L)
                        .put("received", pair?.members?.get("bytesReceived") ?: 0L)
                        .put("rttMs", rtt).put("jitterMs", jitter)
                        .put("packetsReceived", received).put("packetsLost", lost)
                    report(packet, degraded, stale || pc.connectionState() != PeerConnection.PeerConnectionState.CONNECTED)
                }
            }
        }
    }

    fun setPlayback(enabled: Boolean) {
        executor.execute {
            peerConnection?.receivers?.forEach { (it.track() as? AudioTrack)?.setEnabled(enabled) }
        }
    }

    fun setMuted(muted: Boolean) {
        executor.execute {
            runCatching { localAudioTrack?.setEnabled(!muted) }
        }
    }

    /**
     * Non-blocking close: immediately invalidates all in-flight callbacks on the caller thread
     * and runs PeerConnection/Audio teardown safely on [executor] so Android's Main UI Thread
     * NEVER freezes or ANRs when either side hangs up or disconnects.
     */
    fun close() {
        generation.incrementAndGet()
        executor.execute {
            teardownPeerOnly()
        }
    }

    private fun teardownPeerOnly() {
        lastReceived = 0L
        lastLost = 0L
        val oldCall = activeCallId
        activeCallId = null
        remoteDescriptionSet = false
        connectedReportedForCall = null
        failedReportedForCall = null
        if (oldCall != null) {
            pendingOfferByCallId.remove(oldCall)
            pendingIceByCallId.remove(oldCall)
        } else {
            pendingOfferByCallId.clear()
            pendingIceByCallId.clear()
        }

        // Critical libwebrtc teardown order:
        // 1. Disable audio track
        // 2. Close & dispose PeerConnection FIRST (releases RtpSender reference safely)
        // 3. Dispose AudioSource AFTER PeerConnection
        val track = localAudioTrack
        localAudioTrack = null
        runCatching { track?.setEnabled(false) }

        val pc = peerConnection
        peerConnection = null
        runCatching { pc?.close() }
        runCatching { pc?.dispose() }

        val src = audioSource
        audioSource = null
        runCatching { src?.dispose() }
    }

    private open class SimpleSdpObserver : SdpObserver {
        override fun onCreateSuccess(desc: SessionDescription?) = Unit
        override fun onSetSuccess() = Unit
        override fun onCreateFailure(error: String?) = Unit
        override fun onSetFailure(error: String?) = Unit
    }
}
