package io.nomino.app.data

import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

data class NominoAccount(
    val nominoId: String,
    val handle: String?,
    val displayName: String?,
    val avatarUrl: String?,
    val ratePerSecond: String?,
    val rateConfirmed: Boolean,
    val address: String?,
    val email: String? = null,
) {
    val formattedId: String
        get() = formatNominoId(nominoId)

    val handleLabel: String
        get() = handle?.takeIf { it.isNotBlank() }?.let { "@$it" } ?: formattedId

    val displayTitle: String
        get() = displayName?.takeIf { it.isNotBlank() } ?: handleLabel

    val ratePerMinLabel: String
        get() {
            val units = ratePerSecond?.toLongOrNull() ?: 1L
            val perMin = (units * 60.0) / 1_000_000.0
            return String.format("$%.5f/min", perMin)
        }
}

data class NominoContact(
    val nominoId: String,
    val handle: String?,
    val displayName: String?,
    val avatarUrl: String?,
    val online: Boolean,
) {
    val title: String
        get() = displayName?.takeIf { it.isNotBlank() }
            ?: handle?.takeIf { it.isNotBlank() }?.let { "@$it" }
            ?: formatNominoId(nominoId)

    val subtitle: String
        get() = handle?.takeIf { it.isNotBlank() }?.let { "@$it" } ?: formatNominoId(nominoId)
}

data class NominoRecent(
    val id: String,
    val at: String,
    val peer: String,
    val peerDisplayName: String?,
    val peerAvatarUrl: String?,
    val direction: String,
    val reason: String,
    val seconds: Int,
    val amount: String,
) {
    val isCompleted: Boolean get() = reason == "completed" || seconds > 0
    val kind: String get() = if (isCompleted) direction else "missed"
    val amountUsdc: Double get() = (amount.toLongOrNull() ?: 0L) / 1_000_000.0
    val peerLabel: String get() = peerDisplayName?.takeIf { it.isNotBlank() } ?: formatPeerLabel(peer)
}

data class UsernameCheck(
    val available: Boolean,
    val reason: String?,
)

data class UserLookupResult(
    val exists: Boolean,
    val isSelf: Boolean = false,
    val nominoId: String? = null,
    val handle: String? = null,
    val displayName: String? = null,
    val avatarUrl: String? = null,
    val ratePerSecond: String = "1",
    val isDefault: Boolean = true,
    val isContact: Boolean = false,
    val online: Boolean = false,
) {
    val title: String
        get() = displayName?.takeIf { it.isNotBlank() }
            ?: handle?.takeIf { it.isNotBlank() }?.let { "@$it" }
            ?: nominoId?.let { formatNominoId(it) }
            ?: ""

    val ratePerMinFormatted: String
        get() {
            if (isContact) return "0.0000"
            val units = ratePerSecond.toLongOrNull() ?: 1L
            return String.format("%.5f", (units * 60.0) / 1_000_000.0)
        }
}

data class SignalPollResponse(
    val lastId: Long,
    val packets: List<JSONObject>,
)

data class ActiveCallState(
    val callId: String,
    val peer: String,
    val peerDisplayName: String?,
    val peerAvatarUrl: String?,
    val direction: String, // "outgoing" | "incoming"
    val phase: String, // "calling" | "ringing" | "connecting" | "active" | "ended"
    val ratePerSecond: Long,
    val isFreeContact: Boolean,
    val budgetUsdc: Double,
    val seconds: Int = 0,
    val muted: Boolean = false,
    val speaker: Boolean = false,
    val reason: String? = null,
    val audioConnected: Boolean = false,
) {
    val peerLabel: String
        get() = peerDisplayName?.takeIf { it.isNotBlank() } ?: formatPeerLabel(peer)

    val peerIdFormatted: String
        get() = formatNominoId(peer)

    val owedUsdc: Double
        get() = if (isFreeContact || ratePerSecond <= 0L) 0.0 else (ratePerSecond * seconds) / 1_000_000.0

    val remainingUsdc: Double
        get() = (budgetUsdc - owedUsdc).coerceAtLeast(0.0)

    val isLiveAudio: Boolean
        get() = phase == "active"

    val isIncomingRinging: Boolean
        get() = direction == "incoming" && (phase == "calling" || phase == "ringing")
}

