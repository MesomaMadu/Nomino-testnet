package io.nomino.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import io.nomino.app.ui.NominoViewModel
import io.nomino.app.ui.screens.NativeUsernameScreen
import io.nomino.app.ui.screens.NativeWelcomeScreen
import io.nomino.app.ui.screens.NativeWorkspaceScreen
import io.nomino.app.ui.theme.NominoCanvas
import io.nomino.app.ui.theme.NominoInk
import io.nomino.app.ui.theme.NominoLogoMark
import io.nomino.app.ui.theme.NominoTheme

class MainActivity : ComponentActivity() {
    private val viewModel: NominoViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleDeepLink(intent)

        setContent {
            NominoTheme {
                val state by viewModel.state.collectAsState()

                when {
                    state.booting -> {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(NominoCanvas),
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                NominoLogoMark(size = 56.dp, cornerRadius = 18.dp)
                                Spacer(Modifier.height(18.dp))
                                CircularProgressIndicator(
                                    modifier = Modifier.size(26.dp),
                                    strokeWidth = 2.5.dp,
                                    color = NominoInk,
                                )
                            }
                        }
                    }

                    state.account == null -> {
                        NativeWelcomeScreen(
                            signingIn = state.signingIn,
                            error = state.authError,
                            onGoogleSignIn = { openCustomTab("https://usenomino.vercel.app/mobile?native_auth=1&provider=google") },
                            onEmailSignIn = { openCustomTab("https://usenomino.vercel.app/mobile?native_auth=1&provider=email") },
                        )
                    }

                    state.account?.handle.isNullOrBlank() -> {
                        NativeUsernameScreen(
                            draft = state.usernameDraft,
                            verdict = state.usernameVerdict,
                            available = state.usernameAvailable,
                            busy = state.usernameBusy,
                            onDraftChange = viewModel::onUsernameChange,
                            onClaim = viewModel::claimUsername,
                            onSignOut = viewModel::signOut,
                        )
                    }

                    else -> {
                        NativeWorkspaceScreen(
                            state = state,
                            account = state.account!!,
                            onSelectTab = viewModel::selectTab,
                            onRefresh = viewModel::refreshWorkspace,
                            onLookupTarget = viewModel::lookupTarget,
                            onStartCall = viewModel::startCall,
                            onToggleMute = viewModel::toggleMute,
                            onToggleSpeaker = viewModel::toggleSpeaker,
                            onEndCall = viewModel::endCall,
                            onSaveProfile = viewModel::saveProfile,
                            onAddContact = viewModel::addContact,
                            onRemoveContact = viewModel::removeContact,
                            onOpenFaucet = { openCustomTab("https://faucet.circle.com") },
                            onSignOut = viewModel::signOut,
                            onClearToast = viewModel::clearToast,
                        )
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLink(intent)
    }

    private fun handleDeepLink(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme == "io.nomino.app" && uri.host == "auth") {
            val code = uri.getQueryParameter("code")
            if (!code.isNullOrBlank()) {
                viewModel.onAuthCodeReceived(code)
            }
        }
    }

    private fun openCustomTab(url: String) {
        val customTabs = CustomTabsIntent.Builder()
            .setShowTitle(true)
            .build()
        customTabs.launchUrl(this, Uri.parse(url))
    }
}
