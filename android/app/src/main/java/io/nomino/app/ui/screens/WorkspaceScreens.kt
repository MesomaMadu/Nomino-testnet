package io.nomino.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.CallEnd
import androidx.compose.material.icons.rounded.CallMade
import androidx.compose.material.icons.rounded.CallMissed
import androidx.compose.material.icons.rounded.CallReceived
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.nomino.app.data.NominoAccount
import io.nomino.app.data.NominoContact
import io.nomino.app.data.NominoRecent
import io.nomino.app.data.formatDuration
import io.nomino.app.data.formatNominoId
import io.nomino.app.data.formatUsdcPerMinute
import io.nomino.app.data.shortAddress
import io.nomino.app.ui.ActiveCallSession
import io.nomino.app.ui.NominoUiState
import io.nomino.app.ui.WorkspaceTab
import io.nomino.app.ui.theme.NominoBad
import io.nomino.app.ui.theme.NominoBadSoft
import io.nomino.app.ui.theme.NominoBody
import io.nomino.app.ui.theme.NominoBrand
import io.nomino.app.ui.theme.NominoBrandSoft
import io.nomino.app.ui.theme.NominoCanvas
import io.nomino.app.ui.theme.NominoChip
import io.nomino.app.ui.theme.NominoCream
import io.nomino.app.ui.theme.NominoGold
import io.nomino.app.ui.theme.NominoGood
import io.nomino.app.ui.theme.NominoGoodSoft
import io.nomino.app.ui.theme.NominoHair
import io.nomino.app.ui.theme.NominoInk
import io.nomino.app.ui.theme.NominoInkDeep
import io.nomino.app.ui.theme.NominoLine
import io.nomino.app.ui.theme.NominoLogoMark
import io.nomino.app.ui.theme.NominoMint
import io.nomino.app.ui.theme.NominoMute
import io.nomino.app.ui.theme.NominoWhite
import java.util.Calendar

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NativeWorkspaceScreen(
    state: NominoUiState,
    account: NominoAccount,
    onSelectTab: (WorkspaceTab) -> Unit,
    onRefresh: () -> Unit,
    onLookupTarget: (String) -> Unit,
    onStartCall: (String, Boolean, String) -> Unit,
    onToggleMute: () -> Unit,
    onToggleSpeaker: () -> Unit,
    onEndCall: () -> Unit,
    onSaveProfile: (String, String) -> Unit,
    onAddContact: (String) -> Unit,
    onRemoveContact: (String) -> Unit,
    onOpenFaucet: () -> Unit,
    onSignOut: () -> Unit,
    onClearToast: () -> Unit,
) {
    val snackbarHost = remember { SnackbarHostState() }
    val clipboard = LocalClipboardManager.current
    var showDialSheet by remember { mutableStateOf(false) }
    var dialPrefill by remember { mutableStateOf("") }

    LaunchedEffect(state.toastMessage) {
        val msg = state.toastMessage
        if (msg != null) {
            snackbarHost.showSnackbar(msg)
            onClearToast()
        }
    }

    if (state.activeCall != null) {
        NativeActiveCallScreen(
            call = state.activeCall,
            onToggleMute = onToggleMute,
            onToggleSpeaker = onToggleSpeaker,
            onEndCall = onEndCall,
        )
        return
    }

    Scaffold(
        containerColor = NominoCanvas,
        snackbarHost = { SnackbarHost(snackbarHost) },
        floatingActionButton = {
            FloatingActionButton(
                onClick = {
                    dialPrefill = ""
                    showDialSheet = true
                },
                shape = CircleShape,
                containerColor = NominoInk,
                contentColor = NominoWhite,
            ) {
                Icon(Icons.Rounded.Call, contentDescription = "New call")
            }
        },
        bottomBar = {
            NavigationBar(
                containerColor = NominoWhite,
                tonalElevation = 0.dp,
            ) {
                NavigationBarItem(
                    selected = state.selectedTab == WorkspaceTab.HOME,
                    onClick = { onSelectTab(WorkspaceTab.HOME) },
                    icon = { Icon(Icons.Rounded.Home, contentDescription = "Home") },
                    label = { Text("Home", fontWeight = FontWeight.Medium) },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = NominoInk,
                        selectedTextColor = NominoInk,
                        indicatorColor = NominoChip,
                        unselectedIconColor = NominoMute,
                        unselectedTextColor = NominoMute,
                    ),
                )
                NavigationBarItem(
                    selected = state.selectedTab == WorkspaceTab.CALLS,
                    onClick = { onSelectTab(WorkspaceTab.CALLS) },
                    icon = { Icon(Icons.Rounded.Call, contentDescription = "Calls") },
                    label = { Text("Calls", fontWeight = FontWeight.Medium) },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = NominoInk,
                        selectedTextColor = NominoInk,
                        indicatorColor = NominoChip,
                        unselectedIconColor = NominoMute,
                        unselectedTextColor = NominoMute,
                    ),
                )
                NavigationBarItem(
                    selected = state.selectedTab == WorkspaceTab.WALLET,
                    onClick = { onSelectTab(WorkspaceTab.WALLET) },
                    icon = { Icon(Icons.Rounded.AccountBalanceWallet, contentDescription = "Wallet") },
                    label = { Text("Wallet", fontWeight = FontWeight.Medium) },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = NominoInk,
                        selectedTextColor = NominoInk,
                        indicatorColor = NominoChip,
                        unselectedIconColor = NominoMute,
                        unselectedTextColor = NominoMute,
                    ),
                )
                NavigationBarItem(
                    selected = state.selectedTab == WorkspaceTab.ACCOUNT,
                    onClick = { onSelectTab(WorkspaceTab.ACCOUNT) },
                    icon = { Icon(Icons.Rounded.Person, contentDescription = "Account") },
                    label = { Text("Account", fontWeight = FontWeight.Medium) },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = NominoInk,
                        selectedTextColor = NominoInk,
                        indicatorColor = NominoChip,
                        unselectedIconColor = NominoMute,
                        unselectedTextColor = NominoMute,
                    ),
                )
            }
        },
    ) { innerPadding ->
        when (state.selectedTab) {
            WorkspaceTab.HOME -> HomeTabContent(
                modifier = Modifier.padding(innerPadding),
                account = account,
                balanceUsdc = state.balanceUsdc,
                contacts = state.contacts,
                recents = state.recents,
                onRefresh = onRefresh,
                onCopyId = {
                    clipboard.setText(AnnotatedString(formatNominoId(account.nominoId)))
                },
                onQuickDial = { target ->
                    dialPrefill = target
                    showDialSheet = true
                },
            )
            WorkspaceTab.CALLS -> CallsTabContent(
                modifier = Modifier.padding(innerPadding),
                recents = state.recents,
                onDial = { peer ->
                    dialPrefill = peer
                    showDialSheet = true
                },
            )
            WorkspaceTab.WALLET -> WalletTabContent(
                modifier = Modifier.padding(innerPadding),
                account = account,
                balanceUsdc = state.balanceUsdc,
                recents = state.recents,
                onCopyAddress = {
                    account.address?.let { clipboard.setText(AnnotatedString(it)) }
                },
                onOpenFaucet = onOpenFaucet,
                onRefresh = onRefresh,
            )
            WorkspaceTab.ACCOUNT -> LazyColumn(
                modifier = Modifier
                    .padding(innerPadding)
                    .fillMaxSize()
                    .statusBarsPadding(),
                contentPadding = PaddingValues(vertical = 12.dp),
            ) {
                item {
                    AccountAndContactsSheetContent(
                        account = account,
                        contacts = state.contacts,
                        onCopyId = { clipboard.setText(AnnotatedString(formatNominoId(account.nominoId))) },
                        onSaveProfile = onSaveProfile,
                        onAddContact = onAddContact,
                        onRemoveContact = onRemoveContact,
                        onSignOut = onSignOut,
                    )
                }
                item { Spacer(Modifier.height(72.dp)) }
            }
        }
    }

    if (showDialSheet) {
        ModalBottomSheet(
            onDismissRequest = { showDialSheet = false },
            containerColor = NominoWhite,
        ) {
            DialBottomSheetContent(
                initialTarget = dialPrefill,
                contacts = state.contacts,
                preview = state.lookupPreview,
                lookupBusy = state.lookupBusy,
                onLookup = onLookupTarget,
                onCall = { target, isFree, rate ->
                    showDialSheet = false
                    onStartCall(target, isFree, rate)
                },
            )
        }
    }
}

