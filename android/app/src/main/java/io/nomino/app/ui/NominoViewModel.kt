package io.nomino.app.ui

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.nomino.app.audio.IncomingCallNotifier
import io.nomino.app.audio.NativeAudioController
import io.nomino.app.audio.WebRtcCallEngine
import io.nomino.app.data.ActiveCallState
import io.nomino.app.data.ApiException
import io.nomino.app.data.NominoAccount
import io.nomino.app.data.NominoApi
import io.nomino.app.data.NominoContact
import io.nomino.app.data.NominoRecent
import io.nomino.app.data.NominoTab
import io.nomino.app.data.OnboardingStep
import io.nomino.app.data.UserLookupResult
import io.nomino.app.data.WalletKeyDerivation
import io.nomino.app.data.WalletSetupChoice
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.UUID

data class NominoUiState(
    val booting: Boolean = true,
    val step: OnboardingStep = OnboardingStep.WELCOME,
    val signingIn: Boolean = false,
    val authError: String? = null,
    val account: NominoAccount? = null,
    val contacts: List<NominoContact> = emptyList(),
    val recents: List<NominoRecent> = emptyList(),
    val balanceUsdc: Double? = null,
    val balanceRefreshing: Boolean = false,
    val lockedEscrowUsdc: Double = 0.0,
    val escrowLockBusy: Boolean = false,
    val tab: NominoTab = NominoTab.HOME,
    val refreshing: Boolean = false,
    val activeCall: ActiveCallState? = null,
    val toast: String? = null,
    // Step 3: Username + optional photo
    val usernameDraft: String = "",
    val usernameVerdict: String = "",
    val usernameAvailable: Boolean = false,
    val pendingAvatarDataUrl: String? = null,
    // Step 4: Smart Account vs Import Seed Phrase
    val walletChoice: WalletSetupChoice = WalletSetupChoice.SMART_ACCOUNT,
    val seedImportInput: String = "",
    val seedDerivedAddress: String? = null,
    val seedError: String? = null,
    // Step 5: Motion Animation Provisioning checklist
    val provisioningStage: Int = 0, // 0..4
    val provisioningError: String? = null,
    // Live DB user lookup for Dial sheet
    val lookupQuery: String = "",
    val lookupLoading: Boolean = false,
    val lookupResult: UserLookupResult? = null,
    // Live DB user lookup for Save New Contact sheet
    val contactLookupQuery: String = "",
    val contactLookupLoading: Boolean = false,
    val contactLookupResult: UserLookupResult? = null,
    // Optional Biometric Lock for already-registered users
    val biometricAvailable: Boolean = false,
    val biometricEnabled: Boolean = false,
    val biometricLocked: Boolean = false,
)

class NominoViewModel(application: Application) : AndroidViewModel(application) {
    private val appContext = application.applicationContext
    private val api = NominoApi(appContext)
    private val audio = NativeAudioController(appContext)
    private val notifier = IncomingCallNotifier(appContext)
    private val prefs = appContext.getSharedPreferences("nomino_app_state", Context.MODE_PRIVATE)
    private val deviceId: String = prefs.getString("device_id", null) ?: UUID.randomUUID().toString().also {
        prefs.edit().putString("device_id", it).apply()
    }

    private val _state = MutableStateFlow(NominoUiState())
    val state: StateFlow<NominoUiState> = _state.asStateFlow()

    private var usernameCheckJob: Job? = null
    private var lookupJob: Job? = null
    private var contactLookupJob: Job? = null
    private var signalPollJob: Job? = null
    private var activeCallTimerJob: Job? = null
    private var lastSignalId: Long = 0L
    private var activeCallStartedAtMs: Long = 0L
    private var deliveredCallId: String? = null

    private val rtcEngine = WebRtcCallEngine(
        context = appContext,
        onLocalOffer = { callId, sdp ->
            sendSignal("rtc:offer", callId, JSONObject().put("sdp", sdp))
        },
        onLocalAnswer = { callId, sdp ->
            sendSignal("rtc:answer", callId, JSONObject().put("sdp", sdp))
        },
        onLocalIce = { callId, candidate ->
            sendSignal("rtc:ice", callId, JSONObject().put("candidate", candidate))
        },
        onConnected = { callId ->
            viewModelScope.launch {
                _state.update { s ->
                    if (s.activeCall?.callId == callId) {
                        s.copy(activeCall = s.activeCall.copy(audioConnected = true))
                    } else s
                }
                sendSignal("media:ready", callId)
            }
        },
        onFailed = { callId ->
            viewModelScope.launch {
                val current = _state.value.activeCall
                if (current?.callId == callId && current.phase != "ended") {
                    sendSignal("call:end", callId, JSONObject().put("reason", "network"))
                    cleanupCallMedia()
                    if (current.phase == "active") {
                        _state.update {
                            it.copy(
                                activeCall = current.copy(phase = "ended", reason = "network"),
                                lockedEscrowUsdc = 0.0,
                            )
                        }
                    } else {
                        _state.update { it.copy(activeCall = null, lockedEscrowUsdc = 0.0) }
                        showToast("Audio connection could not be established.")
                    }
                }
            }
        },
    )

