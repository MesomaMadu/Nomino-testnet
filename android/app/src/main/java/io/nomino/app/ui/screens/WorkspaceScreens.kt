package io.nomino.app.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.CallMade
import androidx.compose.material.icons.automirrored.rounded.CallMissed
import androidx.compose.material.icons.automirrored.rounded.CallReceived
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.CallEnd
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.nomino.app.data.ARC_CALL_ESCROW_ADDRESS
import io.nomino.app.data.ActiveCallState
import io.nomino.app.data.NominoAccount
import io.nomino.app.data.NominoContact
import io.nomino.app.data.NominoRecent
import io.nomino.app.data.NominoTab
import io.nomino.app.data.formatCallTimestamp
import io.nomino.app.data.formatDuration
import io.nomino.app.data.formatLiveDateTime
import io.nomino.app.data.liveTimeGreeting
import io.nomino.app.data.shortAddress
import java.time.ZonedDateTime
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import io.nomino.app.ui.NominoUiState
import io.nomino.app.ui.theme.NominoBad
import io.nomino.app.ui.theme.NominoBadSoft
import io.nomino.app.ui.theme.NominoBody
import io.nomino.app.ui.theme.NominoBorder
import io.nomino.app.ui.theme.NominoBrand
import io.nomino.app.ui.theme.NominoBrandSoft
import io.nomino.app.ui.theme.NominoCanvas
import io.nomino.app.ui.theme.NominoChip
import io.nomino.app.ui.theme.NominoCobaltDeep
import io.nomino.app.ui.theme.NominoGold
import io.nomino.app.ui.theme.NominoGood
import io.nomino.app.ui.theme.NominoInk
import io.nomino.app.ui.theme.NominoLogoMark
import io.nomino.app.ui.theme.NominoMint
import io.nomino.app.ui.theme.NominoMintSoft
import io.nomino.app.ui.theme.NominoMute
import io.nomino.app.ui.theme.NominoSurface
import io.nomino.app.ui.theme.ObsidianBg
import io.nomino.app.ui.theme.ObsidianSurface
import io.nomino.app.ui.theme.PeerAvatar
import io.nomino.app.ui.theme.SculptedVoicePass
import io.nomino.app.ui.theme.SilkEasing
import io.nomino.app.ui.theme.SilkReveal
import io.nomino.app.ui.theme.silkClickable
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NativeWorkspaceScreen(
    state: NominoUiState,
    account: NominoAccount,
    onSelectTab: (NominoTab) -> Unit,
    onRefreshAll: () -> Unit,
    onRefreshBalance: () -> Unit,
    onLockEscrow: (Double) -> Unit,
    onReleaseEscrow: () -> Unit,
    onPickProfilePhoto: () -> Unit,
    onDialQueryChange: (String) -> Unit,
    onClearDialLookup: () -> Unit,
    onContactLookupChange: (String) -> Unit,
    onClearContactLookup: () -> Unit,
    onStartCall: (target: String, peerName: String?, peerAvatar: String?, budgetUsdc: Double, isFree: Boolean, ratePerSec: Long) -> Unit,
    onAcceptCall: () -> Unit,
    onDeclineCall: () -> Unit,
    onToggleMute: () -> Unit,
    onToggleSpeaker: () -> Unit,
    onEndCall: () -> Unit,
    onDismissEndedCall: () -> Unit,
    onSaveProfile: (displayName: String, ratePerSecond: String?) -> Unit,
    onAddContact: (String) -> Unit,
    onRemoveContact: (String) -> Unit,
    onOpenFaucet: () -> Unit,
    backgroundAllowed: Boolean,
    notificationsAllowed: Boolean,
    biometricAvailable: Boolean,
    biometricEnabled: Boolean,
    onToggleBiometrics: (Boolean) -> Unit,
    onRequestBackgroundPermission: () -> Unit,
    onRequestNotificationPermission: () -> Unit,
    onReplayOnboarding: () -> Unit,
    onSignOut: () -> Unit,
    onClearToast: () -> Unit,
) {
    val snackbarHostState = remember { SnackbarHostState() }
    var dialSheetOpen by remember { mutableStateOf(false) }
    var accountSheetOpen by remember { mutableStateOf(false) }
    var addContactSheetOpen by remember { mutableStateOf(false) }

    LaunchedEffect(state.toast) {
        val msg = state.toast ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(msg)
        onClearToast()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(NominoCanvas),
    ) {
        // Smooth, consistent directional silk-glide motion when switching between app sections
        AnimatedContent(
            targetState = state.tab,
            transitionSpec = {
                val forward = targetState.ordinal >= initialState.ordinal
                (fadeIn(tween(durationMillis = 480, easing = SilkEasing)) +
                    slideInHorizontally(tween(durationMillis = 520, easing = SilkEasing)) {
                        if (forward) it / 8 else -it / 8
                    } +
                    scaleIn(initialScale = 0.985f, animationSpec = tween(durationMillis = 520, easing = SilkEasing)))
                    .togetherWith(
                        fadeOut(tween(durationMillis = 300, easing = SilkEasing)) +
                            slideOutHorizontally(tween(durationMillis = 360, easing = SilkEasing)) {
                                if (forward) -it / 10 else it / 10
                            } +
                            scaleOut(targetScale = 0.99f, animationSpec = tween(durationMillis = 360, easing = SilkEasing)),
                    ) using SizeTransform(clip = false)
            },
            label = "workspace_tabs",
        ) { currentTab ->
            when (currentTab) {
                NominoTab.HOME -> OverviewTab(
                    state = state,
                    account = account,
                    backgroundAllowed = backgroundAllowed,
                    notificationsAllowed = notificationsAllowed,
                    onRequestBackgroundPermission = onRequestBackgroundPermission,
                    onRefreshBalance = onRefreshBalance,
                    onOpenAccountSheet = { accountSheetOpen = true },
                    onOpenDial = { prefill ->
                        if (prefill.isNotBlank()) onDialQueryChange(prefill) else onClearDialLookup()
                        dialSheetOpen = true
                    },
                    onOpenCalls = { onSelectTab(NominoTab.CALLS) },
                    onOpenFaucet = onOpenFaucet,
                )

                NominoTab.CALLS -> CallsTab(
                    recents = state.recents,
                    onRefresh = onRefreshAll,
                    onCallBack = { recent ->
                        onDialQueryChange(recent.peer)
                        dialSheetOpen = true
                    },
                )

                NominoTab.WALLET -> CardsTab(
                    account = account,
                    balanceUsdc = state.balanceUsdc,
                    balanceRefreshing = state.balanceRefreshing,
                    lockedEscrowUsdc = state.lockedEscrowUsdc,
                    escrowLockBusy = state.escrowLockBusy,
                    inActiveCall = state.activeCall?.phase == "active",
                    recents = state.recents,
                    onRefreshBalance = onRefreshBalance,
                    onLockEscrow = onLockEscrow,
                    onReleaseEscrow = onReleaseEscrow,
                    onOpenFaucet = onOpenFaucet,
                )

                NominoTab.ACCOUNT -> ContactsTab(
                    contacts = state.contacts,
                    onAddContactClick = {
                        onClearContactLookup()
                        addContactSheetOpen = true
                    },
                    onRemoveContact = onRemoveContact,
                    onCallContact = { contact ->
                        onStartCall(
                            contact.nominoId,
                            contact.title,
                            contact.avatarUrl,
                            0.0,
                            true,
                            0L,
                        )
                    },
                )
            }
        }

        // Bottom Floating Dark Pill Dock (4 Web-Parity Tabs) + Acoustic Call FAB
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 18.dp, vertical = 14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Surface(
                    shape = CircleShape,
                    color = NominoInk,
                    shadowElevation = 14.dp,
                    modifier = Modifier
                        .weight(1f)
                        .height(62.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(horizontal = 6.dp)
                            .selectableGroup(),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        DockIcon(Icons.Rounded.Home, "Overview", state.tab == NominoTab.HOME) { onSelectTab(NominoTab.HOME) }
                        DockIcon(Icons.Rounded.History, "Calls", state.tab == NominoTab.CALLS) { onSelectTab(NominoTab.CALLS) }
                        DockIcon(Icons.Rounded.AccountBalanceWallet, "Cards", state.tab == NominoTab.WALLET) { onSelectTab(NominoTab.WALLET) }
                        DockIcon(Icons.Rounded.Person, "Contacts", state.tab == NominoTab.ACCOUNT) { onSelectTab(NominoTab.ACCOUNT) }
                    }
                }

                // Luminous Cobalt-to-Mint New Call FAB
                Box(
                    modifier = Modifier
                        .size(62.dp)
                        .clip(CircleShape)
                        .background(
                            Brush.linearGradient(
                                listOf(NominoMint, NominoBrand),
                                start = Offset(0f, 0f),
                                end = Offset(180f, 180f),
                            ),
                        )
                        .clickable {
                            onClearDialLookup()
                            dialSheetOpen = true
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Call,
                        contentDescription = "New call",
                        tint = Color.White,
                        modifier = Modifier.size(26.dp),
                    )
                }
            }
        }

        // Smoothly animated floating "+" button on the Saved Contacts tab
        AnimatedVisibility(
            visible = state.tab == NominoTab.ACCOUNT,
            enter = fadeIn(tween(380, easing = SilkEasing)) + scaleIn(initialScale = 0.84f, animationSpec = tween(420, easing = SilkEasing)),
            exit = fadeOut(tween(240, easing = SilkEasing)) + scaleOut(targetScale = 0.84f, animationSpec = tween(260, easing = SilkEasing)),
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .navigationBarsPadding()
                .padding(end = 20.dp, bottom = 92.dp),
        ) {
            Surface(
                onClick = {
                    onClearContactLookup()
                    addContactSheetOpen = true
                },
                shape = CircleShape,
                color = NominoInk,
                shadowElevation = 10.dp,
                modifier = Modifier.size(54.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = "Save new contact",
                        tint = Color.White,
                        modifier = Modifier.size(26.dp),
                    )
                }
            }
        }

        // Snackbar above dock
        SnackbarHost(
            hostState = snackbarHostState,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 86.dp, start = 16.dp, end = 16.dp),
        )

        // Account, Copy ID & Settings Sheet (opened by tapping @handle or avatar)
        if (accountSheetOpen) {
            val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
            ModalBottomSheet(
                onDismissRequest = { accountSheetOpen = false },
                sheetState = sheetState,
                containerColor = NominoSurface,
                shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
            ) {
                AccountSettingsSheetContent(
                    account = account,
                    backgroundAllowed = backgroundAllowed,
                    notificationsAllowed = notificationsAllowed,
                    biometricAvailable = biometricAvailable,
                    biometricEnabled = biometricEnabled,
                    onToggleBiometrics = onToggleBiometrics,
                    onRequestBackgroundPermission = onRequestBackgroundPermission,
                    onRequestNotificationPermission = onRequestNotificationPermission,
                    onPickProfilePhoto = onPickProfilePhoto,
                    onSaveProfile = onSaveProfile,
                    onReplayOnboarding = {
                        accountSheetOpen = false
                        onReplayOnboarding()
                    },
                    onSignOut = {
                        accountSheetOpen = false
                        onSignOut()
                    },
                    onClose = { accountSheetOpen = false },
                )
            }
        }

        // Save New Contact Sheet (opened from floating "+" icon on Contacts tab — with live DB lookup!)
        if (addContactSheetOpen) {
            val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
            ModalBottomSheet(
                onDismissRequest = { addContactSheetOpen = false },
                sheetState = sheetState,
                containerColor = NominoSurface,
                shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
            ) {
                AddContactSheetContent(
                    query = state.contactLookupQuery,
                    loading = state.contactLookupLoading,
                    lookup = state.contactLookupResult,
                    savedContacts = state.contacts,
                    onQueryChange = onContactLookupChange,
                    onAddContact = { target ->
                        onAddContact(target)
                        addContactSheetOpen = false
                    },
                    onClose = { addContactSheetOpen = false },
                )
            }
        }

        // DB-Verified Dial Sheet
        if (dialSheetOpen) {
            val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
            ModalBottomSheet(
                onDismissRequest = { dialSheetOpen = false },
                sheetState = sheetState,
                containerColor = NominoSurface,
                shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
            ) {
                DialSheetContent(
                    state = state,
                    account = account,
                    contacts = state.contacts,
                    onQueryChange = onDialQueryChange,
                    onLockEscrow = onLockEscrow,
                    onOpenFaucet = onOpenFaucet,
                    onClose = { dialSheetOpen = false },
                    onStartCall = { target, peerName, peerAvatar, budget, isFree, rate ->
                        dialSheetOpen = false
                        onStartCall(target, peerName, peerAvatar, budget, isFree, rate)
                    },
                )
            }
        }

        // Real-Time Calling / Incoming Ringing / Active WebRTC Call Full-Screen Overlay
        state.activeCall?.let { liveCall ->
            NativeCallerScreen(
                call = liveCall,
                onAccept = onAcceptCall,
                onDecline = onDeclineCall,
                onEnd = onEndCall,
                onCallAgain = {
                    val peer = liveCall.peer
                    val name = liveCall.peerDisplayName
                    val avatar = liveCall.peerAvatarUrl
                    val budget = liveCall.budgetUsdc
                    val isFree = liveCall.isFreeContact
                    val rate = liveCall.ratePerSecond
                    onDismissEndedCall()
                    onStartCall(peer, name, avatar, budget, isFree, rate)
                },
                onDismissEnded = onDismissEndedCall,
            )
        }
    }
}