@Composable
private fun HomeTabContent(
    modifier: Modifier,
    account: NominoAccount,
    balanceUsdc: Double?,
    contacts: List<NominoContact>,
    recents: List<NominoRecent>,
    onRefresh: () -> Unit,
    onCopyId: () -> Unit,
    onQuickDial: (String) -> Unit,
) {
    val greeting = remember {
        when (Calendar.getInstance().get(Calendar.HOUR_OF_DAY)) {
            in 0..11 -> "Good morning"
            in 12..17 -> "Good afternoon"
            else -> "Good evening"
        }
    }
    val handleLabel = account.handle?.let { "@$it" } ?: formatNominoId(account.nominoId)
    val balanceLabel = balanceUsdc?.let { String.format("%.2f USDC", it) } ?: "—"

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .statusBarsPadding(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Top Header
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    NominoLogoMark(size = 38.dp, cornerRadius = 12.dp)
                    Column {
                        Text(greeting, fontSize = 12.sp, color = NominoMute)
                        Text(
                            text = handleLabel,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = NominoInk,
                        )
                    }
                }
                IconButton(
                    onClick = onRefresh,
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(NominoWhite),
                ) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Refresh", tint = NominoInk)
                }
            }
        }

        // Sculpted Nomino Voice Pass Card
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(24.dp))
                    .background(
                        Brush.linearGradient(
                            colors = listOf(
                                Color(0xFF4B86F2),
                                Color(0xFF2563EB),
                                Color(0xFF193E9C),
                            ),
                        ),
                    )
                    .clickable(onClick = onCopyId)
                    .padding(22.dp),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "NOMINO VOICE PASS",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            letterSpacing = 1.2.sp,
                            color = NominoWhite.copy(alpha = 0.85f),
                        )
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = NominoWhite.copy(alpha = 0.16f),
                        ) {
                            Text(
                                text = "Arc Testnet",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                color = NominoWhite,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(width = 36.dp, height = 26.dp)
                                .clip(RoundedCornerShape(6.dp))
                                .background(Brush.linearGradient(listOf(NominoCream, NominoGold))),
                        )
                        Text(
                            text = formatNominoId(account.nominoId),
                            fontFamily = FontFamily.Monospace,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.SemiBold,
                            letterSpacing = 0.6.sp,
                            color = NominoWhite,
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Bottom,
                    ) {
                        Column {
                            Text(
                                text = formatUsdcPerMinute(account.ratePerSecond),
                                fontSize = 12.sp,
                                color = NominoWhite.copy(alpha = 0.78f),
                            )
                            Text(
                                text = handleLabel,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = NominoWhite,
                            )
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.ContentCopy,
                                contentDescription = "Copy ID",
                                tint = NominoMint,
                                modifier = Modifier.size(15.dp),
                            )
                            Text(
                                text = "Tap to copy ID",
                                fontSize = 11.sp,
                                color = NominoMint,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }
                }
            }
        }

        // Balance & Calls Summary Bento Row
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = NominoWhite,
                    border = BorderStroke(1.dp, NominoHair),
                    modifier = Modifier.weight(1f),
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text("Wallet Balance", fontSize = 12.sp, color = NominoMute)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = balanceLabel,
                            fontSize = 20.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = NominoInk,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text("Arc Testnet USDC", fontSize = 11.sp, color = NominoGood, fontWeight = FontWeight.Medium)
                    }
                }
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = NominoWhite,
                    border = BorderStroke(1.dp, NominoHair),
                    modifier = Modifier.weight(1f),
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text("Saved Contacts", fontSize = 12.sp, color = NominoMute)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = "${contacts.size}",
                            fontSize = 20.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = NominoInk,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text("Always free calls", fontSize = 11.sp, color = NominoBrand, fontWeight = FontWeight.Medium)
                    }
                }
            }
        }

        // Saved Contacts Quick-Dial Strip
        if (contacts.isNotEmpty()) {
            item {
                Text(
                    text = "Quick dial",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NominoInk,
                )
                Spacer(Modifier.height(10.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(contacts, key = { it.nominoId }) { c ->
                        val title = c.displayName ?: c.handle?.let { "@$it" } ?: c.nominoId
                        Surface(
                            shape = RoundedCornerShape(18.dp),
                            color = NominoWhite,
                            border = BorderStroke(1.dp, NominoHair),
                            modifier = Modifier.clickable { onQuickDial(c.nominoId) },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(34.dp)
                                        .clip(CircleShape)
                                        .background(NominoGoodSoft),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = title.removePrefix("@").take(2).uppercase(),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = NominoGood,
                                    )
                                }
                                Column {
                                    Text(title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = NominoInk)
                                    Text("Saved · Free", fontSize = 11.sp, color = NominoGood)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Recent Calls Preview
        item {
            Text(
                text = "Recent calls",
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = NominoInk,
            )
        }

        if (recents.isEmpty()) {
            item {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = NominoWhite,
                    border = BorderStroke(1.dp, NominoHair),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(20.dp)) {
                        Text("No calls yet", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = NominoInk)
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Tap the call button below to dial any @handle or 12-character Nomino ID.",
                            fontSize = 13.sp,
                            color = NominoMute,
                        )
                    }
                }
            }
        } else {
            items(recents.take(6), key = { it.id }) { recent ->
                RecentCallRow(recent = recent, onClick = { onQuickDial(recent.peer) })
            }
        }

        item { Spacer(Modifier.height(72.dp)) }
    }
}

