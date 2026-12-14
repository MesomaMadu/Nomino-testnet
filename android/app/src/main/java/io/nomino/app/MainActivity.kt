package io.nomino.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.lifecycleScope
import io.nomino.app.audio.IncomingCallNotifier
import io.nomino.app.data.OnboardingStep
import io.nomino.app.ui.NominoViewModel
import io.nomino.app.ui.screens.AccountReadyScreen
import io.nomino.app.ui.screens.BiometricLockScreen
import io.nomino.app.ui.screens.ChooseUsernameStepScreen
import io.nomino.app.ui.screens.NativeWorkspaceScreen
import io.nomino.app.ui.screens.PrivySignInStepScreen
import io.nomino.app.ui.screens.ProvisioningAnimationScreen
import io.nomino.app.ui.screens.WalletSetupStepScreen
import io.nomino.app.ui.screens.WelcomeStepScreen
import io.nomino.app.ui.theme.NominoBrand
import io.nomino.app.ui.theme.NominoCanvas
import io.nomino.app.ui.theme.NominoLogoMark
import io.nomino.app.ui.theme.NominoTheme
import io.nomino.app.ui.theme.SilkEasing
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream

class MainActivity : ComponentActivity() {
    private val viewModel: NominoViewModel by viewModels()
    private var pendingAudioAction: (() -> Unit)? = null
    private var backgroundAllowed by mutableStateOf(false)
    private var notificationsAllowed by mutableStateOf(false)
    private var lastPausedAtMs: Long = 0L

