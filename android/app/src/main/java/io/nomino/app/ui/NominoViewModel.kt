package io.nomino.app.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.nomino.app.audio.NativeAudioController
import io.nomino.app.data.ApiException
import io.nomino.app.data.CreatorPreview
import io.nomino.app.data.NominoAccount
import io.nomino.app.data.NominoApi
import io.nomino.app.data.NominoContact
import io.nomino.app.data.NominoRecent
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class WorkspaceTab { HOME, CALLS, WALLET, ACCOUNT }

data class ActiveCallSession(
    val target: String,
    val rateLabel: String,
    val isFree: Boolean,
    val muted: Boolean = false,
    val speaker: Boolean = false,
    val elapsedSeconds: Int = 0,
    val statusText: String = "Connecting audio route…",
)

data class NominoUiState(
    val booting: Boolean = true,
    val signingIn: Boolean = false,
    val authError: String? = null,
    val account: NominoAccount? = null,
    val balanceUsdc: Double? = null,
    val contacts: List<NominoContact> = emptyList(),
    val recents: List<NominoRecent> = emptyList(),
    val selectedTab: WorkspaceTab = WorkspaceTab.HOME,
    val usernameDraft: String = "",
    val usernameVerdict: String? = null,
    val usernameAvailable: Boolean = false,
    val usernameBusy: Boolean = false,
    val toastMessage: String? = null,
    val refreshing: Boolean = false,
    val lookupPreview: CreatorPreview? = null,
    val lookupBusy: Boolean = false,
    val activeCall: ActiveCallSession? = null,
)

private val USERNAME_REGEX = Regex("^[a-z0-9_]{3,20}$")

class NominoViewModel(application: Application) : AndroidViewModel(application) {
    private val api = NominoApi(application)
    private val audio = NativeAudioController(application)

    private val _state = MutableStateFlow(NominoUiState())
    val state: StateFlow<NominoUiState> = _state.asStateFlow()

    private var usernameCheckJob: Job? = null
    private var callTimerJob: Job? = null

    init {
        restoreSession()
    }

    fun restoreSession() {
        viewModelScope.launch {
            if (!api.hasStoredSession()) {
                _state.update { it.copy(booting = false, account = null) }
                return@launch
            }
            _state.update { it.copy(booting = true, authError = null) }
            try {
                loadAccountAndWorkspace()
            } catch (e: ApiException) {
                if (e.statusCode == 401) {
                    api.logout()
                    _state.update { it.copy(booting = false, account = null) }
                } else {
                    _state.update { it.copy(booting = false, authError = e.message) }
                }
            } catch (_: Exception) {
                _state.update { it.copy(booting = false, authError = "Could not reach Nomino right now.") }
            }
        }
    }