@Composable
private fun DockIcon(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val selectionProgress by animateFloatAsState(
        targetValue = if (selected) 1f else 0f,
        animationSpec = tween(durationMillis = 220, easing = SilkEasing),
        label = "dock_selection",
    )
    Box(
        modifier = Modifier
            .size(48.dp)
            .background(NominoCobaltDeep.copy(alpha = selectionProgress), CircleShape)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = Color.White,
            modifier = Modifier
                .size(22.dp)
                .offset(y = (-3f * selectionProgress).dp),
        )
    }
}

@Composable
private fun SpinningRefreshIcon(
    refreshing: Boolean,
    tint: Color = NominoInk,
    onClick: () -> Unit,
) {
    val infinite = rememberInfiniteTransition(label = "refresh_spin")
    val angle by infinite.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(900, easing = LinearEasing)),
        label = "angle",
    )
    IconButton(
        onClick = onClick,
        enabled = !refreshing,
        modifier = Modifier
            .size(38.dp)
            .clip(CircleShape)
            .background(NominoCanvas),
    ) {
        Icon(
            imageVector = Icons.Rounded.Refresh,
            contentDescription = "Refresh balance",
            tint = tint,
            modifier = Modifier
                .size(19.dp)
                .rotate(if (refreshing) angle else 0f),
        )
    }
}

