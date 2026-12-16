package io.nomino.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import io.nomino.app.data.ActiveCallState
import io.nomino.app.data.NominoAccount
import io.nomino.app.data.NominoContact
import io.nomino.app.data.NominoRecent
import io.nomino.app.data.NominoTab
import io.nomino.app.data.OnboardingStep
import io.nomino.app.data.SavedDeviceAccount
import io.nomino.app.ui.screens.NativeCallerScreen
import io.nomino.app.ui.screens.NativeWorkspaceScreen
import io.nomino.app.ui.screens.ReturningAccountModalScreen
import io.nomino.app.ui.theme.NominoCanvas
import io.nomino.app.ui.theme.NominoTheme
import io.nomino.app.ui.theme.SculptedVoicePass

private val previewAccount = NominoAccount(
    nominoId = "325273398113",
    handle = "madu",
    displayName = "therealvee",
    avatarUrl = null,
    ratePerSecond = "1",
    rateConfirmed = true,
    address = "0x1c8c7e44c54f9d9e038c4e18b16a2a0b4a905b0a",
    email = "madu@gmail.com",
)

private val previewContacts = listOf(
    NominoContact(
        nominoId = "446432799934",
        handle = "valentine",
        displayName = "valentine",
        avatarUrl = null,
        online = true,
    ),
    NominoContact(
        nominoId = "030103253161",
        handle = "chisommichael",
        displayName = null,
        avatarUrl = null,
        online = false,
    ),
)

private val previewRecents = listOf(
    NominoRecent(
        id = "c1",
        at = "2026-12-10T11:55:11Z",
        peer = "@valentine",
        peerDisplayName = "valentine",
        peerAvatarUrl = null,
        direction = "incoming",
        reason = "completed",
        seconds = 10,
        amount = "0",
    ),
    NominoRecent(
        id = "c2",
        at = "2026-12-10T11:53:44Z",
        peer = "@valentine",
        peerDisplayName = "valentine",
        peerAvatarUrl = null,
        direction = "outgoing",
        reason = "completed",
        seconds = 8,
        amount = "0",
    ),
    NominoRecent(
        id = "c3",
        at = "2026-12-09T13:19:04Z",
        peer = "@chisommichael",
        peerDisplayName = null,
        peerAvatarUrl = null,
        direction = "outgoing",
        reason = "no_answer",
        seconds = 0,
        amount = "0",
    ),
)

private fun previewState(tab: NominoTab) = NominoUiState(
    booting = false,
    step = OnboardingStep.DASHBOARD,
    account = previewAccount,
    contacts = previewContacts,
    recents = previewRecents,
    balanceUsdc = 20.00,
    lockedEscrowUsdc = 0.0,
    tab = tab,
)

@Composable
private fun PreviewWorkspaceHost(tab: NominoTab) {
    NominoTheme {
        NativeWorkspaceScreen(
            state = previewState(tab),
            account = previewAccount,
            onSelectTab = {},
            onRefreshAll = {},
            onRefreshBalance = {},
            onLockEscrow = {},
            onReleaseEscrow = {},
            onPickProfilePhoto = {},
            onDialQueryChange = {},
            onClearDialLookup = {},
            onContactLookupChange = {},
            onClearContactLookup = {},
            onStartCall = { _, _, _, _, _, _ -> },
            onAcceptCall = {},
            onDeclineCall = {},
            onToggleMute = {},
            onToggleSpeaker = {},
            onEndCall = {},
            onDismissEndedCall = {},
            onSaveProfile = { _, _ -> },
            onAddContact = {},
            onRemoveContact = {},
            onOpenFaucet = {},
            backgroundAllowed = true,
            notificationsAllowed = true,
            biometricAvailable = true,
            biometricEnabled = false,
            onToggleBiometrics = {},
            onRequestBackgroundPermission = {},
            onRequestNotificationPermission = {},
            onReplayOnboarding = {},
            onSignOut = {},
            onClearToast = {},
        )
    }
}

@Preview(name = "Voice Pass", showBackground = true, widthDp = 412, heightDp = 260)
@Composable
fun VoicePassPreview() {
    NominoTheme {
        Box(
            modifier = Modifier
                .background(NominoCanvas)
                .padding(20.dp),
        ) {
            SculptedVoicePass(
                formattedId = previewAccount.formattedId,
                handleLabel = previewAccount.handleLabel,
                rateLabel = "Default rate · ${previewAccount.ratePerMinLabel}",
            )
        }
    }
}

@Preview(name = "Overview Dashboard", showBackground = true, widthDp = 412, heightDp = 915)
@Composable
fun OverviewTabPreview() {
    PreviewWorkspaceHost(NominoTab.HOME)
}

@Preview(name = "Cards & Voice Pass", showBackground = true, widthDp = 412, heightDp = 915)
@Composable
fun CardsTabPreview() {
    PreviewWorkspaceHost(NominoTab.WALLET)
}

@Preview(name = "Saved Contacts", showBackground = true, widthDp = 412, heightDp = 915)
@Composable
fun ContactsTabPreview() {
    PreviewWorkspaceHost(NominoTab.ACCOUNT)
}

@Preview(name = "Logged-In Email Modal", showBackground = true, widthDp = 412, heightDp = 915)
@Composable
fun ReturningAccountModalPreview() {
    NominoTheme {
        ReturningAccountModalScreen(
            displayName = "therealvee",
            emailLabel = "madu@gmail.com",
            handleLabel = "@madu",
            avatarUrl = null,
            savedAccounts = listOf(
                SavedDeviceAccount(
                    nominoId = previewAccount.nominoId,
                    email = "madu@gmail.com",
                    handle = "madu",
                    displayName = "therealvee",
                    avatarUrl = null,
                    address = previewAccount.address,
                    refreshToken = "preview",
                ),
            ),
            selectedAccountId = previewAccount.nominoId,
            biometricAvailable = true,
            biometricRequired = true,
            unlocking = false,
            errorMessage = null,
            onSelectSavedAccount = {},
            onBiometricSignIn = {},
            onContinueWithoutBiometrics = {},
            onSwitchGoogleAccount = {},
            onUseEmailSignIn = {},
            onRemoveAccount = {},
        )
    }
}

@Preview(name = "Incoming Call (Aurora)", showBackground = true, widthDp = 412, heightDp = 915)
@Composable
fun IncomingCallPreview() {
    NominoTheme {
        NativeCallerScreen(
            call = ActiveCallState(
                callId = "preview-in",
                peer = "446432799934",
                peerDisplayName = "Kingvilly",
                peerAvatarUrl = null,
                direction = "incoming",
                phase = "ringing",
                ratePerSecond = 0L,
                isFreeContact = true,
                budgetUsdc = 0.0,
                seconds = 0,
            ),
            onAccept = {},
            onDecline = {},
            onEnd = {},
            onCallAgain = {},
            onDismissEnded = {},
        )
    }
}

@Preview(name = "In-Call (Aurora)", showBackground = true, widthDp = 412, heightDp = 915)
@Composable
fun InCallAuroraPreview() {
    NominoTheme {
        NativeCallerScreen(
            call = ActiveCallState(
                callId = "preview-active",
                peer = "446432799934",
                peerDisplayName = "Kingvilly",
                peerAvatarUrl = null,
                direction = "incoming",
                phase = "active",
                ratePerSecond = 0L,
                isFreeContact = true,
                budgetUsdc = 0.0,
                seconds = 42,
                audioConnected = true,
            ),
            onAccept = {},
            onDecline = {},
            onEnd = {},
            onCallAgain = {},
            onDismissEnded = {},
        )
    }
}
