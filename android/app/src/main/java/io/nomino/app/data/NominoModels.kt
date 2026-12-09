package io.nomino.app.data

data class NominoAccount(
    val nominoId: String,
    val handle: String?,
    val displayName: String?,
    val ratePerSecond: String?,
    val rateConfirmed: Boolean,
    val address: String?,
)

data class NominoContact(
    val nominoId: String,
    val handle: String? = null,
    val displayName: String? = null,
)

data class NominoRecent(
    val id: String,
    val at: String,
    val peer: String,
    val direction: String,
    val reason: String,
    val seconds: Int,
    val amount: String,
)

data class CreatorPreview(
    val handle: String,
    val displayName: String?,
    val ratePerSecond: String,
    val isDefault: Boolean,
)

data class UsernameCheck(
    val available: Boolean,
    val reason: String? = null,
)

fun formatNominoId(raw: String): String {
    val clean = raw.uppercase().replace(Regex("[^A-Z0-9]"), "")
    return if (clean.length == 12) {
        "${clean.substring(0, 4)} - ${clean.substring(4, 8)} - ${clean.substring(8, 12)}"
    } else {
        raw
    }
}

fun shortAddress(addr: String?): String {
    if (addr.isNullOrBlank() || addr.length < 12) return "Not linked"
    return "${addr.take(6)}…${addr.takeLast(4)}"
}

fun formatUsdcPerMinute(ratePerSecond: String?): String {
    val perSec = ratePerSecond?.toLongOrNull() ?: 1L
    val perMinUsdc = (perSec.toDouble() * 60.0) / 1_000_000.0
    return if (perMinUsdc < 0.01) {
        String.format("$%.5f/min", perMinUsdc)
    } else {
        String.format("$%.4f/min", perMinUsdc)
    }
}

fun formatDuration(seconds: Int): String {
    if (seconds <= 0) return "0:00"
    val mins = seconds / 60
    val secs = seconds % 60
    return String.format("%d:%02d", mins, secs)
}