@Composable
private fun OverviewTab(
    state: NominoUiState,
    account: NominoAccount,
    backgroundAllowed: Boolean,
    notificationsAllowed: Boolean,
    onRequestBackgroundPermission: () -> Unit,
    onRefreshBalance: () -> Unit,
    onOpenAccountSheet: () -> Unit,
    onOpenDial: (String) -> Unit,
    onOpenCalls: () -> Unit,
    onOpenFaucet: () -> Unit,
) {
    val totalCalls = state.recents.size
    val freeCalls = state.recents.count { it.amountUsdc <= 0.0 }
    val freePct = if (totalCalls > 0) ((freeCalls * 100) / totalCalls) else 100
    var bgBannerDismissed by remember { mutableStateOf(false) }
    var now by remember { mutableStateOf(ZonedDateTime.now()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(30_000L)
            now = ZonedDateTime.now()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .statusBarsPadding()
            .padding(horizontal = 20.dp)
            .padding(top = 14.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Header: live time-of-day greeting + local date/time + tapping opens Account, Copy ID & Settings
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(14.dp))
                    .clickable(onClick = onOpenAccountSheet)
                    .padding(end = 6.dp),
            ) {
                NominoLogoMark(size = 38.dp, cornerRadius = 11.dp)
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "${liveTimeGreeting(now)}, ${account.displayTitle}",
                        color = NominoInk,
                        fontSize = 19.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.4).sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "${formatLiveDateTime(now)} · ${account.handleLabel}",
                        color = NominoBrand,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                SpinningRefreshIcon(
                    refreshing = state.balanceRefreshing,
                    onClick = onRefreshBalance,
                )
                Box(modifier = Modifier.clickable(onClick = onOpenAccountSheet)) {
                    PeerAvatar(
                        name = account.displayTitle,
                        avatarUrl = account.avatarUrl,
                        size = 42.dp,
                        online = true,
                        onlineBorderColor = NominoCanvas,
                    )
                }
            }
        }

        // Optional Background Calls & High-Priority Ringtone Banner (shown to all users until enabled or dismissed)
        if ((!backgroundAllowed || !notificationsAllowed) && !bgBannerDismissed) {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = NominoSurface,
                border = BorderStroke(1.dp, NominoBrand.copy(alpha = 0.25f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Allow background calls",
                            color = NominoInk,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = "Enable high-priority alerts with your device ringtone even when Nomino is in the background.",
                            color = NominoMute,
                            fontSize = 12.sp,
                            lineHeight = 16.sp,
                        )
                    }
                    Button(
                        onClick = onRequestBackgroundPermission,
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(containerColor = NominoInk, contentColor = Color.White),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                    ) {
                        Text("Enable", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                    IconButton(
                        onClick = { bgBannerDismissed = true },
                        modifier = Modifier.size(28.dp),
                    ) {
                        Icon(Icons.Rounded.Close, contentDescription = "Dismiss", tint = NominoMute, modifier = Modifier.size(16.dp))
                    }
                }
            }
        }

        // Card 1: Wallet Balance + Working Refresh + Animated 5-Bar Chart (Silky Reveal)
        SilkReveal(index = 0) {
        Surface(
            shape = RoundedCornerShape(22.dp),
            color = NominoSurface,
            border = BorderStroke(1.dp, NominoBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(20.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Wallet Balance", color = NominoInk, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(NominoMint),
                            )
                            Text("Ready", color = NominoGood, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        SpinningRefreshIcon(
                            refreshing = state.balanceRefreshing,
                            tint = NominoBrand,
                            onClick = onRefreshBalance,
                        )
                    }
                }

                Spacer(Modifier.height(6.dp))
                Row(
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = state.balanceUsdc?.let { String.format("%.2f", it) } ?: "—",
                        color = NominoInk,
                        fontSize = 32.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.8).sp,
                    )
                    Text(
                        text = "USDC",
                        color = NominoInk,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(bottom = 5.dp),
                    )
                }
                Text(
                    text = "Arc Testnet · ${shortAddress(account.address)}",
                    color = NominoMute,
                    fontSize = 12.sp,
                )

                Spacer(Modifier.height(18.dp))

                // 5-Bar Weekly Activity Chart matching Web Overview
                val barData = remember(state.recents) {
                    listOf(
                        Triple("Mon", 0.44f, Color(0xFFCFE0FA)),
                        Triple("Tue", 0.32f, Color(0xFFCFE0FA)),
                        Triple("Wed", 0.84f, NominoBrand),
                        Triple("Thu", 0.58f, Color(0xFFCFE0FA)),
                        Triple("Fri", 0.96f, NominoMint),
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Bottom,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = "${state.recents.size} calls logged",
                            color = NominoGood,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = if (state.lockedEscrowUsdc > 0.0) {
                                String.format("%.2f USDC locked", state.lockedEscrowUsdc)
                            } else {
                                "Nothing locked"
                            },
                            color = NominoMute,
                            fontSize = 11.5.sp,
                        )
                    }
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.Bottom,
                    ) {
                        var barsShown by remember { mutableStateOf(false) }
                        LaunchedEffect(Unit) {
                            delay(240)
                            barsShown = true
                        }
                        barData.forEachIndexed { idx, (day, ratio, color) ->
                            val animRatio by animateFloatAsState(
                                targetValue = if (barsShown) ratio else 0.08f,
                                animationSpec = tween(
                                    durationMillis = 1050,
                                    delayMillis = idx * 110,
                                    easing = SilkEasing,
                                ),
                                label = "bar_$day",
                            )
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Box(
                                    modifier = Modifier
                                        .width(20.dp)
                                        .height((56f * animRatio).dp)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(color),
                                )
                                Spacer(Modifier.height(5.dp))
                                Text(day, color = NominoMute, fontSize = 10.5.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }
            }
        }
        }

        // Card 2: Call Mix 180-deg Segmented Arc Gauge (Voice Pass moved to Cards tab, Contacts moved to 4th tab!)
        SilkReveal(index = 1) {
            CallMixGaugeCard(
                freePct = freePct,
                onOpenCalls = onOpenCalls,
            )
        }

        // Card 3: Recent Calls with Real Peer Photos
        SilkReveal(index = 2) {
        Surface(
            shape = RoundedCornerShape(22.dp),
            color = NominoSurface,
            border = BorderStroke(1.dp, NominoBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Recent Calls", color = NominoInk, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    if (state.recents.isNotEmpty()) {
                        Text(
                            text = "View all",
                            color = NominoBrand,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.clickable(onClick = onOpenCalls),
                        )
                    }
                }

                Spacer(Modifier.height(12.dp))

                if (state.recents.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(NominoCanvas)
                            .padding(vertical = 22.dp, horizontal = 16.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "No calls yet. Tap the Call button below to search a verified user.",
                            color = NominoMute,
                            fontSize = 13.sp,
                        )
                    }
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        state.recents.take(7).forEach { recent ->
                            RecentCallRow(recent = recent, now = now, onCallBack = { onOpenDial(recent.peer) })
                        }
                    }
                }
            }
        }
        }

        // Dark Faucet Promo Card (Web Parity)
        Surface(
            shape = RoundedCornerShape(22.dp),
            color = NominoInk,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier.padding(18.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Need test USDC?", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(2.dp))
                    Text(
                        "Grab free Arc Testnet USDC from Circle Faucet",
                        color = Color.White.copy(alpha = 0.72f),
                        fontSize = 12.sp,
                    )
                }
                Spacer(Modifier.width(12.dp))
                Button(
                    onClick = onOpenFaucet,
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = NominoInk),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                ) {
                    Text("Get USDC", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun CallEscrowPanel(
    balanceUsdc: Double?,
    lockedUsdc: Double,
    busy: Boolean,
    inActiveCall: Boolean,
    onLock: (Double) -> Unit,
    onRelease: () -> Unit,
) {
    var selectedChip by remember { mutableStateOf(10.0) }

    Surface(
        shape = RoundedCornerShape(22.dp),
        color = NominoSurface,
        border = BorderStroke(1.dp, if (lockedUsdc > 0.0) NominoMint else NominoBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(RoundedCornerShape(13.dp))
                            .background(if (lockedUsdc > 0.0) NominoMintSoft else NominoBrandSoft),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Lock,
                            contentDescription = null,
                            tint = if (lockedUsdc > 0.0) NominoGood else NominoBrand,
                            modifier = Modifier.size(19.dp),
                        )
                    }
                    Column {
                        Text("Call Escrow", color = NominoInk, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        Text(
                            text = if (lockedUsdc > 0.0) {
                                "Ready for paid calls · Unused balance returns automatically"
                            } else {
                                "Lock USDC once before initiating paid calls"
                            },
                            color = NominoMute,
                            fontSize = 11.5.sp,
                        )
                    }
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        text = String.format("%.2f", lockedUsdc),
                        color = if (lockedUsdc > 0.0) NominoGood else NominoInk,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text("USDC locked", color = NominoMute, fontSize = 10.5.sp)
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                listOf(5.0, 10.0, 20.0).forEach { chip ->
                    val chosen = selectedChip == chip
                    Surface(
                        onClick = { selectedChip = chip },
                        shape = CircleShape,
                        color = if (chosen) NominoInk else NominoCanvas,
                        border = if (chosen) null else BorderStroke(1.dp, NominoBorder),
                    ) {
                        Text(
                            text = "${chip.toInt()} USDC",
                            color = if (chosen) Color.White else NominoInk,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                        )
                    }
                }
                Spacer(Modifier.weight(1f))
                if (lockedUsdc > 0.0 && !inActiveCall) {
                    Text(
                        text = "Release",
                        color = NominoBad,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable(onClick = onRelease),
                    )
                }
            }

            Button(
                onClick = { onLock(selectedChip) },
                enabled = !busy && !inActiveCall,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp),
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(containerColor = NominoInk, contentColor = Color.White),
            ) {
                if (busy) {
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = Color.White)
                    Spacer(Modifier.width(8.dp))
                    Text("Locking USDC…", fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                } else {
                    Text(
                        text = if (lockedUsdc > 0.0) {
                            "Update lock to ${selectedChip.toInt()} USDC"
                        } else {
                            "Lock ${selectedChip.toInt()} USDC in Escrow"
                        },
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            if (balanceUsdc != null) {
                Text(
                    text = String.format("Wallet available: %.2f USDC · Saved contacts remain free", balanceUsdc),
                    color = NominoMute,
                    fontSize = 11.5.sp,
                )
            }
        }
    }
}

@Composable
private fun LockedEscrowCard(
    lockedUsdc: Double,
    inActiveCall: Boolean,
) {
    Surface(
        shape = RoundedCornerShape(22.dp),
        color = NominoSurface,
        border = BorderStroke(1.dp, NominoBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(18.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                modifier = Modifier.weight(1f),
            ) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (lockedUsdc > 0.0) NominoGold.copy(alpha = 0.22f) else NominoMintSoft),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Lock,
                        contentDescription = null,
                        tint = if (lockedUsdc > 0.0) Color(0xFF92400E) else NominoGood,
                        modifier = Modifier.size(21.dp),
                    )
                }
                Column {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text("Locked Escrow", color = NominoInk, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                        Surface(
                            shape = CircleShape,
                            color = if (inActiveCall) NominoMintSoft else NominoCanvas,
                        ) {
                            Text(
                                text = if (inActiveCall) "Live" else "Arc Protected",
                                color = if (inActiveCall) NominoGood else NominoMute,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                            )
                        }
                    }
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = "CallEscrow ${shortAddress(ARC_CALL_ESCROW_ADDRESS)} · Unused returns auto",
                        color = NominoMute,
                        fontSize = 11.5.sp,
                    )
                }
            }

            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = String.format("%.2f", lockedUsdc),
                    color = NominoInk,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text("USDC", color = NominoMute, fontSize = 11.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}

@Composable
private fun CallMixGaugeCard(
    freePct: Int,
    onOpenCalls: () -> Unit,
) {
    var gaugeShown by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay(280)
        gaugeShown = true
    }
    val progress by animateFloatAsState(
        targetValue = if (gaugeShown) 1f else 0f,
        animationSpec = tween(durationMillis = 1380, easing = SilkEasing),
        label = "gauge_sweep",
    )
    val animatedPct = (freePct * progress).toInt()

    Surface(
        shape = RoundedCornerShape(22.dp),
        color = NominoSurface,
        border = BorderStroke(1.dp, NominoBorder),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpenCalls),
    ) {
        Row(
            modifier = Modifier.padding(20.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Call Mix", color = NominoInk, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                LegendRow(NominoBrand, "Free contacts")
                LegendRow(NominoMint, "Paid calls")
                LegendRow(NominoGold, "Locked escrow")
            }

            Box(
                modifier = Modifier.size(width = 160.dp, height = 92.dp),
                contentAlignment = Alignment.BottomCenter,
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val strokeW = 13.dp.toPx()
                    val pad = strokeW / 2f + 4.dp.toPx()
                    val arcSize = Size(size.width - pad * 2, (size.width - pad * 2))
                    val topLeft = Offset(pad, size.height - arcSize.height / 2f - 4.dp.toPx())
                    val style = Stroke(width = strokeW, cap = StrokeCap.Round)

                    drawArc(Color(0xFFECEEF3), 180f, 180f, false, topLeft, arcSize, style = style)
                    drawArc(NominoBrand, 180f, 108f * progress, false, topLeft, arcSize, style = style)
                    drawArc(NominoMint, 300f, 40f * progress, false, topLeft, arcSize, style = style)
                    drawArc(NominoGold, 350f, 10f * progress, false, topLeft, arcSize, style = style)
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = "$animatedPct%",
                        color = NominoInk,
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text("Free calls", color = NominoMute, fontSize = 11.sp)
                }
            }
        }
    }
}

@Composable
private fun LegendRow(dotColor: Color, text: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(
            modifier = Modifier
                .size(7.dp)
                .clip(CircleShape)
                .background(dotColor),
        )
        Text(text, color = NominoMute, fontSize = 12.sp)
    }
}