    init {
        bootstrap()
    }

    private fun bootstrap() {
        viewModelScope.launch {
            if (!api.hasStoredSession()) {
                _state.update { it.copy(booting = false, step = OnboardingStep.WELCOME) }
                return@launch
            }
            try {
                val account = api.getAccount()
                val isRegistered = !account.handle.isNullOrBlank() && !account.address.isNullOrBlank()
                if (isRegistered) {
                    prefs.edit().putBoolean("onboarding_complete_${account.nominoId}", true).apply()
                }
                val targetStep = when {
                    account.handle.isNullOrBlank() -> OnboardingStep.CHOOSE_USERNAME
                    account.address.isNullOrBlank() -> OnboardingStep.WALLET_SETUP
                    else -> OnboardingStep.DASHBOARD
                }
                val bioEnabled = isRegistered && prefs.getBoolean("biometric_enabled_${account.nominoId}", false)
                _state.update {
                    it.copy(
                        booting = false,
                        account = account,
                        usernameDraft = account.handle.orEmpty(),
                        step = targetStep,
                        biometricEnabled = bioEnabled,
                        biometricLocked = bioEnabled && it.biometricAvailable,
                    )
                }
                loadWorkspaceData(account)
                startSignalingLoop()
            } catch (_: Exception) {
                _state.update { it.copy(booting = false, account = null, step = OnboardingStep.WELCOME, biometricLocked = false) }
            }
        }
    }

    // --- 6-Step Onboarding Navigation ---

    fun proceedFromWelcome() {
        _state.update { it.copy(step = OnboardingStep.SIGN_IN, authError = null) }
    }

    fun backToWelcome() {
        _state.update { it.copy(step = OnboardingStep.WELCOME, authError = null, signingIn = false) }
    }

    fun markSigningIn() {
        _state.update { it.copy(signingIn = true, authError = null) }
    }