@Composable
private fun CallsTabContent(
    modifier: Modifier,
    recents: List<NominoRecent>,
    onDial: (String) -> Unit,
) {
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("all") }

    val filtered = remember(recents, query, filter) {
        recents.filter { r ->
            val completed = r.reason == "completed" || r.seconds > 0
            val kind = if (completed) r.direction else "missed"
            val filterOk = filter == "all" || kind == filter
            val queryOk = query.isBlank() || r.peer.contains(query.trim(), ignoreCase = true)
            filterOk && queryOk
        }
    }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .statusBarsPadding(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Text("Calls", fontSize = 26.sp, fontWeight = FontWeight.Bold, color = NominoInk)
        }
        item {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                singleLine = true,
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, tint = NominoMute) },
                placeholder = { Text("Search @handle or Nomino ID", color = NominoMute) },
                shape = RoundedCornerShape(16.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = NominoBrand,
                    unfocusedBorderColor = NominoHair,
                    focusedContainerColor = NominoWhite,
                    unfocusedContainerColor = NominoWhite,
                ),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("all" to "All", "outgoing" to "Outgoing", "incoming" to "Incoming", "missed" to "Missed")
                    .forEach { (key, label) ->
                        val active = filter == key
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = if (active) NominoInk else NominoWhite,
                            border = BorderStroke(1.dp, if (active) NominoInk else NominoHair),
                            modifier = Modifier.clickable { filter = key },
                        ) {
                            Text(
                                text = label,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = if (active) NominoWhite else NominoBody,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                            )
                        }
                    }
            }
        }
        if (filtered.isEmpty()) {
            item {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = NominoWhite,
                    border = BorderStroke(1.dp, NominoHair),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "No matching calls found.",
                        fontSize = 14.sp,
                        color = NominoMute,
                        modifier = Modifier.padding(20.dp),
                    )
                }
            }
        } else {
            items(filtered, key = { it.id }) { recent ->
                RecentCallRow(recent = recent, onClick = { onDial(recent.peer) })
            }
        }
        item { Spacer(Modifier.height(72.dp)) }
    }
}