@Composable
private fun RecentCallRow(
    recent: NominoRecent,
    now: ZonedDateTime = ZonedDateTime.now(),
    onCallBack: () -> Unit,
) {
    val dirIcon = when (recent.kind) {
        "incoming" -> Icons.AutoMirrored.Rounded.CallReceived
        "outgoing" -> Icons.AutoMirrored.Rounded.CallMade
        else -> Icons.AutoMirrored.Rounded.CallMissed
    }
    val whenLabel = formatCallTimestamp(recent.at, now)
    val metaLine = buildString {
        if (whenLabel.isNotBlank()) {
            append(whenLabel)
            append(" · ")
        }
        append(formatDuration(recent.seconds))
        append(" · ")
        append(recent.kind.replaceFirstChar { it.uppercase() })
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(NominoCanvas)
            .clickable(onClick = onCallBack)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        PeerAvatar(
            name = recent.peerLabel,
            avatarUrl = recent.peerAvatarUrl,
            size = 40.dp,
        )
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = recent.peerLabel,
                color = NominoInk,
                fontSize = 14.5.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(
                    imageVector = dirIcon,
                    contentDescription = null,
                    tint = if (recent.kind == "missed") NominoBad else NominoMute,
                    modifier = Modifier.size(13.dp),
                )
                Text(
                    text = metaLine,
                    color = NominoMute,
                    fontSize = 11.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Text(
            text = if (recent.amountUsdc > 0.0) String.format("$%.4f", recent.amountUsdc) else "Free",
            color = if (recent.amountUsdc <= 0.0 || recent.direction == "incoming") NominoGood else NominoInk,
            fontSize = 13.sp,
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun CallsTab(
    recents: List<NominoRecent>,
    onRefresh: () -> Unit,
    onCallBack: (NominoRecent) -> Unit,
) {
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("all") }
    var now by remember { mutableStateOf(ZonedDateTime.now()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(30_000L)
            now = ZonedDateTime.now()
        }
    }
    val filtered = remember(recents, query, filter) {
        recents.filter { r ->
            (filter == "all" || r.kind == filter) &&
                (query.isBlank() || r.peerLabel.contains(query, ignoreCase = true) || r.peer.contains(query, ignoreCase = true))
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .padding(horizontal = 20.dp)
            .padding(top = 14.dp, bottom = 104.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Calls", color = NominoInk, fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.6).sp)
            IconButton(onClick = onRefresh) {
                Icon(Icons.Rounded.Refresh, contentDescription = "Refresh", tint = NominoInk)
            }
        }
        Spacer(Modifier.height(12.dp))

        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            singleLine = true,
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = NominoMute) },
            placeholder = { Text("Search for ID or @", color = NominoMute) },
            shape = CircleShape,
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = NominoSurface,
                unfocusedContainerColor = NominoSurface,
                focusedBorderColor = NominoBrand,
                unfocusedBorderColor = NominoBorder,
            ),
            modifier = Modifier.fillMaxWidth(),
        )

        Spacer(Modifier.height(12.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("all", "outgoing", "incoming", "missed").forEach { key ->
                val selected = filter == key
                Surface(
                    onClick = { filter = key },
                    shape = CircleShape,
                    color = if (selected) NominoInk else NominoSurface,
                    border = if (selected) null else BorderStroke(1.dp, NominoBorder),
                ) {
                    Text(
                        text = key.replaceFirstChar { it.uppercase() },
                        color = if (selected) Color.White else NominoBody,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp),
                    )
                }
            }
        }

        Spacer(Modifier.height(16.dp))

        if (filtered.isEmpty()) {
            Surface(
                shape = RoundedCornerShape(22.dp),
                color = NominoSurface,
                border = BorderStroke(1.dp, NominoBorder),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = "No calls match this filter yet.",
                    color = NominoMute,
                    fontSize = 14.sp,
                    modifier = Modifier.padding(28.dp),
                )
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(filtered, key = { it.id }) { item ->
                    RecentCallRow(recent = item, now = now, onCallBack = { onCallBack(item) })
                }
            }
        }
    }
}

/**
 * Tab 3: Cards & Wallet — houses Nomino Voice Pass, Call Escrow (lock USDC once before calling),
 * Wallet Balance + Circle Faucet, and Settlement Activity.
 */