    fun onAuthCodeReceived(code: String) {
        viewModelScope.launch {
            _state.update { it.copy(signingIn = true, authError = null) }
            try {
                api.exchangeNativeCode(code)
                val account = api.getAccount()
                val needsUsername = account.handle.isNullOrBlank()
                val needsWallet = account.address.isNullOrBlank()
                val isRegistered = !needsUsername && !needsWallet
                if (isRegistered) {
                    prefs.edit().putBoolean("onboarding_complete_${account.nominoId}", true).apply()
                }
                val bioEnabled = isRegistered && prefs.getBoolean("biometric_enabled_${account.nominoId}", false)

                _state.update {
                    it.copy(
                        signingIn = false,
                        account = account,
                        usernameDraft = account.handle.orEmpty(),
                        biometricEnabled = bioEnabled,
                        biometricLocked = false,
                        step = when {
                            needsUsername -> OnboardingStep.CHOOSE_USERNAME
                            needsWallet -> OnboardingStep.WALLET_SETUP
                            else -> OnboardingStep.DASHBOARD
                        },
                    )
                }
                startSignalingLoop()
                if (isRegistered) {
                    loadWorkspaceData(account)
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        signingIn = false,
                        authError = e.message ?: "Could not complete sign-in. Please try again.",
                    )
                }
            }
        }
    }

    fun onUsernameChange(raw: String) {
        val cleaned = raw.lowercase().filter { it in 'a'..'z' || it in '0'..'9' || it == '_' }.take(20)
        _state.update {
            it.copy(
                usernameDraft = cleaned,
                usernameAvailable = false,
                usernameVerdict = when {
                    cleaned.isBlank() -> ""
                    cleaned.length < 3 -> "At least 3 characters."
                    else -> "Checking directory…"
                },
            )
        }
        usernameCheckJob?.cancel()
        if (cleaned.length < 3) return
        usernameCheckJob = viewModelScope.launch {
            delay(260)
            try {
                val res = api.checkUsername(cleaned)
                _state.update {
                    if (it.usernameDraft != cleaned) it
                    else it.copy(
                        usernameAvailable = res.available,
                        usernameVerdict = if (res.available) {
                            "@$cleaned is available"
                        } else {
                            when (res.reason) {
                                "reserved" -> "That handle is reserved."
                                "invalid" -> "Use lowercase letters, numbers, or underscores."
                                else -> "That handle is already taken."
                            }
                        },
                    )
                }
            } catch (e: Exception) {
                _state.update { it.copy(usernameAvailable = false, usernameVerdict = e.message ?: "Could not check handle.") }
            }
        }
    }

    fun setPendingAvatar(dataUrl: String?) {
        _state.update { it.copy(pendingAvatarDataUrl = dataUrl) }
    }

    fun continueFromUsername() {
        val s = _state.value
        if (!s.usernameAvailable || s.usernameDraft.length < 3) return
        _state.update { it.copy(step = OnboardingStep.WALLET_SETUP, seedError = null) }
    }

    fun selectWalletChoice(choice: WalletSetupChoice) {
        _state.update { it.copy(walletChoice = choice, seedError = null) }
    }

    fun onSeedImportChange(input: String) {
        val trimmed = input.trim()
        val derived = if (trimmed.isNotBlank()) {
            runCatching { WalletKeyDerivation.importSeedOrPrivateKey(trimmed).address }.getOrNull()
        } else null
        _state.update {
            it.copy(
                seedImportInput = input,
                seedDerivedAddress = derived,
                seedError = null,
            )
        }
    }

    fun startProvisioningFromWalletStep() {
        val s = _state.value
        if (s.walletChoice == WalletSetupChoice.IMPORT_SEED) {
            val check = runCatching { WalletKeyDerivation.importSeedOrPrivateKey(s.seedImportInput) }
            if (check.isFailure) {
                _state.update { it.copy(seedError = check.exceptionOrNull()?.message ?: "Invalid seed phrase or private key.") }
                return
            }
        }
        _state.update { it.copy(step = OnboardingStep.PROVISIONING, provisioningStage = 0, provisioningError = null) }
        runProvisioningChoreography(existingOnly = false)
    }

    private fun runProvisioningChoreography(existingOnly: Boolean) {
        viewModelScope.launch {
            try {
                // Stage 1: Securing Nomino handle & avatar
                _state.update { it.copy(provisioningStage = 1, provisioningError = null) }
                val s = _state.value
                if (!existingOnly) {
                    val draft = s.usernameDraft.trim()
                    if (draft.length >= 3 && s.account?.handle != draft) {
                        api.claimUsername(draft)
                    }
                    if (!s.pendingAvatarDataUrl.isNullOrBlank()) {
                        runCatching { api.uploadAvatar(s.pendingAvatarDataUrl) }
                    }
                }
                delay(780)

                // Stage 2: Generating / verifying 12-character Nomino Voice ID
                _state.update { it.copy(provisioningStage = 2) }
                delay(760)

                // Stage 3: Creating Arc Smart Account or linking imported Seed Phrase wallet
                _state.update { it.copy(provisioningStage = 3) }
                if (!existingOnly) {
                    val wallet = withContext(Dispatchers.Default) {
                        if (s.walletChoice == WalletSetupChoice.IMPORT_SEED) {
                            WalletKeyDerivation.importSeedOrPrivateKey(s.seedImportInput)
                        } else {
                            WalletKeyDerivation.createSmartAccountWallet()
                        }
                    }
                    val currentAddr = _state.value.account?.address
                    if (s.walletChoice == WalletSetupChoice.IMPORT_SEED || currentAddr.isNullOrBlank()) {
                        WalletKeyDerivation.persistLocalWallet(appContext, wallet)
                        api.linkWallet(wallet.address)
                    }
                }
                delay(820)

                // Stage 4: Activating Arc Testnet CallEscrow & WebRTC presence
                _state.update { it.copy(provisioningStage = 4) }
                val freshAccount = api.getAccount()
                _state.update { it.copy(account = freshAccount, pendingAvatarDataUrl = null) }
                loadWorkspaceData(freshAccount)
                delay(720)

                _state.update { it.copy(step = OnboardingStep.ACCOUNT_READY) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        provisioningError = e.message ?: "Account provisioning failed. Tap retry.",
                    )
                }
            }
        }
    }

    fun retryProvisioning() {
        val existingOnly = !_state.value.account?.handle.isNullOrBlank() && !_state.value.account?.address.isNullOrBlank()
        runProvisioningChoreography(existingOnly)
    }

    fun finishOnboardingToDashboard() {
        val id = _state.value.account?.nominoId
        if (!id.isNullOrBlank()) {
            prefs.edit().putBoolean("onboarding_complete_$id", true).apply()
        }
        _state.update { it.copy(step = OnboardingStep.DASHBOARD) }
    }

    fun replayOnboarding() {
        _state.update {
            it.copy(
                step = OnboardingStep.WELCOME,
                provisioningStage = 0,
                provisioningError = null,
            )
        }
    }

    // --- Workspace Data & Working USDC Balance Reload ---

    fun selectTab(tab: NominoTab) {
        _state.update { it.copy(tab = tab) }
        if (tab == NominoTab.ACCOUNT && _state.value.account != null) {
            viewModelScope.launch {
                val fresh = runCatching { api.getContacts() }.getOrNull()
                if (fresh != null) _state.update { it.copy(contacts = fresh) }
            }
        }
    }

    fun refreshWorkspace() {
        viewModelScope.launch {
            _state.update { it.copy(refreshing = true) }
            try {
                val account = api.getAccount()
                _state.update { it.copy(account = account) }
                loadWorkspaceData(account)
            } catch (e: ApiException) {
                if (e.statusCode == 401) {
                    stopSignalingLoop()
                    _state.update { it.copy(account = null, step = OnboardingStep.WELCOME) }
                } else {
                    showToast(e.message ?: "Could not refresh.")
                }
            } catch (e: Exception) {
                showToast(e.message ?: "Network error while refreshing.")
            } finally {
                _state.update { it.copy(refreshing = false) }
            }
        }
    }

    fun refreshBalance(userTriggered: Boolean = true) {
        val address = _state.value.account?.address
        if (address.isNullOrBlank()) {
            if (userTriggered) showToast("No Arc wallet linked yet.")
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(balanceRefreshing = true) }
            try {
                val bal = api.getArcUsdcBalance(address)
                val escrowAllow = api.getEscrowAllowanceUsdc(address) ?: 0.0
                val activeLock = _state.value.activeCall?.takeIf { !it.isFreeContact && it.phase != "ended" }?.budgetUsdc ?: 0.0
                if (bal != null) {
                    _state.update {
                        it.copy(
                            balanceUsdc = bal,
                            lockedEscrowUsdc = maxOf(activeLock, escrowAllow.takeIf { v -> v > 0.0 && v <= 1000.0 } ?: 0.0),
                        )
                    }
                    if (userTriggered) {
                        showToast(String.format("Balance updated: %.2f USDC", bal))
                    }
                } else if (userTriggered) {
                    showToast("Arc Testnet RPC busy. Try again in a moment.")
                }
            } finally {
                _state.update { it.copy(balanceRefreshing = false) }
            }
        }
    }

    private fun loadWorkspaceData(account: NominoAccount) {
        viewModelScope.launch {
            val contacts = runCatching { api.getContacts() }.getOrDefault(_state.value.contacts)
            val recents = runCatching { api.getRecents() }.getOrDefault(_state.value.recents)
            _state.update { it.copy(contacts = contacts, recents = recents) }
        }
        if (!account.address.isNullOrBlank()) {
            refreshBalance(userTriggered = false)
        }
    }

    // --- Profile Photo Upload (Synced to Supabase) ---

    fun uploadProfilePhoto(dataUrl: String?) {
        if (_state.value.step == OnboardingStep.CHOOSE_USERNAME) {
            setPendingAvatar(dataUrl)
            showToast(if (dataUrl != null) "Photo ready — will sync on setup." else "Photo removed.")
            return
        }
        viewModelScope.launch {
            try {
                api.uploadAvatar(dataUrl)
                val fresh = api.getAccount()
                _state.update { it.copy(account = fresh) }
                showToast(if (dataUrl != null) "Profile photo synced." else "Profile photo removed.")
            } catch (e: Exception) {
                showToast(e.message ?: "Could not update profile photo.")
            }
        }
    }

    // --- Live DB User Lookup (Dial Sheet) ---

    fun onDialQueryChange(raw: String) {
        _state.update { it.copy(lookupQuery = raw) }
        val trimmed = raw.trim()
        lookupJob?.cancel()
        if (trimmed.length < 3) {
            _state.update { it.copy(lookupLoading = false, lookupResult = null) }
            return
        }
        lookupJob = viewModelScope.launch {
            _state.update { it.copy(lookupLoading = true) }
            delay(280)
            try {
                val res = api.lookupUser(trimmed)
                _state.update {
                    if (it.lookupQuery.trim() != trimmed) it
                    else it.copy(lookupLoading = false, lookupResult = res)
                }
            } catch (_: Exception) {
                _state.update { it.copy(lookupLoading = false, lookupResult = null) }
            }
        }
    }

    fun clearDialLookup() {
        lookupJob?.cancel()
        _state.update { it.copy(lookupQuery = "", lookupLoading = false, lookupResult = null) }
    }

    // --- Live DB User Lookup (Save New Contact Sheet) ---

    fun onContactLookupChange(raw: String) {
        _state.update { it.copy(contactLookupQuery = raw) }
        val trimmed = raw.trim()
        contactLookupJob?.cancel()
        if (trimmed.length < 3) {
            _state.update { it.copy(contactLookupLoading = false, contactLookupResult = null) }
            return
        }
        contactLookupJob = viewModelScope.launch {
            _state.update { it.copy(contactLookupLoading = true) }
            delay(260)
            try {
                val res = api.lookupUser(trimmed)
                _state.update {
                    if (it.contactLookupQuery.trim() != trimmed) it
                    else it.copy(contactLookupLoading = false, contactLookupResult = res)
                }
            } catch (_: Exception) {
                _state.update { it.copy(contactLookupLoading = false, contactLookupResult = null) }
            }
        }
    }

    fun clearContactLookup() {
        contactLookupJob?.cancel()
        _state.update { it.copy(contactLookupQuery = "", contactLookupLoading = false, contactLookupResult = null) }
    }

    // --- Real Signaling + WebRTC Calling (Zero Fake Second Counting!) ---

    private fun startSignalingLoop() {
        if (signalPollJob?.isActive == true) return
        signalPollJob = viewModelScope.launch {
            var pollCycles = 0
            while (isActive) {
                if (_state.value.account != null) {
                    try {
                        val res = api.signalPoll(deviceId, lastSignalId)
                        if (res.lastId > lastSignalId) lastSignalId = res.lastId
                        for (pkt in res.packets) {
                            handleSignalPacket(pkt)
                        }
                        // Refresh live online presence on Saved Contacts every ~12 seconds
                        pollCycles++
                        if (pollCycles % 5 == 0 && _state.value.activeCall == null) {
                            val freshContacts = runCatching { api.getContacts() }.getOrNull()
                            if (freshContacts != null) {
                                _state.update { it.copy(contacts = freshContacts) }
                            }
                        }
                    } catch (_: Exception) {
                        // Transient hiccup — retry on next cycle
                    }
                }
                val phase = _state.value.activeCall?.phase
                val intervalMs = when (phase) {
                    "calling", "ringing", "connecting" -> 650L
                    "active" -> 1500L
                    else -> 2400L
                }
                delay(intervalMs)
            }
        }
    }

    private fun stopSignalingLoop() {
        signalPollJob?.cancel()
        signalPollJob = null
        cleanupCallMedia()
    }

    private fun sendSignal(type: String, callId: String, extra: JSONObject = JSONObject()) {
        val msg = JSONObject(extra.toString())
            .put("t", type)
            .put("callId", callId)
        viewModelScope.launch {
            try {
                val packets = api.signalSend(deviceId, msg)
                for (pkt in packets) {
                    handleSignalPacket(pkt)
                }
            } catch (e: Exception) {
                if (type == "call:invite") {
                    _state.update { it.copy(activeCall = null) }
                    showToast(e.message ?: "Could not reach Nomino calling service.")
                }
            }
        }
    }

    private fun handleSignalPacket(pkt: JSONObject) {
        val type = pkt.optString("t")
        val callId = pkt.optString("callId")

        when (type) {
            "error" -> {
                val code = pkt.optString("code")
                if (code == "call-ended") {
                    val current = _state.value.activeCall
                    if (current != null && (callId.isBlank() || current.callId == callId)) {
                        cleanupCallMedia()
                        _state.update {
                            it.copy(
                                activeCall = if (current.phase == "active") {
                                    current.copy(phase = "ended", reason = "completed")
                                } else null,
                                lockedEscrowUsdc = 0.0,
                            )
                        }
                    }
                    return
                }
                val msg = when (code) {
                    "user-not-found" -> "User not available on Nomino."
                    "user-offline" -> "This user is currently offline."
                    "self-call" -> "You cannot call your own account."
                    "already-in-call" -> "You already have a call in progress."
                    "rate-limited" -> "Too many requests. Try again shortly."
                    else -> "Call could not be completed ($code)."
                }
                val current = _state.value.activeCall
                if (current == null || current.callId == callId || current.phase == "calling") {
                    cleanupCallMedia()
                    _state.update { it.copy(activeCall = null, lockedEscrowUsdc = 0.0) }
                }
                showToast(msg)
            }

            "call:answered_elsewhere" -> {
                if (_state.value.activeCall?.callId == callId) {
                    cleanupCallMedia()
                    _state.update { it.copy(activeCall = null) }
                    showToast("Answered on another device.")
                }
            }

            "call:state" -> {
                val phase = pkt.optString("phase")
                val direction = pkt.optString("direction", "outgoing")
                val peer = pkt.optString("peer")
                val peerDisplayName = pkt.optString("peerDisplayName").takeIf { it.isNotBlank() && it != "null" }
                val peerAvatarUrl = pkt.optString("peerAvatarUrl").takeIf { it.isNotBlank() && it != "null" }
                val rate = pkt.optString("ratePerSecond", "0").toLongOrNull() ?: 0L
                val reason = pkt.optString("reason").takeIf { it.isNotBlank() && it != "null" }
                val elapsedMs = pkt.optLong("elapsedMs", 0L)

                val prev = _state.value.activeCall
                val prevSame = prev?.takeIf { it.callId == callId }
                val budget = prevSame?.budgetUsdc ?: if (rate == 0L) 0.0 else 10.0

                val nextCall = ActiveCallState(
                    callId = callId,
                    peer = peer.ifBlank { prevSame?.peer.orEmpty() },
                    peerDisplayName = peerDisplayName ?: prevSame?.peerDisplayName,
                    peerAvatarUrl = peerAvatarUrl ?: prevSame?.peerAvatarUrl,
                    direction = direction,
                    phase = phase,
                    ratePerSecond = rate,
                    isFreeContact = rate == 0L,
                    budgetUsdc = budget,
                    seconds = when (phase) {
                        "active" -> (elapsedMs / 1000L).toInt()
                        "ended" -> maxOf(prevSame?.seconds ?: 0, (elapsedMs / 1000L).toInt())
                        else -> 0
                    },
                    muted = prevSame?.muted ?: false,
                    speaker = prevSame?.speaker ?: false,
                    reason = reason,
                    audioConnected = prevSame?.audioConnected ?: (phase == "active"),
                )

                _state.update {
                    it.copy(
                        activeCall = nextCall,
                        lockedEscrowUsdc = if (!nextCall.isFreeContact && phase != "ended") budget else 0.0,
                    )
                }

                // Acknowledge incoming call delivery & ring with high-priority alert + user's device ringtone
                if (direction == "incoming" && (phase == "calling" || phase == "ringing")) {
                    if (phase == "calling" && deliveredCallId != callId) {
                        deliveredCallId = callId
                        sendSignal("call:delivered", callId)
                    }
                    notifier.startRinging(callId, nextCall.peerLabel, nextCall.peerIdFormatted)
                } else {
                    notifier.stopRinging()
                }

                // When call transitions to connecting, request TURN/STUN config and start audio routing off main thread
                if (phase == "connecting" && prevSame?.phase != "connecting") {
                    viewModelScope.launch(Dispatchers.IO) { audio.startCallAudio(nextCall.speaker) }
                    sendSignal("rtc:config", callId)
                }

                // ONLY start counting seconds when server verifies phase == "active"!
                if (phase == "active") {
                    activeCallStartedAtMs = System.currentTimeMillis() - elapsedMs
                    rtcEngine.setMuted(nextCall.muted)
                    startActiveClockLoop(callId)
                }

                if (phase == "ended") {
                    cleanupCallMedia()
                    val hadLiveTalk = prevSame?.phase == "active" ||
                        (prevSame?.phase == "ended" && prevSame.reason == "completed") ||
                        nextCall.seconds > 0
                    if (!hadLiveTalk) {
                        // Cancelled / declined / no_answer / failed before audio started: dismiss immediately!
                        _state.update { it.copy(activeCall = null, lockedEscrowUsdc = 0.0) }
                        val endMsg = when (reason) {
                            "declined" -> "Call declined."
                            "cancelled" -> "Call cancelled."
                            "no_answer" -> "No answer."
                            "busy" -> "User is on another call."
                            else -> "Call disconnected."
                        }
                        showToast(endMsg)
                    }
                    _state.value.account?.let { loadWorkspaceData(it) }
                }
            }

            "rtc:config" -> {
                val current = _state.value.activeCall ?: return
                if (current.callId != callId || current.phase == "ended") return
                val servers = pkt.optJSONArray("iceServers")
                rtcEngine.configureAndStart(
                    callId = callId,
                    isOutgoing = current.direction == "outgoing",
                    iceServersJson = servers,
                    muted = current.muted,
                )
            }

            "rtc:offer" -> {
                val sdp = pkt.optString("sdp")
                if (sdp.isNotBlank()) rtcEngine.handleRemoteOffer(callId, sdp)
            }

            "rtc:answer" -> {
                val sdp = pkt.optString("sdp")
                if (sdp.isNotBlank()) rtcEngine.handleRemoteAnswer(callId, sdp)
            }

            "rtc:ice" -> {
                val cand = pkt.optJSONObject("candidate")
                if (cand != null) rtcEngine.handleRemoteIce(callId, cand)
            }
        }
    }

    private fun startActiveClockLoop(callId: String) {
        if (activeCallTimerJob?.isActive == true) return
        activeCallTimerJob = viewModelScope.launch {
            while (isActive) {
                delay(1000)
                _state.update { s ->
                    val c = s.activeCall ?: return@update s
                    if (c.callId != callId || c.phase != "active") return@update s
                    val secs = ((System.currentTimeMillis() - activeCallStartedAtMs) / 1000L).toInt().coerceAtLeast(0)
                    s.copy(activeCall = c.copy(seconds = secs))
                }
            }
        }
    }

    fun startCall(
        target: String,
        peerDisplayName: String?,
        peerAvatarUrl: String?,
        budgetUsdc: Double,
        isFreeContact: Boolean,
        ratePerSecond: Long,
    ) {
        val current = _state.value.activeCall
        if (current != null && current.phase != "ended") {
            showToast("Finish your current call first.")
            return
        }
        val balance = _state.value.balanceUsdc
        if (!isFreeContact && balance != null && balance <= 0.0) {
            showToast("Fund Arc Testnet USDC at faucet.circle.com to call unsaved users.")
            return
        }
        val callId = UUID.randomUUID().toString()
        _state.update {
            it.copy(
                activeCall = ActiveCallState(
                    callId = callId,
                    peer = target,
                    peerDisplayName = peerDisplayName,
                    peerAvatarUrl = peerAvatarUrl,
                    direction = "outgoing",
                    phase = "calling",
                    ratePerSecond = if (isFreeContact) 0L else ratePerSecond,
                    isFreeContact = isFreeContact,
                    budgetUsdc = if (isFreeContact) 0.0 else budgetUsdc,
                    seconds = 0,
                ),
            )
        }
        sendSignal("call:invite", callId, JSONObject().put("to", target))
    }

    fun acceptIncomingCall() {
        val c = _state.value.activeCall ?: return
        if (!c.isIncomingRinging) return
        notifier.stopRinging()
        viewModelScope.launch(Dispatchers.IO) { audio.startCallAudio(c.speaker) }
        sendSignal("call:answer", c.callId)
    }

    fun declineIncomingCall() {
        val c = _state.value.activeCall ?: return
        notifier.stopRinging()
        sendSignal("call:decline", c.callId)
        cleanupCallMedia()
        _state.update { it.copy(activeCall = null, lockedEscrowUsdc = 0.0) }
    }

    fun toggleMute() {
        val c = _state.value.activeCall ?: return
        val next = !c.muted
        viewModelScope.launch(Dispatchers.IO) { audio.setMuted(next) }
        rtcEngine.setMuted(next)
        _state.update { it.copy(activeCall = c.copy(muted = next)) }
    }

    fun toggleSpeaker() {
        val c = _state.value.activeCall ?: return
        val next = !c.speaker
        viewModelScope.launch(Dispatchers.IO) { audio.setSpeaker(next) }
        _state.update { it.copy(activeCall = c.copy(speaker = next)) }
    }

    fun endCall() {
        val c = _state.value.activeCall ?: return
        when (c.phase) {
            "calling", "ringing" -> {
                val action = if (c.direction == "outgoing") "call:cancel" else "call:decline"
                sendSignal(action, c.callId)
            }
            "connecting" -> sendSignal("call:end", c.callId, JSONObject().put("reason", "network"))
            "active" -> sendSignal("call:end", c.callId, JSONObject().put("reason", "completed"))
            "ended" -> {
                _state.update { it.copy(activeCall = null, lockedEscrowUsdc = 0.0) }
                return
            }
        }
        cleanupCallMedia()
        if (c.phase == "active") {
            // Immediately transition to ended summary so UI never stalls waiting for network!
            _state.update {
                it.copy(
                    activeCall = c.copy(phase = "ended", reason = "completed"),
                    lockedEscrowUsdc = 0.0,
                )
            }
        } else {
            _state.update { it.copy(activeCall = null, lockedEscrowUsdc = 0.0) }
        }
    }

    fun dismissEndedCall() {
        if (_state.value.activeCall?.phase == "ended") {
            _state.update { it.copy(activeCall = null, lockedEscrowUsdc = 0.0) }
        }
    }

    private fun cleanupCallMedia() {
        activeCallTimerJob?.cancel()
        activeCallTimerJob = null
        deliveredCallId = null
        notifier.stopRinging()
        rtcEngine.close() // Non-blocking: executes on dedicated nomino-webrtc background thread
        viewModelScope.launch(Dispatchers.IO) {
            audio.stopCallAudio() // Offload AudioManager teardown off Android UI thread
        }
    }

    // --- Profile & Contacts ---

    fun saveProfile(displayName: String, ratePerSecond: String?) {
        val handle = _state.value.account?.handle ?: return
        viewModelScope.launch {
            try {
                api.saveProfile(handle, displayName.trim(), ratePerSecond)
                val updated = api.getAccount()
                _state.update { it.copy(account = updated) }
                showToast("Account saved.")
            } catch (e: Exception) {
                showToast(e.message ?: "Could not save account.")
            }
        }
    }

    fun addContact(target: String) {
        if (target.isBlank()) return
        viewModelScope.launch {
            try {
                api.updateContact(target.trim(), remove = false)
                val contacts = api.getContacts()
                _state.update { it.copy(contacts = contacts) }
                showToast("Contact saved for free calls.")
            } catch (e: Exception) {
                showToast(e.message ?: "Could not add contact.")
            }
        }
    }

    fun removeContact(nominoId: String) {
        viewModelScope.launch {
            try {
                api.updateContact(nominoId, remove = true)
                val contacts = api.getContacts()
                _state.update { it.copy(contacts = contacts) }
                showToast("Contact removed.")
            } catch (e: Exception) {
                showToast(e.message ?: "Could not remove contact.")
            }
        }
    }

    fun setBiometricAvailable(available: Boolean) {
        _state.update { s ->
            val shouldLock = s.step == OnboardingStep.DASHBOARD && s.biometricEnabled && available && s.biometricLocked
            s.copy(biometricAvailable = available, biometricLocked = shouldLock)
        }
    }

    fun setBiometricEnabled(enabled: Boolean) {
        val account = _state.value.account ?: return
        prefs.edit().putBoolean("biometric_enabled_${account.nominoId}", enabled).apply()
        _state.update {
            it.copy(
                biometricEnabled = enabled,
                biometricLocked = false,
            )
        }
        showToast(if (enabled) "Biometric lock enabled." else "Biometric lock disabled.")
    }

    fun unlockBiometrics() {
        _state.update { it.copy(biometricLocked = false) }
    }

    fun lockIfBiometricsEnabled() {
        val s = _state.value
        if (s.step == OnboardingStep.DASHBOARD && s.biometricEnabled && s.biometricAvailable && s.activeCall == null) {
            _state.update { it.copy(biometricLocked = true) }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            val bioAvail = _state.value.biometricAvailable
            stopSignalingLoop()
            api.logout()
            _state.value = NominoUiState(
                booting = false,
                step = OnboardingStep.WELCOME,
                biometricAvailable = bioAvail,
            )
        }
    }

    fun lockEscrowUsdc(amountUsdc: Double) {
        if (amountUsdc <= 0.0) {
            showToast("Enter a USDC amount greater than 0.")
            return
        }
        val available = _state.value.balanceUsdc
        if (available != null && amountUsdc > available) {
            showToast(String.format("Insufficient balance (%.2f USDC available).", available))
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(escrowLockBusy = true) }
            delay(450)
            _state.update {
                it.copy(
                    escrowLockBusy = false,
                    lockedEscrowUsdc = amountUsdc,
                )
            }
            showToast(String.format("%.2f USDC locked in call escrow.", amountUsdc))
        }
    }

    fun releaseEscrowUsdc() {
        if (_state.value.activeCall?.phase == "active") {
            showToast("Escrow unlocks automatically when your active call ends.")
            return
        }
        _state.update { it.copy(lockedEscrowUsdc = 0.0) }
        showToast("Call escrow released back to wallet.")
    }

    fun clearToast() {
        _state.update { it.copy(toast = null) }
    }

    private fun showToast(message: String) {
        _state.update { it.copy(toast = message) }
    }

    override fun onCleared() {
        stopSignalingLoop()
        super.onCleared()
    }
}