@Composable
private fun WalletTabContent(
    modifier: Modifier,
    account: NominoAccount,
    balanceUsdc: Double?,
    recents: List<NominoRecent>,
    onCopyAddress: () -> Unit,
    onOpenFaucet: () -> Unit,
    onRefresh: () -> Unit,
) {
    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .statusBarsPadding(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Wallet", fontSize = 26.sp, fontWeight = FontWeight.Bold, color = NominoInk)
                IconButton(
                    onClick = onRefresh,
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(NominoWhite),
                ) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Refresh balance", tint = NominoInk)
                }
            }
        }

        item {
            Surface(
                shape = RoundedCornerShape(24.dp),
                color = NominoInkDeep,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(22.dp)) {
                    Text("Arc Testnet USDC", fontSize = 12.sp, color = NominoMint, fontWeight = FontWeight.Medium)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = balanceUsdc?.let { String.format("%.2f USDC", it) } ?: "0.00 USDC",
                        fontSize = 34.sp,
                        fontWeight = FontWeight.Bold,
                        color = NominoWhite,
                    )
                    Spacer(Modifier.height(14.dp))
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = NominoWhite.copy(alpha = 0.10f),
                        modifier = Modifier.clickable(onClick = onCopyAddress),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = shortAddress(account.address),
                                fontFamily = FontFamily.Monospace,
                                fontSize = 13.sp,
                                color = NominoWhite,
                            )
                            Icon(
                                imageVector = Icons.Rounded.ContentCopy,
                                contentDescription = "Copy address",
                                tint = NominoMint,
                                modifier = Modifier.size(15.dp),
                            )
                        }
                    }
                    Spacer(Modifier.height(18.dp))
                    Button(
                        onClick = onOpenFaucet,
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = NominoMint,
                            contentColor = NominoInkDeep,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Get Test USDC (Circle Faucet)", fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.width(6.dp))
                        Icon(Icons.Rounded.OpenInNew, contentDescription = null, modifier = Modifier.size(16.dp))
                    }
                }
            }
        }

        item {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = NominoWhite,
                border = BorderStroke(1.dp, NominoHair),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Non-custodial settlement", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = NominoInk)
                    Text(
                        "Nomino never holds your balance. Metered voice calls settle per second directly on Arc Testnet, and unused escrow returns automatically.",
                        fontSize = 13.sp,
                        lineHeight = 19.sp,
                        color = NominoBody,
                    )
                }
            }
        }

        if (recents.isNotEmpty()) {
            item {
                Text("Settlement activity", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = NominoInk)
            }
            items(recents.take(10), key = { "w-${it.id}" }) { r ->
                RecentCallRow(recent = r, onClick = {})
            }
        }
        item { Spacer(Modifier.height(72.dp)) }
    }
}