    fun onAuthCodeReceived(code: String) {
        viewModelScope.launch {
            _state.update { it.copy(signingIn = true, authError = null) }
            try {
                api.exchangeNativeCode(code)
                loadAccountAndWorkspace()
                _state.update { it.copy(signingIn = false, toastMessage = "Signed in to Nomino.") }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        signingIn = false,
                        booting = false,
                        authError = e.message ?: "Sign-in could not be completed. Please try again.",
                    )
                }
            }
        }
    }

    private suspend fun loadAccountAndWorkspace() {
        val acc = api.getAccount()
        val contacts = runCatching { api.getContacts() }.getOrDefault(emptyList())
        val recents = runCatching { api.getRecents() }.getOrDefault(emptyList())
        val balance = acc.address?.let { api.getArcUsdcBalance(it) }
        _state.update {
            it.copy(
                booting = false,
                refreshing = false,
                authError = null,
                account = acc,
                contacts = contacts,
                recents = recents,
                balanceUsdc = balance,
            )
        }
    }

    fun refreshWorkspace() {
        viewModelScope.launch {
            _state.update { it.copy(refreshing = true) }
            runCatching { loadAccountAndWorkspace() }
                .onFailure { err ->
                    _state.update {
                        it.copy(refreshing = false, toastMessage = err.message ?: "Could not refresh account.")
                    }
                }
        }
    }

    fun selectTab(tab: WorkspaceTab) {
        _state.update { it.copy(selectedTab = tab) }
    }

    fun onUsernameChange(input: String) {
        val clean = input.lowercase().filter { it.isLetterOrDigit() || it == '_' }.take(20)
        _state.update {
            it.copy(
                usernameDraft = clean,
                usernameAvailable = false,
                usernameVerdict = when {
                    clean.isEmpty() -> null
                    !USERNAME_REGEX.matches(clean) -> "Use 3–20 lowercase letters, numbers, or underscores."
                    else -> "Checking…"
                },
            )
        }
        usernameCheckJob?.cancel()
        if (!USERNAME_REGEX.matches(clean)) return
        usernameCheckJob = viewModelScope.launch {
            delay(320)
            try {
                val res = api.checkUsername(clean)
                _state.update {
                    if (it.usernameDraft != clean) it
                    else it.copy(
                        usernameAvailable = res.available,
                        usernameVerdict = if (res.available) "Available." else "That username is not available.",
                    )
                }
            } catch (_: Exception) {
                _state.update { it.copy(usernameVerdict = "Could not check availability.") }
            }
        }
    }

    fun claimUsername() {
        val name = _state.value.usernameDraft
        if (!USERNAME_REGEX.matches(name)) return
        viewModelScope.launch {
            _state.update { it.copy(usernameBusy = true) }
            try {
                api.claimUsername(name)
                loadAccountAndWorkspace()
                _state.update { it.copy(usernameBusy = false, toastMessage = "@$name claimed!") }
            } catch (e: Exception) {
                _state.update {
                    it.copy(usernameBusy = false, usernameVerdict = e.message ?: "Could not claim username.")
                }
            }
        }
    }

    fun saveProfile(displayName: String, ratePerMinuteUsd: String) {
        val current = _state.value.account ?: return
        val handle = current.handle.orEmpty()
        val parsedMin = ratePerMinuteUsd.toDoubleOrNull()
        val ratePerSec = if (parsedMin != null && parsedMin > 0.0) {
            val units = Math.round((parsedMin * 1_000_000.0) / 60.0).coerceIn(1L, 1_000_000_000L)
            units.toString()
        } else {
            null
        }
        viewModelScope.launch {
            try {
                api.saveProfile(handle = handle, displayName = displayName.trim(), ratePerSecond = ratePerSec)
                loadAccountAndWorkspace()
                _state.update { it.copy(toastMessage = "Profile & call rate saved.") }
            } catch (e: Exception) {
                _state.update { it.copy(toastMessage = e.message ?: "Could not save profile.") }
            }
        }
    }

    fun addContact(target: String) {
        val clean = target.trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            try {
                api.updateContact(clean, remove = false)
                loadAccountAndWorkspace()
                _state.update { it.copy(toastMessage = "Saved $clean to Contacts (free calls).") }
            } catch (e: Exception) {
                _state.update { it.copy(toastMessage = e.message ?: "Could not add contact.") }
            }
        }
    }

    fun removeContact(target: String) {
        viewModelScope.launch {
            try {
                api.updateContact(target, remove = true)
                loadAccountAndWorkspace()
                _state.update { it.copy(toastMessage = "Contact removed.") }
            } catch (e: Exception) {
                _state.update { it.copy(toastMessage = e.message ?: "Could not remove contact.") }
            }
        }
    }

    fun lookupTarget(raw: String) {
        val clean = raw.trim()
        if (clean.length < 3) {
            _state.update { it.copy(lookupPreview = null, lookupBusy = false) }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(lookupBusy = true) }
            val preview = runCatching { api.lookupCreator(clean) }.getOrNull()
            _state.update { it.copy(lookupBusy = false, lookupPreview = preview) }
        }
    }

    fun startCall(target: String, isFree: Boolean, rateLabel: String) {
        audio.startCallAudio(speakerOn = false)
        _state.update {
            it.copy(
                activeCall = ActiveCallSession(
                    target = target,
                    rateLabel = if (isFree) "Free" else rateLabel,
                    isFree = isFree,
                    statusText = "Audio route ready · Signaling host pending",
                ),
            )
        }
        callTimerJob?.cancel()
        callTimerJob = viewModelScope.launch {
            while (_state.value.activeCall != null) {
                delay(1000)
                _state.update { st ->
                    val c = st.activeCall ?: return@update st
                    st.copy(activeCall = c.copy(elapsedSeconds = c.elapsedSeconds + 1))
                }
            }
        }
    }

    fun toggleMute() {
        val current = _state.value.activeCall ?: return
        val next = !current.muted
        audio.setMuted(next)
        _state.update { it.copy(activeCall = current.copy(muted = next)) }
    }

    fun toggleSpeaker() {
        val current = _state.value.activeCall ?: return
        val next = !current.speaker
        audio.setSpeaker(next)
        _state.update { it.copy(activeCall = current.copy(speaker = next)) }
    }

    fun endCall() {
        callTimerJob?.cancel()
        audio.stopCallAudio()
        _state.update { it.copy(activeCall = null) }
    }

    fun signOut() {
        viewModelScope.launch {
            endCall()
            api.logout()
            _state.update { NominoUiState(booting = false, toastMessage = "Signed out.") }
        }
    }

    fun clearToast() {
        _state.update { it.copy(toastMessage = null) }
    }

    override fun onCleared() {
        super.onCleared()
        audio.stopCallAudio()
    }
}