@Composable
private fun CardsTab(
    account: NominoAccount,
    balanceUsdc: Double?,
    balanceRefreshing: Boolean,
    lockedEscrowUsdc: Double,
    escrowLockBusy: Boolean,
    inActiveCall: Boolean,
    recents: List<NominoRecent>,
    onRefreshBalance: () -> Unit,
    onLockEscrow: (Double) -> Unit,
    onReleaseEscrow: () -> Unit,
    onOpenFaucet: () -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    var copiedAddr by remember { mutableStateOf(false) }
    var copiedId by remember { mutableStateOf(false) }

    LaunchedEffect(copiedAddr) {
        if (copiedAddr) {
            delay(1800)
            copiedAddr = false
        }
    }
    LaunchedEffect(copiedId) {
        if (copiedId) {
            delay(1800)
            copiedId = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .statusBarsPadding()
            .padding(horizontal = 20.dp)
            .padding(top = 14.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Cards", color = NominoInk, fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.6).sp)
            SpinningRefreshIcon(
                refreshing = balanceRefreshing,
                tint = NominoBrand,
                onClick = onRefreshBalance,
            )
        }

        // 1. Sculpted Cobalt Nomino Voice Pass (Numeric ID — moved here!)
        SculptedVoicePass(
            formattedId = account.formattedId,
            handleLabel = account.handleLabel,
            rateLabel = "Default rate · ${account.ratePerMinLabel}",
            copied = copiedId,
            onClick = {
                clipboard.setText(AnnotatedString(account.nominoId))
                copiedId = true
            },
        )

        // 2. Call Escrow Card (Lock USDC once before calling — moved here!)
        CallEscrowPanel(
            balanceUsdc = balanceUsdc,
            lockedUsdc = lockedEscrowUsdc,
            busy = escrowLockBusy,
            inActiveCall = inActiveCall,
            onLock = onLockEscrow,
            onRelease = onReleaseEscrow,
        )

        // 3. Wallet Balance & Funding Card
        Surface(
            shape = RoundedCornerShape(24.dp),
            color = NominoInk,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(22.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("WALLET BALANCE", color = NominoMint, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.sp)
                    Surface(
                        onClick = onRefreshBalance,
                        shape = CircleShape,
                        color = Color.White.copy(alpha = 0.12f),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Icon(Icons.Rounded.Refresh, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                            Text(if (balanceRefreshing) "Syncing…" else "Reload", color = Color.White, fontSize = 11.5.sp)
                        }
                    }
                }
                Spacer(Modifier.height(10.dp))
                Text(
                    text = "${balanceUsdc?.let { String.format("%.2f", it) } ?: "—"} USDC",
                    color = Color.White,
                    fontSize = 34.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = (-1).sp,
                )
                Spacer(Modifier.height(12.dp))

                Surface(
                    onClick = {
                        account.address?.let {
                            clipboard.setText(AnnotatedString(it))
                            copiedAddr = true
                        }
                    },
                    shape = CircleShape,
                    color = Color.White.copy(alpha = 0.1f),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = shortAddress(account.address),
                            color = Color.White,
                            fontSize = 13.sp,
                            fontFamily = FontFamily.Monospace,
                        )
                        Icon(
                            imageVector = if (copiedAddr) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                            contentDescription = "Copy address",
                            tint = NominoMint,
                            modifier = Modifier.size(15.dp),
                        )
                    }
                }

                Spacer(Modifier.height(16.dp))
                Button(
                    onClick = {
                        account.address?.let { clipboard.setText(AnnotatedString(it)) }
                        onOpenFaucet()
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(containerColor = NominoMint, contentColor = Color(0xFF0A261B)),
                ) {
                    Text("Fund wallet (Free test USDC)", fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        // 4. Settlement Activity
        Surface(
            shape = RoundedCornerShape(22.dp),
            color = NominoSurface,
            border = BorderStroke(1.dp, NominoBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Text("Settlement Activity", color = NominoInk, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(12.dp))
                val paid = recents.filter { it.amountUsdc > 0.0 }
                if (paid.isEmpty()) {
                    Text(
                        text = "No paid call settlements yet. Saved contact calls stay free.",
                        color = NominoMute,
                        fontSize = 13.sp,
                    )
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        paid.forEach { r ->
                            RecentCallRow(recent = r, onCallBack = {})
                        }
                    }
                }
            }
        }
    }
}

/**
 * Tab 4: Dedicated Saved Contacts Page (paired with Floating "+" icon to save a new contact!).
 */
@Composable
private fun ContactsTab(
    contacts: List<NominoContact>,
    onAddContactClick: () -> Unit,
    onRemoveContact: (String) -> Unit,
    onCallContact: (NominoContact) -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .statusBarsPadding()
            .padding(horizontal = 20.dp)
            .padding(top = 14.dp, bottom = 156.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text("Saved Contacts", color = NominoInk, fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.6).sp)
                Text("Free peer-to-peer calls · Live online status", color = NominoMute, fontSize = 13.sp)
            }
            Surface(
                shape = CircleShape,
                color = NominoMintSoft,
            ) {
                Text(
                    text = "${contacts.size} saved",
                    color = NominoGood,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                )
            }
        }

        if (contacts.isEmpty()) {
            Surface(
                onClick = onAddContactClick,
                shape = RoundedCornerShape(22.dp),
                color = NominoSurface,
                border = BorderStroke(1.dp, NominoBorder),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(28.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text("No saved contacts yet", color = NominoInk, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Text(
                        "Tap the + button below to save a friend by their Nomino ID or @username for free calls.",
                        color = NominoMute,
                        fontSize = 13.5.sp,
                    )
                }
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                contacts.forEach { contact ->
                    Surface(
                        shape = RoundedCornerShape(20.dp),
                        color = NominoSurface,
                        border = BorderStroke(1.dp, NominoBorder),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onCallContact(contact) }
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            PeerAvatar(
                                name = contact.title,
                                avatarUrl = contact.avatarUrl,
                                size = 46.dp,
                                online = contact.online,
                                onlineBorderColor = NominoSurface,
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(contact.title, color = NominoInk, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Text(contact.subtitle, color = NominoMute, fontSize = 12.sp)
                                    if (contact.online) {
                                        Surface(
                                            shape = CircleShape,
                                            color = NominoMintSoft,
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(6.dp)
                                                        .clip(CircleShape)
                                                        .background(Color(0xFF10B981)),
                                                )
                                                Text("Active now", color = NominoGood, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
                                            }
                                        }
                                    } else {
                                        Text("· Offline", color = NominoMute, fontSize = 11.5.sp)
                                    }
                                }
                            }
                            IconButton(onClick = { onCallContact(contact) }) {
                                Icon(Icons.Rounded.Call, contentDescription = "Call", tint = NominoBrand, modifier = Modifier.size(20.dp))
                            }
                            IconButton(onClick = { onRemoveContact(contact.nominoId) }) {
                                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Remove", tint = NominoBad, modifier = Modifier.size(20.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Account, Copy ID & Settings Modal Sheet — opened by tapping @handle or ZV avatar in the top header.
 * Includes Profile Photo settings, Copy Numeric ID, Display Name, and "Are you sure?" Sign-out confirmation!
 */
@Composable
private fun AccountSettingsSheetContent(
    account: NominoAccount,
    backgroundAllowed: Boolean,
    notificationsAllowed: Boolean,
    biometricAvailable: Boolean,
    biometricEnabled: Boolean,
    onToggleBiometrics: (Boolean) -> Unit,
    onRequestBackgroundPermission: () -> Unit,
    onRequestNotificationPermission: () -> Unit,
    onPickProfilePhoto: () -> Unit,
    onSaveProfile: (displayName: String, ratePerSecond: String?) -> Unit,
    onReplayOnboarding: () -> Unit,
    onSignOut: () -> Unit,
    onClose: () -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    var displayName by remember(account.displayName) { mutableStateOf(account.displayName.orEmpty()) }
    var copiedId by remember { mutableStateOf(false) }
    var confirmSignOut by remember { mutableStateOf(false) }

    LaunchedEffect(copiedId) {
        if (copiedId) {
            delay(1800)
            copiedId = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .navigationBarsPadding()
            .padding(horizontal = 22.dp)
            .padding(bottom = 26.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Account & Settings", color = NominoInk, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            IconButton(onClick = onClose) {
                Icon(Icons.Rounded.Close, contentDescription = "Close", tint = NominoInk)
            }
        }

        // Identity & Copy Numeric ID Card
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = NominoCanvas,
            border = BorderStroke(1.dp, NominoBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                    modifier = Modifier.silkClickable(onClick = onPickProfilePhoto),
                ) {
                    Box {
                        PeerAvatar(
                            name = account.displayTitle,
                            avatarUrl = account.avatarUrl,
                            size = 62.dp,
                            online = true,
                            onlineBorderColor = NominoCanvas,
                        )
                        Box(
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .size(22.dp)
                                .clip(CircleShape)
                                .background(NominoInk),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Rounded.CameraAlt, contentDescription = "Change photo", tint = Color.White, modifier = Modifier.size(12.dp))
                        }
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(account.handleLabel, color = NominoInk, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        Text(
                            text = if (account.avatarUrl != null) "Tap photo to update" else "Add profile photo",
                            color = NominoBrand,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }

                // Copy Numeric Nomino ID row
                Surface(
                    onClick = {
                        clipboard.setText(AnnotatedString(account.nominoId))
                        copiedId = true
                    },
                    shape = RoundedCornerShape(14.dp),
                    color = NominoSurface,
                    border = BorderStroke(1.dp, NominoBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text("Nomino ID", color = NominoMute, fontSize = 11.sp)
                            Text(account.formattedId, color = NominoInk, fontSize = 14.5.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold)
                        }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Icon(
                                imageVector = if (copiedId) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                                contentDescription = "Copy ID",
                                tint = if (copiedId) NominoGood else NominoBrand,
                                modifier = Modifier.size(16.dp),
                            )
                            Text(
                                text = if (copiedId) "Copied" else "Copy ID",
                                color = if (copiedId) NominoGood else NominoBrand,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }

        // Calls & Background Permissions (shown to ALL users: battery optimization + high-priority ringtone)
        Text("Calls & Background", color = NominoMute, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = NominoCanvas,
            border = BorderStroke(1.dp, NominoBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Run in background", color = NominoInk, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            text = if (backgroundAllowed) "Unrestricted · Ready for incoming calls" else "Keep Nomino active when minimized",
                            color = if (backgroundAllowed) NominoGood else NominoMute,
                            fontSize = 11.5.sp,
                        )
                    }
                    Surface(
                        onClick = onRequestBackgroundPermission,
                        shape = CircleShape,
                        color = if (backgroundAllowed) NominoMintSoft else NominoInk,
                    ) {
                        Text(
                            text = if (backgroundAllowed) "Enabled" else "Allow",
                            color = if (backgroundAllowed) NominoGood else Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("High-priority alerts & ringtone", color = NominoInk, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            text = if (notificationsAllowed) "Uses your device ringtone for incoming calls" else "Enable full-screen ring alerts",
                            color = if (notificationsAllowed) NominoGood else NominoMute,
                            fontSize = 11.5.sp,
                        )
                    }
                    Surface(
                        onClick = onRequestNotificationPermission,
                        shape = CircleShape,
                        color = if (notificationsAllowed) NominoMintSoft else NominoInk,
                    ) {
                        Text(
                            text = if (notificationsAllowed) "Active" else "Enable",
                            color = if (notificationsAllowed) NominoGood else Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        )
                    }
                }
            }
        }

        // Optional Biometric Lock for already-registered users
        Text("Security", color = NominoMute, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = NominoCanvas,
            border = BorderStroke(1.dp, NominoBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (biometricEnabled) NominoMintSoft else NominoSurface),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Fingerprint,
                            contentDescription = null,
                            tint = if (biometricEnabled) NominoGood else NominoInk,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Biometric lock", color = NominoInk, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            text = when {
                                !biometricAvailable -> "Set up fingerprint or face unlock in device settings"
                                biometricEnabled -> "Fingerprint or face unlock required on launch"
                                else -> "Optional fingerprint or face unlock when opening Nomino"
                            },
                            color = if (biometricEnabled) NominoGood else NominoMute,
                            fontSize = 11.5.sp,
                        )
                    }
                }
                Switch(
                    checked = biometricEnabled,
                    onCheckedChange = { onToggleBiometrics(it) },
                    enabled = biometricAvailable,
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = Color.White,
                        checkedTrackColor = NominoInk,
                        uncheckedThumbColor = Color.White,
                        uncheckedTrackColor = NominoBorder,
                    ),
                )
            }
        }

        // Settings Section (Display name, Save, Sign out with "Are you sure?")
        Text("Settings", color = NominoMute, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)

        OutlinedTextField(
            value = displayName,
            onValueChange = { displayName = it },
            label = { Text("Display name") },
            singleLine = true,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth(),
        )

        Button(
            onClick = { onSaveProfile(displayName, account.ratePerSecond) },
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp),
            shape = CircleShape,
            colors = ButtonDefaults.buttonColors(containerColor = NominoInk, contentColor = Color.White),
        ) {
            Text("Save settings", fontWeight = FontWeight.SemiBold)
        }

        // Sign Out + Smooth Animated "Are you sure?" Confirmation
        AnimatedVisibility(
            visible = !confirmSignOut,
            enter = fadeIn(tween(380, easing = SilkEasing)),
            exit = fadeOut(tween(240)),
        ) {
            OutlinedButton(
                onClick = { confirmSignOut = true },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp),
                shape = CircleShape,
                border = BorderStroke(1.dp, NominoBad.copy(alpha = 0.35f)),
                colors = ButtonDefaults.outlinedButtonColors(containerColor = NominoBadSoft, contentColor = NominoBad),
            ) {
                Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Sign out", fontWeight = FontWeight.SemiBold)
            }
        }

        AnimatedVisibility(
            visible = confirmSignOut,
            enter = fadeIn(tween(420, easing = SilkEasing)) + expandVertically(tween(480, easing = SilkEasing)),
            exit = fadeOut(tween(240)) + shrinkVertically(tween(320)),
        ) {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = NominoBadSoft,
                border = BorderStroke(1.dp, NominoBad.copy(alpha = 0.35f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        text = "Are you sure you want to sign out?",
                        color = NominoBad,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = "You will stop receiving incoming Nomino calls on this device until you sign back in.",
                        color = NominoBad.copy(alpha = 0.82f),
                        fontSize = 12.5.sp,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = { confirmSignOut = false },
                            modifier = Modifier
                                .weight(1f)
                                .height(46.dp),
                            shape = CircleShape,
                            border = BorderStroke(1.dp, NominoBorder),
                            colors = ButtonDefaults.outlinedButtonColors(containerColor = Color.White, contentColor = NominoInk),
                        ) {
                            Text("Cancel", fontWeight = FontWeight.SemiBold)
                        }
                        Button(
                            onClick = onSignOut,
                            modifier = Modifier
                                .weight(1f)
                                .height(46.dp),
                            shape = CircleShape,
                            colors = ButtonDefaults.buttonColors(containerColor = NominoBad, contentColor = Color.White),
                        ) {
                            Text("Yes, sign out", fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

/**
 * Save New Contact Bottom Sheet — searches real Nomino accounts by @username or 12-digit ID,
 * displays their real synced profile photo + live Online status (or "User not available"), then saves!
 */
@Composable
private fun AddContactSheetContent(
    query: String,
    loading: Boolean,
    lookup: io.nomino.app.data.UserLookupResult?,
    savedContacts: List<NominoContact>,
    onQueryChange: (String) -> Unit,
    onAddContact: (String) -> Unit,
    onClose: () -> Unit,
) {
    val notAvailable = !loading && lookup != null && !lookup.exists
    val isSelf = !loading && lookup?.isSelf == true
    val alreadySaved = !loading && lookup?.exists == true && lookup.nominoId != null &&
        savedContacts.any { it.nominoId.equals(lookup.nominoId, ignoreCase = true) }
    val canSave = !loading && lookup != null && lookup.exists && !lookup.isSelf && !alreadySaved

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 22.dp)
            .padding(bottom = 26.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Save new contact", color = NominoInk, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            IconButton(onClick = onClose) {
                Icon(Icons.Rounded.Close, contentDescription = "Close", tint = NominoInk)
            }
        }
        Text(
            text = "Find anyone on Nomino by their 12-digit ID or @username for free calls.",
            color = NominoMute,
            fontSize = 13.5.sp,
        )
        OutlinedTextField(
            value = query,
            onValueChange = onQueryChange,
            singleLine = true,
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = NominoMute) },
            placeholder = { Text("Search for ID or @") },
            shape = RoundedCornerShape(16.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = NominoBrand,
                unfocusedBorderColor = NominoBorder,
            ),
            modifier = Modifier.fillMaxWidth(),
        )

        // Live Database Account Search Result (Photo + Online Status or "User not available")
        when {
            loading -> {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(NominoCanvas)
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = NominoBrand)
                    Text("Searching Nomino accounts…", color = NominoMute, fontSize = 13.5.sp)
                }
            }

            notAvailable -> {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = NominoBadSoft,
                    border = BorderStroke(1.dp, NominoBad.copy(alpha = 0.25f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text("User not available", color = NominoBad, fontSize = 14.5.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(2.dp))
                        Text(
                            "No Nomino account matches \"${query.trim()}\". Check the ID or @username.",
                            color = NominoBad.copy(alpha = 0.85f),
                            fontSize = 12.5.sp,
                        )
                    }
                }
            }

            isSelf -> {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(NominoCanvas)
                        .padding(14.dp),
                ) {
                    Text("That is your own Nomino account.", color = NominoMute, fontSize = 13.sp)
                }
            }

            lookup != null && lookup.exists -> {
                Surface(
                    shape = RoundedCornerShape(18.dp),
                    color = NominoCanvas,
                    border = BorderStroke(1.dp, if (lookup.online) NominoMint else NominoBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        PeerAvatar(
                            name = lookup.title,
                            avatarUrl = lookup.avatarUrl,
                            size = 46.dp,
                            online = lookup.online,
                            onlineBorderColor = NominoCanvas,
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(lookup.title, color = NominoInk, fontSize = 15.5.sp, fontWeight = FontWeight.Bold)
                            Text(
                                text = if (alreadySaved) {
                                    "Already in Saved Contacts"
                                } else {
                                    "${if (lookup.online) "Online now" else "Offline"} · Verified Nomino account"
                                },
                                color = if (lookup.online || alreadySaved) NominoGood else NominoMute,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }
                }
            }
        }

        Button(
            onClick = {
                val dest = lookup?.nominoId ?: query.trim()
                if (dest.isNotBlank()) onAddContact(dest)
            },
            enabled = canSave,
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
            shape = CircleShape,
            colors = ButtonDefaults.buttonColors(
                containerColor = NominoInk,
                contentColor = Color.White,
                disabledContainerColor = NominoChip,
                disabledContentColor = NominoMute,
            ),
        ) {
            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(19.dp))
            Spacer(Modifier.width(8.dp))
            Text(
                text = when {
                    notAvailable -> "User not available"
                    alreadySaved -> "Already saved"
                    canSave && lookup != null -> "Save ${lookup.title}"
                    else -> "Search for ID or @"
                },
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

/**
 * DB-Verified Dial Sheet — checks every searched username / Nomino ID live against Supabase Postgres,
 * shows "User not available" if absent, and displays real synced Profile Photo + Live Online status if found.
 */
@Composable
private fun DialSheetContent(
    state: NominoUiState,
    account: NominoAccount,
    contacts: List<NominoContact>,
    onQueryChange: (String) -> Unit,
    onLockEscrow: (Double) -> Unit,
    onOpenFaucet: () -> Unit,
    onClose: () -> Unit,
    onStartCall: (target: String, peerName: String?, peerAvatar: String?, budgetUsdc: Double, isFree: Boolean, ratePerSec: Long) -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    var budgetUsdc by remember(state.lockedEscrowUsdc) {
        mutableStateOf(if (state.lockedEscrowUsdc > 0.0) state.lockedEscrowUsdc else 10.0)
    }
    val lookup = state.lookupResult
    val notAvailable = !state.lookupLoading && lookup != null && !lookup.exists
    val isSelf = !state.lookupLoading && lookup?.isSelf == true
    val foundValid = !state.lookupLoading && lookup != null && lookup.exists && !lookup.isSelf
    val hasPreLockedEscrow = state.lockedEscrowUsdc > 0.0
    val needsUsdcFunding = foundValid && lookup != null && !lookup.isContact && state.balanceUsdc != null && state.balanceUsdc <= 0.0

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 22.dp)
            .padding(bottom = 26.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("New call", color = NominoInk, fontSize = 24.sp, fontWeight = FontWeight.Bold)
            IconButton(onClick = onClose) {
                Icon(Icons.Rounded.Close, contentDescription = "Close", tint = NominoInk)
            }
        }

        // Pre-call Escrow Bar right inside New Call
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = if (hasPreLockedEscrow) NominoMintSoft.copy(alpha = 0.55f) else NominoCanvas,
            border = BorderStroke(1.dp, if (hasPreLockedEscrow) NominoMint else NominoBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Lock,
                        contentDescription = null,
                        tint = if (hasPreLockedEscrow) NominoGood else NominoBrand,
                        modifier = Modifier.size(16.dp),
                    )
                    Column {
                        Text(
                            text = if (hasPreLockedEscrow) {
                                String.format("%.2f USDC locked in escrow", state.lockedEscrowUsdc)
                            } else {
                                "Call Escrow · 0.00 USDC locked"
                            },
                            color = NominoInk,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = if (hasPreLockedEscrow) "Ready for instant paid calls" else "Lock USDC once before dialing",
                            color = NominoMute,
                            fontSize = 11.sp,
                        )
                    }
                }
                if (!hasPreLockedEscrow) {
                    Surface(
                        onClick = { onLockEscrow(budgetUsdc) },
                        shape = CircleShape,
                        color = NominoInk,
                    ) {
                        Text(
                            text = "Lock ${budgetUsdc.toInt()} USDC",
                            color = Color.White,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
                        )
                    }
                }
            }
        }

        OutlinedTextField(
            value = state.lookupQuery,
            onValueChange = onQueryChange,
            singleLine = true,
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = NominoMute, modifier = Modifier.size(20.dp)) },
            placeholder = { Text("Search for ID or @") },
            shape = RoundedCornerShape(18.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = NominoBrand,
                unfocusedBorderColor = NominoBorder,
            ),
            modifier = Modifier.fillMaxWidth(),
        )

        // Live Database Lookup Verdict Card
        when {
            state.lookupLoading -> {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(NominoCanvas)
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = NominoBrand)
                    Text("Checking Nomino directory…", color = NominoMute, fontSize = 13.5.sp)
                }
            }

            notAvailable -> {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = NominoBadSoft,
                    border = BorderStroke(1.dp, NominoBad.copy(alpha = 0.25f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text("User not available", color = NominoBad, fontSize = 14.5.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(2.dp))
                        Text(
                            "No Nomino account matches \"${state.lookupQuery.trim()}\". Check the spelling and try again.",
                            color = NominoBad.copy(alpha = 0.85f),
                            fontSize = 12.5.sp,
                        )
                    }
                }
            }

            isSelf -> {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(NominoCanvas)
                        .padding(14.dp),
                ) {
                    Text("That is your own Nomino account.", color = NominoMute, fontSize = 13.sp)
                }
            }

            foundValid && lookup != null -> {
                Surface(
                    shape = RoundedCornerShape(18.dp),
                    color = NominoCanvas,
                    border = BorderStroke(1.dp, if (lookup.online) NominoMint else NominoBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            PeerAvatar(
                                name = lookup.title,
                                avatarUrl = lookup.avatarUrl,
                                size = 46.dp,
                                online = lookup.online,
                                onlineBorderColor = NominoCanvas,
                            )
                            Column {
                                Text(lookup.title, color = NominoInk, fontSize = 15.5.sp, fontWeight = FontWeight.Bold)
                                Text(
                                    text = "${if (lookup.online) "Online now" else "Offline"} · ${if (lookup.isContact) "Free contact" else "Per-second USDC"}",
                                    color = if (lookup.online) NominoGood else NominoMute,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text(lookup.ratePerMinFormatted, color = NominoInk, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                            Text("USDC/min", color = NominoMute, fontSize = 11.sp)
                        }
                    }
                }

                // Escrow budget chips for paid calls
                if (!lookup.isContact) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Escrow budget", color = NominoBody, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf(5.0, 10.0, 20.0).forEach { chip ->
                                val selected = budgetUsdc == chip
                                Surface(
                                    onClick = { budgetUsdc = chip },
                                    shape = CircleShape,
                                    color = if (selected) NominoInk else NominoChip,
                                ) {
                                    Text(
                                        text = "${chip.toInt()} USDC",
                                        color = if (selected) Color.White else NominoInk,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // USDC Funding Rule Notice for unsaved users when wallet balance is 0
        if (needsUsdcFunding) {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = Color(0xFFFFF7ED),
                border = BorderStroke(1.dp, Color(0xFFFED7AA)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(
                        text = "Fund USDC to call unsaved users",
                        color = Color(0xFF9A3412),
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Spacer(Modifier.height(3.dp))
                    Text(
                        text = "Unsaved peer-to-peer calls settle per second in Arc Testnet USDC. Tap below to copy your wallet address and fund at faucet.circle.com.",
                        color = Color(0xFF9A3412).copy(alpha = 0.85f),
                        fontSize = 12.sp,
                        lineHeight = 16.5.sp,
                    )
                }
            }
        }

        // Start Call CTA (or Fund USDC redirect when unfunded for unsaved peer)
        val effectiveBudget = if (hasPreLockedEscrow) state.lockedEscrowUsdc else budgetUsdc
        Button(
            onClick = {
                if (needsUsdcFunding) {
                    account.address?.let { clipboard.setText(AnnotatedString(it)) }
                    onOpenFaucet()
                    return@Button
                }
                val valid = lookup ?: return@Button
                val dest = valid.nominoId ?: return@Button
                onStartCall(
                    dest,
                    valid.title,
                    valid.avatarUrl,
                    if (valid.isContact) 0.0 else effectiveBudget,
                    valid.isContact,
                    valid.ratePerSecond.toLongOrNull() ?: 1L,
                )
            },
            enabled = foundValid,
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp),
            shape = CircleShape,
            colors = ButtonDefaults.buttonColors(
                containerColor = if (needsUsdcFunding) NominoBrand else NominoInk,
                contentColor = Color.White,
                disabledContainerColor = NominoChip,
                disabledContentColor = NominoMute,
            ),
        ) {
            Icon(
                imageVector = if (needsUsdcFunding) Icons.Rounded.AccountBalanceWallet else Icons.Rounded.Call,
                contentDescription = null,
                modifier = Modifier.size(19.dp),
            )
            Spacer(Modifier.width(8.dp))
            Text(
                text = when {
                    notAvailable -> "User not available"
                    needsUsdcFunding -> "Fund USDC (Circle Faucet)"
                    foundValid && lookup != null -> {
                        when {
                            lookup.isContact -> "Call ${lookup.title} (Free)"
                            hasPreLockedEscrow -> "Call ${lookup.title} (${state.lockedEscrowUsdc.toInt()} USDC escrow)"
                            else -> "Call ${lookup.title} (${budgetUsdc.toInt()} USDC)"
                        }
                    }
                    else -> "Enter a verified @handle or ID"
                },
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }

        if (contacts.isNotEmpty() && state.lookupQuery.isBlank()) {
            Text("Saved contacts", color = NominoMute, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                contacts.take(4).forEach { c ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(NominoCanvas)
                            .clickable {
                                onStartCall(c.nominoId, c.title, c.avatarUrl, 0.0, true, 0L)
                            }
                            .padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        PeerAvatar(name = c.title, avatarUrl = c.avatarUrl, size = 38.dp, online = c.online, onlineBorderColor = NominoCanvas)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(c.title, color = NominoInk, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                "${c.subtitle} · ${if (c.online) "Online" else "Offline"}",
                                color = if (c.online) NominoGood else NominoMute,
                                fontSize = 11.5.sp,
                            )
                        }
                        Icon(Icons.Rounded.Call, contentDescription = null, tint = NominoBrand, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
    }
}

/**
 * Optional Biometric Unlock Gate shown on launch ONLY when an already-registered user
 * opted into Biometric Lock in Settings.
 */
@Composable
fun BiometricLockScreen(
    account: NominoAccount,
    onUnlockClick: () -> Unit,
    onSignOut: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(NominoInk)
            .statusBarsPadding()
            .navigationBarsPadding(),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            NominoLogoMark(size = 56.dp, cornerRadius = 16.dp)
            Spacer(Modifier.height(4.dp))
            PeerAvatar(
                name = account.displayTitle,
                avatarUrl = account.avatarUrl,
                size = 76.dp,
                ringColor = Color.White.copy(alpha = 0.22f),
            )
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    text = account.displayTitle,
                    color = Color.White,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "Verify with biometrics to open Nomino",
                    color = Color.White.copy(alpha = 0.65f),
                    fontSize = 13.5.sp,
                )
            }
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = onUnlockClick,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(54.dp),
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color.White,
                    contentColor = NominoInk,
                ),
            ) {
                Icon(Icons.Rounded.Fingerprint, contentDescription = null, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
                Text("Unlock with biometrics", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            }
            OutlinedButton(
                onClick = onSignOut,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
                shape = CircleShape,
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.16f)),
                colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White.copy(alpha = 0.78f)),
            ) {
                Text("Sign out", fontSize = 14.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}

/**
 * Unslopped Full-Screen WhatsApp-Style Caller UI with fluid Nomino-palette liquid silk
 * background motion (#141923 obsidian ink, #2563EB cobalt, #3B82F6 focus blue, #3FD6A6 mint).
 * Zero concentric pulse rings around the avatar; NEVER counts seconds until phase == "active".
 */
@Composable
private fun LiveCallOverlay(
    call: ActiveCallState,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
    onToggleMute: () -> Unit,
    onToggleSpeaker: () -> Unit,
    onEnd: () -> Unit,
    onCallAgain: () -> Unit,
    onDismissEnded: () -> Unit,
) {
    val infinite = rememberInfiniteTransition(label = "nomino_call_silk")
    val flowPhase by infinite.animateFloat(
        initialValue = 0f,
        targetValue = (2.0 * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            tween(durationMillis = 7600, easing = LinearEasing),
            RepeatMode.Restart,
        ),
        label = "silk_flow",
    )
    val driftPhase by infinite.animateFloat(
        initialValue = 0f,
        targetValue = (2.0 * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            tween(durationMillis = 12800, easing = LinearEasing),
            RepeatMode.Restart,
        ),
        label = "silk_drift",
    )
    val wavePhase by infinite.animateFloat(
        initialValue = 0f,
        targetValue = (2.0 * PI).toFloat(),
        animationSpec = infiniteRepeatable(tween(1550, easing = LinearEasing), RepeatMode.Restart),
        label = "voice_wave",
    )

    val statusText = when {
        call.phase == "ended" -> when (call.reason) {
            "completed" -> "Call ended"
            "declined" -> "Call declined"
            "no_answer" -> "No answer"
            "cancelled" -> "Call cancelled"
            else -> "Call ended"
        }
        call.isLiveAudio -> formatDuration(call.seconds)
        call.isIncomingRinging -> "Incoming voice call"
        call.phase == "ringing" -> "Ringing"
        call.phase == "connecting" -> "Connecting audio"
        else -> "Calling"
    }

    val nominoDeep = Color(0xFF070E1F)
    val nominoBlue = Color(0xFF2563EB)
    val nominoFocus = Color(0xFF3B82F6)
    val nominoSky = Color(0xFF60A5FA)
    val nominoMint = Color(0xFF3FD6A6)
    val nominoMintBright = Color(0xFFA7F3D0)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF09142B), nominoDeep, Color(0xFF050812)),
                ),
            ),
    ) {
        // Razor-sharp additive-blended liquid-silk waves in Nomino's palette (120fps Compose Canvas)
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val energy = if (call.isIncomingRinging) 1.18f else if (call.isLiveAudio) 1.08f else 0.96f

            // Orbiting studio lights (cobalt + mint) with Screen blend
            val g1x = w * (0.26f + 0.22f * sin(driftPhase))
            val g1y = h * (0.24f + 0.09f * cos(driftPhase))
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        (if (call.isIncomingRinging) nominoMint else nominoBlue).copy(alpha = 0.48f),
                        nominoFocus.copy(alpha = 0.18f),
                        Color.Transparent,
                    ),
                    center = Offset(g1x, g1y),
                    radius = maxOf(w, h) * 0.64f,
                ),
                radius = maxOf(w, h) * 0.64f,
                center = Offset(g1x, g1y),
                blendMode = BlendMode.Screen,
            )

            val g2x = w * (0.74f + 0.20f * cos(driftPhase))
            val g2y = h * (0.64f + 0.11f * sin(driftPhase))
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        (if (call.isLiveAudio || call.isIncomingRinging) nominoMint else nominoFocus).copy(alpha = 0.44f),
                        nominoBlue.copy(alpha = 0.16f),
                        Color.Transparent,
                    ),
                    center = Offset(g2x, g2y),
                    radius = maxOf(w, h) * 0.60f,
                ),
                radius = maxOf(w, h) * 0.60f,
                center = Offset(g2x, g2y),
                blendMode = BlendMode.Screen,
            )

            // 5 sharp continuous travelling silk ribbons with dual-pass specular crest lighting
            if (call.phase != "ended") {
                data class SilkWave(
                    val yFrac: Float,
                    val thickness: Float,
                    val amp1: Float,
                    val amp2: Float,
                    val freq1: Float,
                    val freq2: Float,
                    val speed1: Float,
                    val speed2: Float,
                    val phaseOff: Float,
                    val topColor: Color,
                    val midColor: Color,
                    val crestMain: Color,
                    val crestGlow: Color,
                )

                val waves = listOf(
                    SilkWave(
                        yFrac = 0.34f,
                        thickness = 120.dp.toPx(),
                        amp1 = 22.dp.toPx(),
                        amp2 = 10.dp.toPx(),
                        freq1 = 1.4f,
                        freq2 = 2.7f,
                        speed1 = 1f,
                        speed2 = -2f,
                        phaseOff = 0.0f,
                        topColor = (if (call.isIncomingRinging) nominoMint else nominoBlue).copy(alpha = 0.42f),
                        midColor = nominoBlue.copy(alpha = 0.16f),
                        crestMain = (if (call.isIncomingRinging) nominoMintBright else nominoSky).copy(alpha = 0.90f),
                        crestGlow = (if (call.isIncomingRinging) nominoMint else nominoFocus).copy(alpha = 0.42f),
                    ),
                    SilkWave(
                        yFrac = 0.45f,
                        thickness = 145.dp.toPx(),
                        amp1 = 26.dp.toPx(),
                        amp2 = 12.dp.toPx(),
                        freq1 = 1.7f,
                        freq2 = 3.1f,
                        speed1 = 2f,
                        speed2 = 1f,
                        phaseOff = 1.85f,
                        topColor = nominoBlue.copy(alpha = 0.48f),
                        midColor = nominoMint.copy(alpha = 0.22f),
                        crestMain = nominoMint.copy(alpha = 0.95f),
                        crestGlow = nominoMint.copy(alpha = 0.46f),
                    ),
                    SilkWave(
                        yFrac = 0.56f,
                        thickness = 135.dp.toPx(),
                        amp1 = 23.dp.toPx(),
                        amp2 = 10.dp.toPx(),
                        freq1 = 1.95f,
                        freq2 = 3.5f,
                        speed1 = -1f,
                        speed2 = 2f,
                        phaseOff = 3.45f,
                        topColor = (if (call.isLiveAudio || call.isIncomingRinging) nominoMint else nominoFocus).copy(alpha = 0.44f),
                        midColor = nominoBlue.copy(alpha = 0.18f),
                        crestMain = (if (call.isLiveAudio || call.isIncomingRinging) nominoMintBright else nominoSky).copy(alpha = 0.94f),
                        crestGlow = (if (call.isLiveAudio || call.isIncomingRinging) nominoMint else nominoFocus).copy(alpha = 0.46f),
                    ),
                    SilkWave(
                        yFrac = 0.68f,
                        thickness = 145.dp.toPx(),
                        amp1 = 19.dp.toPx(),
                        amp2 = 9.dp.toPx(),
                        freq1 = 1.5f,
                        freq2 = 2.9f,
                        speed1 = 2f,
                        speed2 = -1f,
                        phaseOff = 5.1f,
                        topColor = Color(0xFF1D4ED8).copy(alpha = 0.46f),
                        midColor = nominoFocus.copy(alpha = 0.14f),
                        crestMain = nominoSky.copy(alpha = 0.86f),
                        crestGlow = nominoBlue.copy(alpha = 0.44f),
                    ),
                    SilkWave(
                        yFrac = 0.79f,
                        thickness = 120.dp.toPx(),
                        amp1 = 15.dp.toPx(),
                        amp2 = 7.dp.toPx(),
                        freq1 = 1.8f,
                        freq2 = 3.3f,
                        speed1 = -1f,
                        speed2 = 1f,
                        phaseOff = 2.6f,
                        topColor = nominoMint.copy(alpha = 0.32f),
                        midColor = nominoBlue.copy(alpha = 0.12f),
                        crestMain = nominoMintBright.copy(alpha = 0.80f),
                        crestGlow = nominoMint.copy(alpha = 0.34f),
                    ),
                )

                val steps = 64
                for (wave in waves) {
                    val baseY = h * wave.yFrac
                    val xs = FloatArray(steps + 1)
                    val ys = FloatArray(steps + 1)
                    for (i in 0..steps) {
                        val u = i.toFloat() / steps.toFloat()
                        val x = -w * 0.04f + u * (w * 1.08f)
                        val a = u * (2.0 * PI).toFloat()
                        val dy = (
                            sin(a * wave.freq1 - flowPhase * wave.speed1 + wave.phaseOff) * wave.amp1 +
                                cos(a * wave.freq2 + flowPhase * wave.speed2 + wave.phaseOff * 1.35f) * wave.amp2
                            ) * energy
                        xs[i] = x
                        ys[i] = baseY + dy
                    }

                    val crestPath = Path().apply {
                        moveTo(xs[0], ys[0])
                        for (i in 1 until steps) {
                            val xc = (xs[i] + xs[i + 1]) * 0.5f
                            val yc = (ys[i] + ys[i + 1]) * 0.5f
                            quadraticTo(xs[i], ys[i], xc, yc)
                        }
                        lineTo(xs[steps], ys[steps])
                    }

                    val fillPath = Path().apply {
                        addPath(crestPath)
                        lineTo(w * 1.06f, baseY + wave.thickness + 80.dp.toPx())
                        lineTo(-w * 0.06f, baseY + wave.thickness + 80.dp.toPx())
                        close()
                    }

                    drawPath(
                        path = fillPath,
                        brush = Brush.linearGradient(
                            colors = listOf(wave.topColor, wave.midColor, Color.Transparent),
                            start = Offset(0f, baseY - 36.dp.toPx()),
                            end = Offset(w * 0.25f, baseY + wave.thickness + 40.dp.toPx()),
                        ),
                        blendMode = BlendMode.Screen,
                    )
                    // Soft luminous silk rim bloom
                    drawPath(
                        path = crestPath,
                        brush = Brush.horizontalGradient(
                            colors = listOf(
                                nominoBlue.copy(alpha = 0.08f),
                                wave.crestGlow,
                                nominoMint.copy(alpha = 0.42f),
                                nominoBlue.copy(alpha = 0.08f),
                            ),
                        ),
                        style = Stroke(width = 5.5.dp.toPx(), cap = StrokeCap.Round),
                        blendMode = BlendMode.Plus,
                    )
                    // Razor-sharp specular highlight filament
                    drawPath(
                        path = crestPath,
                        brush = Brush.horizontalGradient(
                            colors = listOf(
                                nominoBlue.copy(alpha = 0.18f),
                                wave.crestMain,
                                Color(0xFFE0F7F0).copy(alpha = 0.94f),
                                wave.crestMain,
                                nominoMint.copy(alpha = 0.18f),
                            ),
                        ),
                        style = Stroke(width = 1.45.dp.toPx(), cap = StrokeCap.Round),
                        blendMode = BlendMode.Plus,
                    )
                }
            }

            // Subtle top/bottom contrast frame (keeps mid-waves vibrant and sharp)
            drawRect(
                brush = Brush.verticalGradient(
                    colors = listOf(
                        Color(0xFF050812).copy(alpha = 0.34f),
                        Color.Transparent,
                        Color.Transparent,
                        Color(0xFF050812).copy(alpha = 0.52f),
                    ),
                ),
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 24.dp, vertical = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            // WhatsApp Top Section: Quiet Encryption Label + Centered Peer Identity & Timer
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Lock,
                        contentDescription = null,
                        tint = nominoMint,
                        modifier = Modifier.size(13.dp),
                    )
                    Text(
                        text = "End-to-end encrypted",
                        color = Color.White.copy(alpha = 0.72f),
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Normal,
                    )
                }

                Spacer(Modifier.height(24.dp))

                Text(
                    text = call.peerLabel,
                    color = Color.White,
                    fontSize = 28.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = (-0.5).sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = call.peerIdFormatted,
                    color = Color.White.copy(alpha = 0.60f),
                    fontSize = 13.5.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Normal,
                )
                Spacer(Modifier.height(10.dp))

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(if (call.isLiveAudio || call.isIncomingRinging) nominoMint else nominoFocus),
                    )
                    Text(
                        text = statusText,
                        color = if (call.isLiveAudio) nominoMint else Color.White.copy(alpha = 0.86f),
                        fontSize = if (call.isLiveAudio) 20.sp else 15.sp,
                        fontFamily = if (call.isLiveAudio) FontFamily.Monospace else FontFamily.Default,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }

            // Center Stage: Clean Circular Avatar (NO concentric pulse rings!) + Live Equalizer
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Box(
                    modifier = Modifier
                        .size(132.dp)
                        .clip(CircleShape)
                        .border(1.5.dp, Color.White.copy(alpha = 0.22f), CircleShape)
                        .padding(4.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    PeerAvatar(
                        name = call.peerLabel,
                        avatarUrl = call.peerAvatarUrl,
                        size = 122.dp,
                        ringColor = Color.Transparent,
                    )
                }

                if (call.phase != "ended") {
                    Spacer(Modifier.height(22.dp))
                    Row(
                        modifier = Modifier.height(30.dp),
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val activeWave = call.isLiveAudio || call.isIncomingRinging
                        val offsets = listOf(0.0f, 0.9f, 1.8f, 2.7f, 3.6f, 4.5f, 5.4f)
                        offsets.forEachIndexed { idx, phaseOff ->
                            val factor = ((sin(wavePhase + phaseOff) + 1f) * 0.5f)
                            val barH = if (activeWave) {
                                val peak = if (idx == 2 || idx == 3 || idx == 4) 26f else 18f
                                6f + factor * (peak - 6f)
                            } else {
                                5f + factor * 5f
                            }
                            Box(
                                modifier = Modifier
                                    .width(3.5.dp)
                                    .height(barH.dp)
                                    .clip(CircleShape)
                                    .background(nominoMint.copy(alpha = if (activeWave) 0.92f else 0.6f)),
                            )
                        }
                    }
                }

                // Post-call settlement summary shown to BOTH caller and callee ONLY after the call ends
                if (call.phase == "ended") {
                    Spacer(Modifier.height(16.dp))
                    Text(
                        text = formatDuration(call.seconds),
                        color = nominoMint,
                        fontSize = 32.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(Modifier.height(16.dp))
                    Text(
                        text = if (call.direction == "outgoing") "Caller summary" else "Callee summary",
                        color = Color.White.copy(alpha = 0.62f),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        CallMetricTile(
                            label = "Rate",
                            value = if (call.isFreeContact) "Free" else String.format("$%.5f/m", (call.ratePerSecond * 60.0) / 1_000_000.0),
                            modifier = Modifier.weight(1f),
                        )
                        CallMetricTile(
                            label = if (call.direction == "outgoing") "Paid" else "Earned",
                            value = if (call.isFreeContact) "$0.00" else String.format("$%.5f", call.owedUsdc),
                            modifier = Modifier.weight(1f),
                        )
                        CallMetricTile(
                            label = if (call.direction == "outgoing") "Escrow" else "Settled",
                            value = if (call.isFreeContact) {
                                "Free"
                            } else if (call.direction == "outgoing") {
                                String.format("%.2f USDC", call.remainingUsdc)
                            } else {
                                "Instant"
                            },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            // Bottom Floating WhatsApp Smoked-Glass Action Capsule
            Surface(
                shape = RoundedCornerShape(26.dp),
                color = nominoDeep.copy(alpha = 0.78f),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.12f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 16.dp),
                ) {
                    when {
                        call.phase == "ended" -> {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Button(
                                    onClick = onDismissEnded,
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(52.dp),
                                    shape = CircleShape,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = Color.White.copy(alpha = 0.12f),
                                        contentColor = Color.White,
                                    ),
                                ) {
                                    Text("Done", fontSize = 15.sp, fontWeight = FontWeight.Medium)
                                }
                                Button(
                                    onClick = onCallAgain,
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(52.dp),
                                    shape = CircleShape,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = nominoMint,
                                        contentColor = nominoDeep,
                                    ),
                                ) {
                                    Icon(Icons.Rounded.Call, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(7.dp))
                                    Text("Call again", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }

                        call.isIncomingRinging -> {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceEvenly,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Box(
                                        modifier = Modifier
                                            .size(62.dp)
                                            .clip(CircleShape)
                                            .background(Color(0xFFE53935))
                                            .clickable(onClick = onDecline),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            Icons.Rounded.CallEnd,
                                            contentDescription = "Decline",
                                            tint = Color.White,
                                            modifier = Modifier.size(26.dp),
                                        )
                                    }
                                    Spacer(Modifier.height(6.dp))
                                    Text("Decline", color = Color.White.copy(alpha = 0.78f), fontSize = 12.sp)
                                }

                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Box(
                                        modifier = Modifier
                                            .size(62.dp)
                                            .clip(CircleShape)
                                            .background(nominoMint)
                                            .clickable(onClick = onAccept),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            Icons.Rounded.Call,
                                            contentDescription = "Accept",
                                            tint = nominoDeep,
                                            modifier = Modifier.size(26.dp),
                                        )
                                    }
                                    Spacer(Modifier.height(6.dp))
                                    Text("Accept", color = nominoMint, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                }
                            }
                        }

                        else -> {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceEvenly,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                CallRoundControl(
                                    icon = Icons.AutoMirrored.Rounded.VolumeUp,
                                    label = if (call.speaker) "Speaker" else "Earpiece",
                                    active = call.speaker,
                                    onClick = onToggleSpeaker,
                                )
                                CallRoundControl(
                                    icon = if (call.muted) Icons.Rounded.MicOff else Icons.Rounded.Mic,
                                    label = if (call.muted) "Unmute" else "Mute",
                                    active = call.muted,
                                    onClick = onToggleMute,
                                )
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Box(
                                        modifier = Modifier
                                            .size(60.dp)
                                            .clip(CircleShape)
                                            .background(Color(0xFFE53935))
                                            .clickable(onClick = onEnd),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            Icons.Rounded.CallEnd,
                                            contentDescription = "End call",
                                            tint = Color.White,
                                            modifier = Modifier.size(26.dp),
                                        )
                                    }
                                    Spacer(Modifier.height(6.dp))
                                    Text(
                                        text = if (call.isLiveAudio) "End" else "Cancel",
                                        color = Color.White.copy(alpha = 0.78f),
                                        fontSize = 12.sp,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CallMetricTile(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = Color.White.copy(alpha = 0.11f),
        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.18f)),
        modifier = modifier,
    ) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Text(label, color = Color.White.copy(alpha = 0.65f), fontSize = 10.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.8.sp)
            Spacer(Modifier.height(3.dp))
            Text(value, color = Color.White, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun CallRoundControl(
    icon: ImageVector,
    label: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            modifier = Modifier
                .size(58.dp)
                .clip(CircleShape)
                .background(if (active) Color.White else Color.White.copy(alpha = 0.15f))
                .clickable(onClick = onClick),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = if (active) NominoInk else Color.White,
                modifier = Modifier.size(24.dp),
            )
        }
        Spacer(Modifier.height(6.dp))
        Text(label, color = Color.White.copy(alpha = 0.8f), fontSize = 12.sp)
    }
}