@Composable
private fun RecentCallRow(recent: NominoRecent, onClick: () -> Unit) {
    val completed = recent.reason == "completed" || recent.seconds > 0
    val icon = when {
        !completed -> Icons.Rounded.CallMissed
        recent.direction == "incoming" -> Icons.Rounded.CallReceived
        else -> Icons.Rounded.CallMade
    }
    val tint = when {
        !completed -> NominoBad
        recent.direction == "incoming" -> NominoGood
        else -> NominoBrand
    }
    val bg = when {
        !completed -> NominoBadSoft
        recent.direction == "incoming" -> NominoGoodSoft
        else -> NominoBrandSoft
    }

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = NominoWhite,
        border = BorderStroke(1.dp, NominoHair),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(bg),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(19.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = recent.peer,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NominoInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = if (completed) "${recent.direction.replaceFirstChar { it.uppercase() }} · ${formatDuration(recent.seconds)}" else recent.reason,
                    fontSize = 12.sp,
                    color = NominoMute,
                )
            }
            Text(
                text = if ((recent.amount.toLongOrNull() ?: 0L) > 0L) {
                    String.format("%.4f USDC", recent.amount.toDouble() / 1_000_000.0)
                } else {
                    "Free"
                },
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = if ((recent.amount.toLongOrNull() ?: 0L) > 0L) NominoInk else NominoGood,
            )
        }
    }
}