data class SavedDeviceAccount(
    val nominoId: String,
    val email: String?,
    val handle: String?,
    val displayName: String?,
    val avatarUrl: String?,
    val address: String?,
    val refreshToken: String?,
    val lastUsedAtMs: Long = System.currentTimeMillis(),
) {
    val displayTitle: String
        get() = displayName?.takeIf { it.isNotBlank() }
            ?: handle?.takeIf { it.isNotBlank() }?.let { "@$it" }
            ?: email?.substringBefore("@")?.takeIf { it.isNotBlank() }
            ?: formatNominoId(nominoId)

    val handleLabel: String
        get() = handle?.takeIf { it.isNotBlank() }?.let { "@$it" } ?: formatNominoId(nominoId)

    val emailLabel: String
        get() = email?.takeIf { it.isNotBlank() } ?: handleLabel
}

enum class OnboardingStep {
    WELCOME,
    SIGN_IN,
    CHOOSE_USERNAME,
    WALLET_SETUP,
    PROVISIONING,
    ACCOUNT_READY,
    RETURNING_LOCK,
    DASHBOARD,
}

enum class WalletSetupChoice {
    SMART_ACCOUNT,
    IMPORT_SEED,
}

enum class NominoTab(val label: String) {
    HOME("Overview"),
    CALLS("Calls"),
    WALLET("Cards"),
    ACCOUNT("Contacts"),
}

fun formatNominoId(raw: String): String {
    val clean = raw.replace("-", "").replace(" ", "").replace("·", "").trim().uppercase()
    if (clean.length != 12) return raw
    return "${clean.substring(0, 4)} · ${clean.substring(4, 8)} · ${clean.substring(8, 12)}"
}

fun formatPeerLabel(raw: String): String {
    val trimmed = raw.trim()
    if (trimmed.isBlank()) return "Unknown"
    if (trimmed.startsWith("@")) return trimmed
    val clean = trimmed.replace("-", "").replace(" ", "").replace("·", "").uppercase()
    if (clean.length == 12 && clean.all { it.isDigit() || it.isLetter() }) {
        return formatNominoId(clean)
    }
    return "@$trimmed"
}

fun shortAddress(addr: String?): String {
    if (addr.isNullOrBlank()) return "Not connected"
    return if (addr.length > 14) "${addr.take(6)}…${addr.takeLast(4)}" else addr
}

fun formatDuration(seconds: Int): String {
    val safe = seconds.coerceAtLeast(0)
    val m = safe / 60
    val s = safe % 60
    return String.format("%d:%02d", m, s)
}

fun initialsOf(name: String): String {
    val clean = name.replace("@", "").replace("0x", "").trim()
    if (clean.isBlank()) return "NM"
    val parts = clean.split(Regex("[\\s._-]+")).filter { it.isNotBlank() }
    return if (parts.size >= 2) {
        "${parts[0].first()}${parts[1].first()}".uppercase()
    } else {
        clean.take(2).uppercase()
    }
}

fun liveTimeGreeting(now: ZonedDateTime = ZonedDateTime.now()): String = when (now.hour) {
    in 5..11 -> "Good morning"
    in 12..16 -> "Good afternoon"
    in 17..21 -> "Good evening"
    else -> "Good night"
}

fun formatLiveDateTime(now: ZonedDateTime = ZonedDateTime.now()): String {
    val dateFmt = DateTimeFormatter.ofPattern("EEE, MMM d", Locale.getDefault())
    val timeFmt = DateTimeFormatter.ofPattern("h:mm a", Locale.getDefault())
    return "${now.format(dateFmt)} · ${now.format(timeFmt)}"
}

fun formatCallTimestamp(iso: String, now: ZonedDateTime = ZonedDateTime.now()): String {
    val parsed = runCatching { Instant.parse(iso).atZone(ZoneId.systemDefault()) }.getOrNull()
        ?: return ""
    val timeFmt = DateTimeFormatter.ofPattern("h:mm a", Locale.getDefault())
    val timePart = parsed.format(timeFmt)
    val today = now.toLocalDate()
    val callDate = parsed.toLocalDate()
    return when {
        callDate == today -> "Today · $timePart"
        callDate == today.minusDays(1) -> "Yesterday · $timePart"
        callDate.year == today.year -> {
            val dayFmt = DateTimeFormatter.ofPattern("MMM d", Locale.getDefault())
            "${parsed.format(dayFmt)} · $timePart"
        }
        else -> {
            val fullFmt = DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.getDefault())
            "${parsed.format(fullFmt)} · $timePart"
        }
    }
}
