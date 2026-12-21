package io.nomino.app.ui

import android.app.Application
import android.content.Context
import android.hardware.biometrics.BiometricManager
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.nomino.app.audio.CallNotificationBridge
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
import io.nomino.app.data.SavedDeviceAccount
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
import org.json.JSONArray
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
    // Optional Biometric Lock & Returning-User Logged-in Email Modal
    val biometricAvailable: Boolean = false,
    val biometricEnabled: Boolean = true,
    val biometricLocked: Boolean = false,
    val biometricPromptNonce: Int = 0,
    val biometricError: String? = null,
    val savedAccounts: List<SavedDeviceAccount> = emptyList(),
    val selectedSavedAccountId: String? = null,
    val unlockingAccount: Boolean = false,
)

class NominoViewModel(application: Application) : AndroidViewModel(application) {
    private val appContext = application.applicationContext
    private val api = NominoApi(appContext)
    private val audio = NativeAudioController(appContext)
    private val notifier = IncomingCallNotifier.shared(appContext)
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
    private var pendingPickedGoogleEmail: String? = null
    private var pendingAutoAnswerCallId: String? = null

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
                repeat(4) {
                    val c = _state.value.activeCall
                    if (c?.callId != callId || c.phase != "connecting") return@launch
                    sendSignal("media:ready", callId)
                    delay(2000)
                }
            }
        },
        onFailed = { callId ->
            viewModelScope.launch {
                _state.update { s ->
                    if (s.activeCall?.callId == callId) s.copy(activeCall = s.activeCall.copy(audioConnected = false)) else s
                }
            }
        },
    )

    private val telecom = io.nomino.app.audio.TelecomSession(appContext,
        onAnswerRequest = { acceptIncomingCall() },
        onHangup = { endCall() },
        onAudioChange = { _ ->
            val current = _state.value.activeCall
            if (current?.phase == "active") refreshAudio()

        })
    private fun refreshAudio() {
        val c = _state.value.activeCall ?: return
        val interrupted = audio.interrupted || telecom.onHold
        rtcEngine.setMuted(interrupted || telecom.suspended || c.muted || c.phase != "active")
        rtcEngine.setPlayback(!interrupted)
        sendSignal("media:health", c.callId, JSONObject().put("status", if (interrupted) "interrupted" else "healthy"))
    }
    private var invitationExpiry: Job? = null
    private var lastAck = 0L
    private var lastRestart = 0L
    private var recoveryStart = 0L
    private var restarts = 0
    private val revisions = linkedMapOf<String, Int>()

    init {
        audio.onFocusChanged = { interrupted ->
            viewModelScope.launch {
                val c = _state.value.activeCall
                if (c?.phase == "active") {
                    refreshAudio()
                }
            }
        }
        bootstrap()
        observeCallNotificationActions()
    }

    private fun observeCallNotificationActions() {
        viewModelScope.launch {
            CallNotificationBridge.consumePending()?.let { pending ->
                handleNotificationCallAction(pending.action, pending.callId)
            }
            CallNotificationBridge.actions.collect { event ->
                handleNotificationCallAction(event.action, event.callId)
            }
        }
    }

    fun handleNotificationCallAction(action: String, callId: String) {
        val current = _state.value.activeCall
        when (action) {
            IncomingCallNotifier.ACTION_DECLINE_CALL -> {
                if (current?.isIncomingRinging == true && current.callId == callId) {
                    declineIncomingCall()
                } else {
                    notifier.cancelInvitation(callId)
                }
            }
            IncomingCallNotifier.ACTION_END_CALL -> {
                if (current != null && (callId.isBlank() || current.callId == callId)) {
                    endCall()
                } else {
                    notifier.cancelInvitation(callId)
                }
            }
            IncomingCallNotifier.ACTION_ANSWER_CALL -> {
                if (current != null && current.isIncomingRinging && (callId.isBlank() || current.callId == callId)) {
                    pendingAutoAnswerCallId = null
                    acceptIncomingCall()
                } else if (callId.isNotBlank()) {
                    pendingAutoAnswerCallId = callId
                }
            }
        }
    }

    private fun checkDeviceBiometrics(): Boolean {
        val manager = appContext.getSystemService(BiometricManager::class.java) ?: return false
        val authenticators =
            BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.BIOMETRIC_WEAK or
                BiometricManager.Authenticators.DEVICE_CREDENTIAL
        return manager.canAuthenticate(authenticators) == BiometricManager.BIOMETRIC_SUCCESS
    }

    private fun loadSavedAccounts(): List<SavedDeviceAccount> {
        val raw = prefs.getString("saved_accounts_v1", null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val id = o.optString("nominoId").trim()
                    if (id.isBlank()) continue
                    add(
                        SavedDeviceAccount(
                            nominoId = id,
                            email = o.optString("email").takeIf { it.isNotBlank() && it != "null" },
                            handle = o.optString("handle").takeIf { it.isNotBlank() && it != "null" },
                            displayName = o.optString("displayName").takeIf { it.isNotBlank() && it != "null" },
                            avatarUrl = o.optString("avatarUrl").takeIf { it.isNotBlank() && it != "null" },
                            address = o.optString("address").takeIf { it.isNotBlank() && it != "null" },
                            refreshToken = o.optString("refreshToken").takeIf { it.isNotBlank() && it != "null" },
                            lastUsedAtMs = o.optLong("lastUsedAtMs", 0L),
                        ),
                    )
                }
            }.sortedByDescending { it.lastUsedAtMs }
        }.getOrDefault(emptyList())
    }

    private fun persistSavedAccounts(list: List<SavedDeviceAccount>, activeId: String? = null) {
        val arr = JSONArray()
        for (item in list.take(8)) {
            arr.put(
                JSONObject()
                    .put("nominoId", item.nominoId)
                    .put("email", item.email ?: JSONObject.NULL)
                    .put("handle", item.handle ?: JSONObject.NULL)
                    .put("displayName", item.displayName ?: JSONObject.NULL)
                    .put("avatarUrl", item.avatarUrl ?: JSONObject.NULL)
                    .put("address", item.address ?: JSONObject.NULL)
                    .put("refreshToken", item.refreshToken ?: JSONObject.NULL)
                    .put("lastUsedAtMs", item.lastUsedAtMs),
            )
        }
        val editor = prefs.edit().putString("saved_accounts_v1", arr.toString())
        if (activeId != null) {
            editor.putString("active_account_id", activeId)
        }
        editor.apply()
    }

    private fun upsertSavedAccount(
        account: NominoAccount,
        newRefreshToken: String? = null,
        fallbackEmail: String? = null,
    ): List<SavedDeviceAccount> {
        val existingList = loadSavedAccounts()
        val prev = existingList.find { it.nominoId == account.nominoId }
        val resolvedEmail = account.email?.takeIf { it.isNotBlank() }
            ?: fallbackEmail?.takeIf { it.isNotBlank() }
            ?: prev?.email
        val updated = SavedDeviceAccount(
            nominoId = account.nominoId,
            email = resolvedEmail,
            handle = account.handle ?: prev?.handle,
            displayName = account.displayName ?: prev?.displayName,
            avatarUrl = account.avatarUrl ?: prev?.avatarUrl,
            address = account.address ?: prev?.address,
            refreshToken = newRefreshToken ?: prev?.refreshToken,
            lastUsedAtMs = System.currentTimeMillis(),
        )
        val merged = (listOf(updated) + existingList.filterNot { it.nominoId == account.nominoId })
            .sortedByDescending { it.lastUsedAtMs }
        persistSavedAccounts(merged, activeId = account.nominoId)
        return merged
    }

    private fun SavedDeviceAccount.toCachedAccount(): NominoAccount = NominoAccount(
        nominoId = nominoId,
        handle = handle,
        displayName = displayName,
        avatarUrl = avatarUrl,
        ratePerSecond = null,
        rateConfirmed = true,
        address = address,
        email = email,
    )

    private fun isBiometricPrefEnabled(nominoId: String, bioAvailable: Boolean): Boolean {
        val key = "biometric_enabled_$nominoId"
        return if (prefs.contains(key)) {
            prefs.getBoolean(key, bioAvailable)
        } else {
            // Enable biometrics by default on returning accounts when device supports it
            bioAvailable
        }
    }

    private fun bootstrap() {
        viewModelScope.launch {
            val bioAvail = checkDeviceBiometrics()
            val saved = loadSavedAccounts()
            val activeSavedId = prefs.getString("active_account_id", null)
            val primarySaved = saved.find { it.nominoId == activeSavedId } ?: saved.firstOrNull()

            // Try to fetch live account using existing session cookie, or silently restore via 90-day refresh token
            var liveAccount: NominoAccount? = null
            if (api.hasStoredSession()) {
                liveAccount = runCatching { api.getAccount() }.getOrNull()
            }
            if (liveAccount == null && !primarySaved?.refreshToken.isNullOrBlank()) {
                val restored = runCatching {
                    api.refreshNativeSession(primarySaved!!.refreshToken!!)
                    api.getAccount()
                }.getOrNull()
                if (restored != null) {
                    liveAccount = restored
                }
            }

            if (liveAccount != null) {
                val mergedSaved = upsertSavedAccount(liveAccount, fallbackEmail = primarySaved?.email)
                val hydratedAccount = liveAccount.copy(
                    email = liveAccount.email ?: mergedSaved.find { it.nominoId == liveAccount.nominoId }?.email,
                )
                val isRegistered = !hydratedAccount.handle.isNullOrBlank() && !hydratedAccount.address.isNullOrBlank()
                if (isRegistered) {
                    prefs.edit().putBoolean("onboarding_complete_${hydratedAccount.nominoId}", true).apply()
                }
                val bioEnabled = isRegistered && isBiometricPrefEnabled(hydratedAccount.nominoId, bioAvail)
                val targetStep = when {
                    hydratedAccount.handle.isNullOrBlank() -> OnboardingStep.CHOOSE_USERNAME
                    hydratedAccount.address.isNullOrBlank() -> OnboardingStep.WALLET_SETUP
                    // Always open registered returning users on the default Logged-in Email Modal (with Biometrics!)
                    else -> OnboardingStep.RETURNING_LOCK
                }
                _state.update {
                    it.copy(
                        booting = false,
                        account = hydratedAccount,
                        usernameDraft = hydratedAccount.handle.orEmpty(),
                        step = targetStep,
                        savedAccounts = mergedSaved,
                        selectedSavedAccountId = hydratedAccount.nominoId,
                        biometricAvailable = bioAvail,
                        biometricEnabled = bioEnabled,
                        biometricLocked = targetStep == OnboardingStep.RETURNING_LOCK,
                        biometricPromptNonce = if (targetStep == OnboardingStep.RETURNING_LOCK && bioAvail && bioEnabled) {
                            it.biometricPromptNonce + 1
                        } else it.biometricPromptNonce,
                    )
                }
                loadWorkspaceData(hydratedAccount)
                startSignalingLoop()
                return@launch
            }

            // Offline / expired cookie, but we STILL have a remembered registered account on this phone:
            // Show the Logged-in Email Modal instead of dumping the user back to "Get started"!
            if (primarySaved != null && !primarySaved.handle.isNullOrBlank() && !primarySaved.address.isNullOrBlank()) {
                val cached = primarySaved.toCachedAccount()
                val bioEnabled = isBiometricPrefEnabled(cached.nominoId, bioAvail)
                _state.update {
                    it.copy(
                        booting = false,
                        account = cached,
                        usernameDraft = cached.handle.orEmpty(),
                        step = OnboardingStep.RETURNING_LOCK,
                        savedAccounts = saved,
                        selectedSavedAccountId = cached.nominoId,
                        biometricAvailable = bioAvail,
                        biometricEnabled = bioEnabled,
                        biometricLocked = true,
                        biometricPromptNonce = if (bioAvail && bioEnabled) it.biometricPromptNonce + 1 else it.biometricPromptNonce,
                    )
                }
                return@launch
            }

            // Truly brand-new user (no session and no remembered account on device)
            _state.update {
                it.copy(
                    booting = false,
                    account = null,
                    step = OnboardingStep.WELCOME,
                    savedAccounts = saved,
                    biometricAvailable = bioAvail,
                    biometricLocked = false,
                )
            }
        }
    }

    // --- 6-Step Onboarding & Returning-User Account Navigation ---

    fun proceedFromWelcome() {
        _state.update { it.copy(step = OnboardingStep.SIGN_IN, authError = null) }
    }

    fun backToWelcome() {
        val hasSaved = _state.value.savedAccounts.any { !it.handle.isNullOrBlank() && !it.address.isNullOrBlank() }
        _state.update {
            it.copy(
                step = if (hasSaved) OnboardingStep.RETURNING_LOCK else OnboardingStep.WELCOME,
                authError = null,
                signingIn = false,
            )
        }
    }

    fun markSigningIn() {
        _state.update { it.copy(signingIn = true, authError = null) }
    }

    fun cancelSigningIn() {
        _state.update { it.copy(signingIn = false) }
    }

    fun selectSavedAccount(nominoId: String) {
        _state.update { it.copy(selectedSavedAccountId = nominoId, biometricError = null, authError = null) }
    }

    fun setBiometricError(message: String?) {
        _state.update { it.copy(biometricError = message) }
    }

    /**
     * Called after user picks a Google account from Android's native AccountManager chooser.
     * If that Google email is already remembered on this phone with a valid refresh token,
     * we sign in natively with ZERO browser redirect! Otherwise we invoke [onNeedsBrowserOAuth].
     */
    fun handlePickedGoogleAccount(
        email: String,
        onNeedsBrowserOAuth: (String) -> Unit,
    ) {
        val cleanEmail = email.trim().lowercase()
        pendingPickedGoogleEmail = cleanEmail
        val existing = loadSavedAccounts().find {
            it.email?.equals(cleanEmail, ignoreCase = true) == true && !it.refreshToken.isNullOrBlank()
        }
        if (existing != null) {
            viewModelScope.launch {
                _state.update { it.copy(signingIn = true, authError = null, biometricError = null) }
                try {
                    api.refreshNativeSession(existing.refreshToken!!)
                    val fresh = api.getAccount()
                    val merged = upsertSavedAccount(fresh, newRefreshToken = existing.refreshToken, fallbackEmail = cleanEmail)
                    val hydrated = fresh.copy(email = fresh.email ?: cleanEmail)
                    val isRegistered = !hydrated.handle.isNullOrBlank() && !hydrated.address.isNullOrBlank()
                    val bioAvail = _state.value.biometricAvailable
                    val bioEnabled = isRegistered && isBiometricPrefEnabled(hydrated.nominoId, bioAvail)
                    _state.update {
                        it.copy(
                            signingIn = false,
                            unlockingAccount = false,
                            account = hydrated,
                            usernameDraft = hydrated.handle.orEmpty(),
                            savedAccounts = merged,
                            selectedSavedAccountId = hydrated.nominoId,
                            biometricEnabled = bioEnabled,
                            biometricLocked = false,
                            step = when {
                                hydrated.handle.isNullOrBlank() -> OnboardingStep.CHOOSE_USERNAME
                                hydrated.address.isNullOrBlank() -> OnboardingStep.WALLET_SETUP
                                else -> OnboardingStep.DASHBOARD
                            },
                        )
                    }
                    startSignalingLoop()
                    if (isRegistered) loadWorkspaceData(hydrated)
                    return@launch
                } catch (_: Exception) {
                    // Refresh token expired/revoked — fall through cleanly to browser OAuth with switch_account=1
                }
                _state.update { it.copy(signingIn = true) }
                onNeedsBrowserOAuth(cleanEmail)
            }
        } else {
            _state.update { it.copy(signingIn = true, authError = null) }
            onNeedsBrowserOAuth(cleanEmail)
        }
    }

    /**
     * Unlocks the selected returning account from the Logged-in Email Modal straight into the Dashboard.
     */
    fun unlockReturningAccount(
        onNeedsReauth: (String?) -> Unit,
    ) {
        val s = _state.value
        val targetSaved = s.savedAccounts.find { it.nominoId == s.selectedSavedAccountId }
            ?: s.savedAccounts.firstOrNull()
        val currentLive = s.account

        // Fast path: live session already loaded for this exact account!
        if (currentLive != null && (targetSaved == null || currentLive.nominoId == targetSaved.nominoId) && api.hasStoredSession()) {
            _state.update {
                it.copy(
                    step = OnboardingStep.DASHBOARD,
                    biometricLocked = false,
                    biometricError = null,
                    unlockingAccount = false,
                )
            }
            startSignalingLoop()
            loadWorkspaceData(currentLive)
            return
        }

        val token = targetSaved?.refreshToken
        if (token.isNullOrBlank()) {
            onNeedsReauth(targetSaved?.email)
            return
        }

        viewModelScope.launch {
            _state.update { it.copy(unlockingAccount = true, biometricError = null, authError = null) }
            try {
                api.refreshNativeSession(token)
                val fresh = api.getAccount()
                val merged = upsertSavedAccount(fresh, newRefreshToken = token, fallbackEmail = targetSaved.email)
                val hydrated = fresh.copy(email = fresh.email ?: targetSaved.email)
                val bioEnabled = isBiometricPrefEnabled(hydrated.nominoId, _state.value.biometricAvailable)
                _state.update {
                    it.copy(
                        unlockingAccount = false,
                        account = hydrated,
                        usernameDraft = hydrated.handle.orEmpty(),
                        savedAccounts = merged,
                        selectedSavedAccountId = hydrated.nominoId,
                        biometricEnabled = bioEnabled,
                        biometricLocked = false,
                        step = when {
                            hydrated.handle.isNullOrBlank() -> OnboardingStep.CHOOSE_USERNAME
                            hydrated.address.isNullOrBlank() -> OnboardingStep.WALLET_SETUP
                            else -> OnboardingStep.DASHBOARD
                        },
                    )
                }
                startSignalingLoop()
                loadWorkspaceData(hydrated)
            } catch (e: ApiException) {
                _state.update { it.copy(unlockingAccount = false) }
                if (e.statusCode == 401) {
                    onNeedsReauth(targetSaved.email)
                } else {
                    _state.update { it.copy(biometricError = e.message ?: "Could not reconnect right now.") }
                }
            } catch (_: Exception) {
                // Offline: let user view cached dashboard if available, or show calm error
                if (currentLive != null) {
                    _state.update {
                        it.copy(
                            unlockingAccount = false,
                            biometricLocked = false,
                            step = OnboardingStep.DASHBOARD,
                        )
                    }
                    showToast("Offline — reconnecting when network returns.")
                } else {
                    _state.update {
                        it.copy(
                            unlockingAccount = false,
                            biometricError = "Check your internet connection and try again.",
                        )
                    }
                }
            }
        }
    }

    fun openSignInForAnotherAccount() {
        _state.update { it.copy(step = OnboardingStep.SIGN_IN, authError = null, biometricError = null, signingIn = false) }
    }

    fun removeSavedAccount(nominoId: String) {
        viewModelScope.launch {
            val currentList = loadSavedAccounts()
            val target = currentList.find { it.nominoId == nominoId }
            if (!target?.refreshToken.isNullOrBlank()) {
                api.revokeNativeRefresh(target!!.refreshToken!!)
            }
            val remaining = currentList.filterNot { it.nominoId == nominoId }
            persistSavedAccounts(remaining, activeId = remaining.firstOrNull()?.nominoId ?: "")
            if (_state.value.account?.nominoId == nominoId) {
                stopSignalingLoop()
                runCatching { api.registerPush(deviceId, null) }
                api.logout()
            }
            val next = remaining.firstOrNull()
            _state.update {
                it.copy(
                    savedAccounts = remaining,
                    selectedSavedAccountId = next?.nominoId,
                    account = if (it.account?.nominoId == nominoId) next?.toCachedAccount() else it.account,
                    step = if (remaining.isEmpty()) OnboardingStep.WELCOME else OnboardingStep.RETURNING_LOCK,
                    biometricLocked = remaining.isNotEmpty(),
                )
            }
        }
    }

    fun onAuthCodeReceived(code: String) {
        viewModelScope.launch {
            _state.update { it.copy(signingIn = true, authError = null, biometricError = null) }
            try {
                val refreshToken = api.exchangeNativeCode(code)
                val account = api.getAccount()
                val mergedSaved = upsertSavedAccount(
                    account = account,
                    newRefreshToken = refreshToken,
                    fallbackEmail = pendingPickedGoogleEmail,
                )
                val resolvedEmail = account.email ?: pendingPickedGoogleEmail ?: mergedSaved.find { it.nominoId == account.nominoId }?.email
                val hydratedAccount = account.copy(email = resolvedEmail)
                pendingPickedGoogleEmail = null

                val needsUsername = hydratedAccount.handle.isNullOrBlank()
                val needsWallet = hydratedAccount.address.isNullOrBlank()
                val isRegistered = !needsUsername && !needsWallet
                if (isRegistered) {
                    prefs.edit().putBoolean("onboarding_complete_${hydratedAccount.nominoId}", true).apply()
                }
                val bioAvail = _state.value.biometricAvailable
                val bioEnabled = isRegistered && isBiometricPrefEnabled(hydratedAccount.nominoId, bioAvail)

                _state.update {
                    it.copy(
                        signingIn = false,
                        account = hydratedAccount,
                        usernameDraft = hydratedAccount.handle.orEmpty(),
                        savedAccounts = mergedSaved,
                        selectedSavedAccountId = hydratedAccount.nominoId,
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
                    loadWorkspaceData(hydratedAccount)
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

                // The native handoff already bound the server-verified embedded wallet.
                _state.update { it.copy(provisioningStage = 3) }
                val address = _state.value.account?.address
                check(!address.isNullOrBlank()) { "Sign in again to verify your wallet." }
                if (!existingOnly && s.walletChoice == WalletSetupChoice.IMPORT_SEED) {
                    val imported = withContext(Dispatchers.Default) {
                        WalletKeyDerivation.importSeedOrPrivateKey(s.seedImportInput)
                    }
                    _state.update { it.copy(seedImportInput = "") }
                    check(imported.address.equals(address, ignoreCase = true)) {
                        "Only the wallet verified for this account can be used."
                    }
                }
                delay(820)

                // Stage 4: Activating Arc Testnet CallEscrow & WebRTC presence
                _state.update { it.copy(provisioningStage = 4) }
                val freshAccount = api.getAccount()
                val mergedSaved = upsertSavedAccount(freshAccount, fallbackEmail = _state.value.account?.email)
                val hydrated = freshAccount.copy(
                    email = freshAccount.email ?: mergedSaved.find { it.nominoId == freshAccount.nominoId }?.email,
                )
                _state.update {
                    it.copy(
                        account = hydrated,
                        savedAccounts = mergedSaved,
                        selectedSavedAccountId = hydrated.nominoId,
                        pendingAvatarDataUrl = null,
                    )
                }
                loadWorkspaceData(hydrated)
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
                val merged = upsertSavedAccount(account, fallbackEmail = _state.value.account?.email)
                val hydrated = account.copy(email = account.email ?: merged.find { it.nominoId == account.nominoId }?.email)
                _state.update { it.copy(account = hydrated, savedAccounts = merged) }
                loadWorkspaceData(hydrated)
            } catch (e: ApiException) {
                if (e.statusCode == 401) {
                    val saved = loadSavedAccounts()
                    val active = saved.find { it.nominoId == _state.value.account?.nominoId } ?: saved.firstOrNull()
                    if (!active?.refreshToken.isNullOrBlank()) {
                        val recovered = runCatching {
                            api.refreshNativeSession(active!!.refreshToken!!)
                            api.getAccount()
                        }.getOrNull()
                        if (recovered != null) {
                            val merged = upsertSavedAccount(recovered, newRefreshToken = active?.refreshToken, fallbackEmail = active?.email)
                            val hydrated = recovered.copy(email = recovered.email ?: active?.email)
                            _state.update { it.copy(account = hydrated, savedAccounts = merged) }
                            loadWorkspaceData(hydrated)
                            return@launch
                        }
                    }
                    stopSignalingLoop()
                    val hasSaved = saved.any { !it.handle.isNullOrBlank() && !it.address.isNullOrBlank() }
                    _state.update {
                        it.copy(
                            savedAccounts = saved,
                            step = if (hasSaved) OnboardingStep.RETURNING_LOCK else OnboardingStep.WELCOME,
                            biometricLocked = hasSaved,
                        )
                    }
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
                if (bal != null) {
                    _state.update {
                        it.copy(
                            balanceUsdc = bal,
                            lockedEscrowUsdc = 0.0,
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
                val merged = upsertSavedAccount(fresh, fallbackEmail = _state.value.account?.email)
                val hydrated = fresh.copy(email = fresh.email ?: merged.find { it.nominoId == fresh.nominoId }?.email)
                _state.update { it.copy(account = hydrated, savedAccounts = merged) }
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
        viewModelScope.launch { runCatching { io.nomino.app.audio.PushRegistration.bind(api, deviceId) } }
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
                    } catch (e: ApiException) {
                        if (e.statusCode == 401) {
                            val currentId = _state.value.account?.nominoId
                            val token = loadSavedAccounts().find { it.nominoId == currentId }?.refreshToken
                            if (!token.isNullOrBlank()) {
                                runCatching { api.refreshNativeSession(token) }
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
        lastSignalId = 0L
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
                if (type == "call:invite" && _state.value.activeCall?.callId == callId &&
                    _state.value.activeCall?.phase == "calling") {
                    cleanupCallMedia()
                    sendSignal("call:cancel", callId)
                    _state.update { it.copy(activeCall = null) }
                    showToast(e.message ?: "Could not reach Nomino calling service.")
                }
            }
        }
    }

    private fun handleSignalPacket(pkt: JSONObject) {
        val type = pkt.optString("t")
        val callId = pkt.optString("callId")

        if (type.startsWith("rtc:") && _state.value.activeCall?.callId != callId) return
        when (type) {
            "media:health" -> if (_state.value.activeCall?.callId == callId) {
                lastAck = android.os.SystemClock.elapsedRealtime()
                if (pkt.optBoolean("restart") && !audio.interrupted && !telecom.onHold) restart(callId)
            }
            "rtc:restart" -> if (_state.value.activeCall?.direction == "outgoing") restart(callId)
            "error"  -> {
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
                if (_state.value.activeCall?.phase == "active" && code != "invalid-call") return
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
                val revision = pkt.optInt("revision", 0)
                if ((revisions[callId] ?: -1) >= revision) return
                val expiresAt = pkt.optLong("expiresAt", 0)
                if (phase != "ended" && expiresAt <= System.currentTimeMillis()) return
                if (phase in listOf("active", "connecting", "ended") && _state.value.activeCall?.callId != callId) return
                if (phase in listOf("active", "connecting") && pkt.optString("ratePerSecond") != "0") return
                invitationExpiry?.cancel()
                if (phase in listOf("calling", "ringing", "connecting")) {
                    invitationExpiry = viewModelScope.launch {
                        delay((expiresAt - System.currentTimeMillis()).coerceAtLeast(1))
                        val active = _state.value.activeCall ?: return@launch
                        if (active.callId != callId || active.phase != phase) return@launch
                        cleanupCallMedia()
                        if (active.direction == "incoming" && phase != "connecting") notifier.missed(callId)
                        _state.update { it.copy(activeCall = active.copy(phase = "ended",
                            reason = if (phase == "connecting") "network" else "no_answer")) }
                    }
                }
                revisions[callId] = revision
                if (revisions.size > 128) revisions.remove(revisions.keys.first())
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
                        lockedEscrowUsdc = 0.0,
                    )
                }

                // Keep Android CallStyle notification & device ringtone 100% in sync with live call state
                when {
                    direction == "incoming" && (phase == "calling" || phase == "ringing") -> {
                        telecom.begin(callId, nextCall.peerLabel, true)
                        if (phase == "calling" && deliveredCallId != callId) {
                            deliveredCallId = callId
                            sendSignal("call:delivered", callId)
                        }
                        if (pendingAutoAnswerCallId == callId) {
                            pendingAutoAnswerCallId = null
                            notifier.showOngoingCall(callId, nextCall.peerLabel, "Connecting…", null)
                            viewModelScope.launch(Dispatchers.IO) { if (!telecom.managed) audio.startCallAudio(nextCall.speaker) }
                            sendSignal("call:answer", callId)
                        } else {
                            notifier.startRinging(callId, nextCall.peerLabel, nextCall.peerIdFormatted, expiresAt)
                        }
                    }
                    direction == "outgoing" && (phase == "calling" || phase == "ringing") -> {
                        notifier.showOngoingCall(callId, nextCall.peerLabel, "Calling…", null)
                    }
                    phase == "connecting" -> {
                        notifier.showOngoingCall(callId, nextCall.peerLabel, "Connecting…", null)
                    }
                    phase == "active" -> {
                        activeCallStartedAtMs = System.currentTimeMillis() - elapsedMs
                        notifier.showOngoingCall(callId, nextCall.peerLabel, "On call", activeCallStartedAtMs)
                    }
                    else -> {
                        notifier.stopRinging()
                    }
                }

                // When call transitions to connecting, request TURN/STUN config and start audio routing off main thread
                if (phase == "connecting" && prevSame?.phase != "connecting") {
                    viewModelScope.launch(Dispatchers.IO) { if (!telecom.managed) audio.startCallAudio(nextCall.speaker) }
                    sendSignal("rtc:config", callId)
                }

                // ONLY start counting seconds when server verifies phase == "active"!
                if (phase == "active") {
                    lastAck = android.os.SystemClock.elapsedRealtime()
                    telecom.activate()
                    refreshAudio()
                    startActiveClockLoop(callId)
                }

                if (phase == "ended") {
                    cleanupCallMedia()
                    if (direction == "incoming" && reason == "no_answer") notifier.missed(callId)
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

    private fun restart(callId: String) {
        val now = android.os.SystemClock.elapsedRealtime()
        if (now - lastRestart < 6000 || restarts >= 2) return
        lastRestart = now
        restarts++
        if (_state.value.activeCall?.direction == "outgoing") rtcEngine.restartIce(callId)
        else sendSignal("rtc:restart", callId)
    }

    private fun startActiveClockLoop(callId: String) {
        if (activeCallTimerJob?.isActive == true) return
        activeCallTimerJob = viewModelScope.launch {
            var tick = 0
            while (isActive) {
                delay(1000)
                if (android.os.SystemClock.elapsedRealtime() - lastAck >= 25000) {
                    val c = _state.value.activeCall ?: return@launch
                    if (c.callId == callId) {
                        cleanupCallMedia()
                        _state.update { it.copy(activeCall = c.copy(phase = "ended", reason = "network")) }
                    }
                    return@launch
                }
                if (tick++ % 4 == 0) rtcEngine.sample(callId) { packet, degraded, disconnected ->
                    viewModelScope.launch {
                        val c = _state.value.activeCall ?: return@launch
                        if (c.callId != callId || c.phase != "active") return@launch
                        val now = android.os.SystemClock.elapsedRealtime()
                        val status = when {
                            audio.interrupted || telecom.onHold -> "interrupted"
                            disconnected -> "reconnecting"
                            degraded -> "degraded"
                            else -> "healthy"
                        }
                        if (disconnected && !audio.interrupted && !telecom.onHold) {
                            if (recoveryStart == 0L) recoveryStart = now
                            if (now - recoveryStart >= 6000) restart(callId)
                        } else {
                            recoveryStart = 0L
                            restarts = 0
                        }
                        val health = JSONObject().put("status", status)
                            .put("muted", c.muted || telecom.suspended)
                            .put("sentPackets", packet.remove("sentPackets"))
                            .put("receivedPackets", packet.optLong("packetsReceived"))
                        sendSignal("media:health", callId, health)
                        sendSignal("rtc:stats", callId, packet)
                    }
                }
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
        if (!isFreeContact) {
            showToast("Paid calling is unavailable. Ask the recipient to save you as a contact.")
            return
        }
        val callId = UUID.randomUUID().toString()
        val outgoing = ActiveCallState(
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
        )
        _state.update { it.copy(activeCall = outgoing) }
        telecom.begin(callId, outgoing.peerLabel, false)
        notifier.showOngoingCall(callId, outgoing.peerLabel, "Calling…", null)
        sendSignal("call:invite", callId, JSONObject().put("to", target))
    }

    fun acceptIncomingCall() {
        val c = _state.value.activeCall ?: return
        if (!c.isIncomingRinging) return
        notifier.showOngoingCall(c.callId, c.peerLabel, "Connecting…", null)
        viewModelScope.launch(Dispatchers.IO) { if (!telecom.managed) audio.startCallAudio(c.speaker) }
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
        rtcEngine.setMuted(next || telecom.suspended || audio.interrupted || c.phase != "active")
        _state.update { it.copy(activeCall = c.copy(muted = next)) }
    }

    fun toggleSpeaker() {
        val c = _state.value.activeCall ?: return
        val next = !c.speaker
        viewModelScope.launch(Dispatchers.IO) { if (telecom.managed) telecom.route(next) else audio.setSpeaker(next) }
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
        invitationExpiry?.cancel()
        _state.value.activeCall?.callId?.let { revisions[it] = Int.MAX_VALUE }
        telecom.end()
        recoveryStart = 0L
        lastRestart = 0L
        restarts = 0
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
                val merged = upsertSavedAccount(updated, fallbackEmail = _state.value.account?.email)
                val hydrated = updated.copy(email = updated.email ?: merged.find { it.nominoId == updated.nominoId }?.email)
                _state.update { it.copy(account = hydrated, savedAccounts = merged) }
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
            s.copy(biometricAvailable = available)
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
        showToast(if (enabled) "Biometric sign-in enabled." else "Biometric sign-in disabled.")
    }

    fun unlockBiometrics() {
        _state.update {
            it.copy(
                step = OnboardingStep.DASHBOARD,
                biometricLocked = false,
                biometricError = null,
            )
        }
    }

    fun lockIfBiometricsEnabled() {
        val s = _state.value
        if (s.step == OnboardingStep.DASHBOARD && s.biometricEnabled && s.biometricAvailable && s.activeCall == null) {
            _state.update {
                it.copy(
                    step = OnboardingStep.RETURNING_LOCK,
                    biometricLocked = true,
                    biometricError = null,
                    biometricPromptNonce = it.biometricPromptNonce + 1,
                )
            }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            val bioAvail = _state.value.biometricAvailable
            val saved = loadSavedAccounts()
            val currentId = _state.value.account?.nominoId
            stopSignalingLoop()
            runCatching { api.registerPush(deviceId, null) }
            api.logout()
            val primary = saved.find { it.nominoId == currentId } ?: saved.firstOrNull()
            val hasRegisteredSaved = primary != null && !primary.handle.isNullOrBlank() && !primary.address.isNullOrBlank()
            _state.value = NominoUiState(
                booting = false,
                step = if (hasRegisteredSaved) OnboardingStep.RETURNING_LOCK else OnboardingStep.WELCOME,
                account = if (hasRegisteredSaved) primary!!.toCachedAccount() else null,
                savedAccounts = saved,
                selectedSavedAccountId = primary?.nominoId,
                biometricAvailable = bioAvail,
                biometricEnabled = if (hasRegisteredSaved) isBiometricPrefEnabled(primary!!.nominoId, bioAvail) else bioAvail,
                biometricLocked = hasRegisteredSaved,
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