@Composable
private fun DialBottomSheetContent(
    initialTarget: String,
    contacts: List<NominoContact>,
    preview: io.nomino.app.data.CreatorPreview?,
    lookupBusy: Boolean,
    onLookup: (String) -> Unit,
    onCall: (String, Boolean, String) -> Unit,
) {
    var target by remember(initialTarget) { mutableStateOf(initialTarget) }
    val isContact = contacts.any {
        it.nominoId.equals(target.trim(), ignoreCase = true) ||
            ("@" + (it.handle ?: "")).equals(target.trim(), ignoreCase = true)
    }

    LaunchedEffect(target) {
        if (target.trim().startsWith("@") && target.trim().length >= 4) {
            onLookup(target.trim())
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 24.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Start a call", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = NominoInk)
        OutlinedTextField(
            value = target,
            onValueChange = { target = it },
            singleLine = true,
            placeholder = { Text("@handle or XXXX-XXXX-XXXX", color = NominoMute) },
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth(),
        )

        if (isContact) {
            Surface(shape = RoundedCornerShape(14.dp), color = NominoGoodSoft, modifier = Modifier.fillMaxWidth()) {
                Text(
                    "Saved contact · Free encrypted voice call",
                    color = NominoGood,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(14.dp),
                )
            }
        } else if (preview != null) {
            Surface(shape = RoundedCornerShape(14.dp), color = NominoBrandSoft, modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text("@${preview.handle}", fontWeight = FontWeight.SemiBold, color = NominoInk)
                    Text(
                        "Rate: ${formatUsdcPerMinute(preview.ratePerSecond)} · Arc Testnet USDC",
                        fontSize = 12.sp,
                        color = NominoBrand,
                    )
                }
            }
        } else if (lookupBusy) {
            Text("Checking handle…", fontSize = 12.sp, color = NominoMute)
        }

        Button(
            onClick = {
                val rateLabel = if (isContact) "Free" else formatUsdcPerMinute(preview?.ratePerSecond)
                onCall(target.trim(), isContact, rateLabel)
            },
            enabled = target.trim().length >= 3,
            shape = RoundedCornerShape(999.dp),
            colors = ButtonDefaults.buttonColors(containerColor = NominoInk, contentColor = NominoWhite),
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
        ) {
            Icon(Icons.Rounded.Call, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text(if (isContact) "Call free now" else "Start encrypted call", fontWeight = FontWeight.SemiBold)
        }
        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun AccountAndContactsSheetContent(
    account: NominoAccount,
    contacts: List<NominoContact>,
    onCopyId: () -> Unit,
    onSaveProfile: (String, String) -> Unit,
    onAddContact: (String) -> Unit,
    onRemoveContact: (String) -> Unit,
    onSignOut: () -> Unit,
) {
    var displayName by remember(account) { mutableStateOf(account.displayName.orEmpty()) }
    var rateMin by remember(account) {
        val currentPerMin = ((account.ratePerSecond?.toDoubleOrNull() ?: 1.0) * 60.0) / 1_000_000.0
        mutableStateOf(String.format("%.5f", currentPerMin))
    }
    var newContact by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 24.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Account & Contacts", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = NominoInk)
            TextButton(onClick = onCopyId) {
                Text("Copy ID", color = NominoBrand, fontWeight = FontWeight.SemiBold)
            }
        }

        OutlinedTextField(
            value = displayName,
            onValueChange = { displayName = it },
            singleLine = true,
            label = { Text("Display name") },
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = rateMin,
            onValueChange = { rateMin = it },
            singleLine = true,
            label = { Text("Incoming call rate (USDC / min)") },
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth(),
        )
        Button(
            onClick = { onSaveProfile(displayName, rateMin) },
            shape = RoundedCornerShape(999.dp),
            colors = ButtonDefaults.buttonColors(containerColor = NominoInk, contentColor = NominoWhite),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Save profile & confirm rate", fontWeight = FontWeight.SemiBold)
        }

        Spacer(Modifier.height(4.dp))
        Text("Saved Contacts (Free calls)", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = NominoInk)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedTextField(
                value = newContact,
                onValueChange = { newContact = it },
                singleLine = true,
                placeholder = { Text("@handle or Nomino ID") },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.weight(1f),
            )
            IconButton(
                onClick = {
                    if (newContact.isNotBlank()) {
                        onAddContact(newContact)
                        newContact = ""
                    }
                },
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(NominoInk),
            ) {
                Icon(Icons.Rounded.PersonAdd, contentDescription = "Add contact", tint = NominoWhite)
            }
        }

        contacts.take(5).forEach { c ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(c.displayName ?: c.handle?.let { "@$it" } ?: c.nominoId, fontSize = 14.sp, color = NominoInk)
                IconButton(onClick = { onRemoveContact(c.nominoId) }) {
                    Icon(Icons.Rounded.Delete, contentDescription = "Remove", tint = NominoBad, modifier = Modifier.size(18.dp))
                }
            }
        }

        OutlinedButton(
            onClick = onSignOut,
            shape = RoundedCornerShape(999.dp),
            border = BorderStroke(1.dp, NominoBad.copy(alpha = 0.35f)),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = NominoBad),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Sign out", fontWeight = FontWeight.SemiBold)
        }
        Spacer(Modifier.height(10.dp))
    }
}