    private val micPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        val action = pendingAudioAction
        pendingAudioAction = null
        if (granted) {
            action?.invoke()
        }
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) {
        refreshSystemPermissions()
    }

    private val photoPickerLauncher = registerForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            encodeAndUploadPhoto(uri)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
        )
        handleDeepLink(intent)
        refreshSystemPermissions()
        viewModel.setBiometricAvailable(canUseBiometrics())

        setContent {
            NominoTheme {
                val state by viewModel.state.collectAsState()

                if (state.booting) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(NominoCanvas),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            NominoLogoMark(size = 60.dp, cornerRadius = 18.dp)
                            Spacer(Modifier.height(20.dp))
                            CircularProgressIndicator(
                                modifier = Modifier.size(26.dp),
                                strokeWidth = 2.5.dp,
                                color = NominoBrand,
                            )
                        }
                    }
                    return@NominoTheme
                }

                // Slow, buttery-smooth SILK transitions across all 6 onboarding stages & Dashboard
                AnimatedContent(
                    targetState = state.step,
                    transitionSpec = {
                        val forward = targetState.ordinal >= initialState.ordinal
                        (fadeIn(tween(960, easing = SilkEasing)) +
                            slideInHorizontally(tween(1060, easing = SilkEasing)) { if (forward) it / 6 else -it / 6 } +
                            scaleIn(initialScale = 0.985f, animationSpec = tween(1060, easing = SilkEasing)))
                            .togetherWith(
                                fadeOut(tween(640, easing = SilkEasing)) +
                                    slideOutHorizontally(tween(720, easing = SilkEasing)) { if (forward) -it / 8 else it / 8 },
                            )
                    },
                    label = "root_flow",
                ) { step ->
                    when (step) {
                        OnboardingStep.WELCOME -> WelcomeStepScreen(
                            onGetStarted = viewModel::proceedFromWelcome,
                        )

                        OnboardingStep.SIGN_IN -> PrivySignInStepScreen(
                            signingIn = state.signingIn,
                            error = state.authError,
                            onBack = viewModel::backToWelcome,
                            onGoogleSignIn = { launchDirectGoogleSignIn() },
                            onEmailSignIn = {
                                viewModel.markSigningIn()
                                openCustomTab("https://usenomino.vercel.app/mobile?native_auth=1&provider=email&skip_wallet=1")
                            },
                        )

                        OnboardingStep.CHOOSE_USERNAME -> ChooseUsernameStepScreen(
                            draft = state.usernameDraft,
                            verdict = state.usernameVerdict,
                            available = state.usernameAvailable,
                            avatarDataUrl = state.pendingAvatarDataUrl ?: state.account?.avatarUrl,
                            onDraftChange = viewModel::onUsernameChange,
                            onPickPhoto = { launchPhotoPicker() },
                            onContinue = viewModel::continueFromUsername,
                            onSignOut = viewModel::signOut,
                        )

                        OnboardingStep.WALLET_SETUP -> WalletSetupStepScreen(
                            choice = state.walletChoice,
                            seedInput = state.seedImportInput,
                            derivedAddress = state.seedDerivedAddress,
                            error = state.seedError,
                            onSelectChoice = viewModel::selectWalletChoice,
                            onSeedInputChange = viewModel::onSeedImportChange,
                            onContinue = viewModel::startProvisioningFromWalletStep,
                        )

                        OnboardingStep.PROVISIONING -> ProvisioningAnimationScreen(
                            stage = state.provisioningStage,
                            error = state.provisioningError,
                            onRetry = viewModel::retryProvisioning,
                        )

                        OnboardingStep.ACCOUNT_READY -> {
                            val acc = state.account
                            if (acc != null) {
                                AccountReadyScreen(
                                    account = acc,
                                    onFundWallet = { openCustomTab("https://faucet.circle.com") },
                                    onGoToDashboard = viewModel::finishOnboardingToDashboard,
                                )
                            }
                        }

                        OnboardingStep.DASHBOARD -> {
                            val acc = state.account
                            if (acc != null) {
                                if (state.biometricLocked) {
                                    LaunchedEffect(acc.nominoId) {
                                        promptBiometricAuth(
                                            title = "Unlock Nomino",
                                            subtitle = "Verify with fingerprint or face to continue",
                                            onSuccess = { viewModel.unlockBiometrics() },
                                        )
                                    }
                                    BiometricLockScreen(
                                        account = acc,
                                        onUnlockClick = {
                                            promptBiometricAuth(
                                                title = "Unlock Nomino",
                                                subtitle = "Verify with fingerprint or face to continue",
                                                onSuccess = { viewModel.unlockBiometrics() },
                                            )
                                        },
                                        onSignOut = viewModel::signOut,
                                    )
                                } else {
                                    NativeWorkspaceScreen(
                                        state = state,
                                        account = acc,
                                        onSelectTab = viewModel::selectTab,
                                        onRefreshAll = viewModel::refreshWorkspace,
                                        onRefreshBalance = { viewModel.refreshBalance(userTriggered = true) },
                                        onLockEscrow = viewModel::lockEscrowUsdc,
                                        onReleaseEscrow = viewModel::releaseEscrowUsdc,
                                        onPickProfilePhoto = { launchPhotoPicker() },
                                        onDialQueryChange = viewModel::onDialQueryChange,
                                        onClearDialLookup = viewModel::clearDialLookup,
                                        onContactLookupChange = viewModel::onContactLookupChange,
                                        onClearContactLookup = viewModel::clearContactLookup,
                                        onStartCall = { target, peerName, peerAvatar, budget, isFree, rate ->
                                            ensureMicPermission {
                                                viewModel.startCall(target, peerName, peerAvatar, budget, isFree, rate)
                                            }
                                        },
                                        onAcceptCall = {
                                            ensureMicPermission { viewModel.acceptIncomingCall() }
                                        },
                                        onDeclineCall = viewModel::declineIncomingCall,
                                        onToggleMute = viewModel::toggleMute,
                                        onToggleSpeaker = viewModel::toggleSpeaker,
                                        onEndCall = viewModel::endCall,
                                        onDismissEndedCall = viewModel::dismissEndedCall,
                                        onSaveProfile = viewModel::saveProfile,
                                        onAddContact = viewModel::addContact,
                                        onRemoveContact = viewModel::removeContact,
                                        onOpenFaucet = { openCustomTab("https://faucet.circle.com") },
                                        backgroundAllowed = backgroundAllowed,
                                        notificationsAllowed = notificationsAllowed,
                                        biometricAvailable = state.biometricAvailable,
                                        biometricEnabled = state.biometricEnabled,
                                        onToggleBiometrics = { enable ->
                                            if (enable) {
                                                promptBiometricAuth(
                                                    title = "Enable biometric lock",
                                                    subtitle = "Confirm fingerprint or face unlock for Nomino",
                                                    onSuccess = { viewModel.setBiometricEnabled(true) },
                                                )
                                            } else {
                                                viewModel.setBiometricEnabled(false)
                                            }
                                        },
                                        onRequestBackgroundPermission = { requestBackgroundPermission() },
                                        onRequestNotificationPermission = { requestNotificationPermission() },
                                        onReplayOnboarding = viewModel::replayOnboarding,
                                        onSignOut = viewModel::signOut,
                                        onClearToast = viewModel::clearToast,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    override fun onPause() {
        super.onPause()
        lastPausedAtMs = System.currentTimeMillis()
    }

    override fun onResume() {
        super.onResume()
        refreshSystemPermissions()
        viewModel.setBiometricAvailable(canUseBiometrics())
        if (lastPausedAtMs > 0L && System.currentTimeMillis() - lastPausedAtMs > 45_000L) {
            viewModel.lockIfBiometricsEnabled()
        }
    }

    private fun canUseBiometrics(): Boolean {
        val manager = getSystemService(BiometricManager::class.java) ?: return false
        val authenticators =
            BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.BIOMETRIC_WEAK or
                BiometricManager.Authenticators.DEVICE_CREDENTIAL
        return manager.canAuthenticate(authenticators) == BiometricManager.BIOMETRIC_SUCCESS
    }

    private fun promptBiometricAuth(
        title: String,
        subtitle: String,
        onSuccess: () -> Unit,
    ) {
        if (!canUseBiometrics()) return
        val authenticators =
            BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.BIOMETRIC_WEAK or
                BiometricManager.Authenticators.DEVICE_CREDENTIAL
        val prompt = BiometricPrompt.Builder(this)
            .setTitle(title)
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(authenticators)
            .build()
        prompt.authenticate(
            CancellationSignal(),
            mainExecutor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) {
                    onSuccess()
                }
            },
        )
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLink(intent)
    }

    private fun refreshSystemPermissions() {
        backgroundAllowed = IncomingCallNotifier.isBatteryOptimizationIgnored(this)
        notificationsAllowed = IncomingCallNotifier.hasNotificationPermission(this)
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !IncomingCallNotifier.hasNotificationPermission(this)) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            refreshSystemPermissions()
        }
    }

    private fun requestBackgroundPermission() {
        if (!IncomingCallNotifier.hasNotificationPermission(this) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        runCatching {
            startActivity(IncomingCallNotifier.buildBatteryOptimizationIntent(this))
        }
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

    /**
     * Launches Chrome Custom Tabs directly into Google's native account chooser (direct=1 skips Nomino web login form).
     */
    private fun launchDirectGoogleSignIn() {
        viewModel.markSigningIn()
        openCustomTab("https://usenomino.vercel.app/mobile?native_auth=1&provider=google&direct=1&skip_wallet=1")
    }

    private fun launchPhotoPicker() {
        photoPickerLauncher.launch(
            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
        )
    }

    private fun encodeAndUploadPhoto(uri: Uri) {
        lifecycleScope.launch {
            val dataUrl = withContext(Dispatchers.IO) {
                runCatching {
                    val src = ImageDecoder.createSource(contentResolver, uri)
                    val decoded = ImageDecoder.decodeBitmap(src) { decoder, _, _ ->
                        decoder.isMutableRequired = false
                    }
                    val minSide = minOf(decoded.width, decoded.height)
                    val sx = (decoded.width - minSide) / 2
                    val sy = (decoded.height - minSide) / 2
                    val square = Bitmap.createBitmap(decoded, sx, sy, minSide, minSide)
                    val scaled = Bitmap.createScaledBitmap(square, 256, 256, true)
                    val out = ByteArrayOutputStream()
                    scaled.compress(Bitmap.CompressFormat.JPEG, 86, out)
                    if (square !== decoded) square.recycle()
                    if (scaled !== square) scaled.recycle()
                    decoded.recycle()
                    val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                    "data:image/jpeg;base64,$b64"
                }.getOrNull()
            }
            if (dataUrl != null) {
                viewModel.uploadProfilePhoto(dataUrl)
            }
        }
    }

    private fun ensureMicPermission(action: () -> Unit) {
        val granted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.RECORD_AUDIO,
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            action()
        } else {
            pendingAudioAction = action
            micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun openCustomTab(url: String) {
        val customTabs = CustomTabsIntent.Builder()
            .setShowTitle(true)
            .build()
        customTabs.launchUrl(this, Uri.parse(url))
    }
}