@Composable
private fun NativeActiveCallScreen(
    call: ActiveCallSession,
    onToggleMute: () -> Unit,
    onToggleSpeaker: () -> Unit,
    onEndCall: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xFFD6F6E6), Color(0xFFDCE8FF), NominoCanvas),
                ),
            )
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Surface(shape = RoundedCornerShape(999.dp), color = NominoWhite.copy(alpha = 0.85f)) {
            Text(
                text = if (call.isFree) "Saved Contact · Free" else "Metered · ${call.rateLabel}",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = NominoInk,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
            )
        }

        Spacer(Modifier.height(54.dp))

        Box(
            modifier = Modifier
                .size(96.dp)
                .clip(CircleShape)
                .background(NominoBrandSoft),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = call.target.removePrefix("@").take(2).uppercase(),
                fontSize = 28.sp,
                fontWeight = FontWeight.Bold,
                color = NominoBrand,
            )
        }

        Spacer(Modifier.height(18.dp))
        Text(call.target, fontSize = 26.sp, fontWeight = FontWeight.SemiBold, color = NominoInk)
        Spacer(Modifier.height(8.dp))
        Text(
            text = formatDuration(call.elapsedSeconds),
            fontSize = 48.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace,
            color = NominoInk,
        )
        Spacer(Modifier.height(10.dp))
        Text(call.statusText, fontSize = 13.sp, color = NominoBody)

        Spacer(Modifier.weight(1f))

        Row(
            horizontalArrangement = Arrangement.spacedBy(22.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(
                onClick = onToggleMute,
                modifier = Modifier
                    .size(64.dp)
                    .clip(CircleShape)
                    .background(if (call.muted) NominoInk else NominoWhite),
            ) {
                Icon(
                    imageVector = if (call.muted) Icons.Rounded.MicOff else Icons.Rounded.Mic,
                    contentDescription = "Mute",
                    tint = if (call.muted) NominoWhite else NominoInk,
                )
            }
            IconButton(
                onClick = onToggleSpeaker,
                modifier = Modifier
                    .size(64.dp)
                    .clip(CircleShape)
                    .background(if (call.speaker) NominoInk else NominoWhite),
            ) {
                Icon(
                    imageVector = Icons.Rounded.VolumeUp,
                    contentDescription = "Speaker",
                    tint = if (call.speaker) NominoWhite else NominoInk,
                )
            }
            IconButton(
                onClick = onEndCall,
                modifier = Modifier
                    .size(68.dp)
                    .clip(CircleShape)
                    .background(NominoBad),
            ) {
                Icon(
                    imageVector = Icons.Rounded.CallEnd,
                    contentDescription = "End call",
                    tint = NominoWhite,
                )
            }
        }
        Spacer(Modifier.height(28.dp))
    }
}
