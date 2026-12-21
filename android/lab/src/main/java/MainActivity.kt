package io.nomino.app

import android.Manifest
import android.accounts.AccountManager
import android.app.Activity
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream

class MainActivity : ComponentActivity() {
    val viewModel: NominoViewModel by viewModels()
    private var pendingAudioAction: (() -> Unit)? = null
    var backgroundAllowed by mutableStateOf(false)
    var notificationsAllowed by mutableStateOf(false)
    private var lastPausedAtMs: Long = 0L
    private var biometricPromptInFlight: Boolean = false
    private var activeBiometricCancel: CancellationSignal? = null
    private var lastAutoPromptNonce: Int = 0

    private val googleAccountPickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val email = result.data?.getStringExtra(AccountManager.KEY_ACCOUNT_NAME)?.trim()
            if (!email.isNullOrBlank()) {
                openDirectGoogleCustomTab(loginHint = email)
            } else {
                openDirectGoogleCustomTab(loginHint = null)
            }
        } else {
            viewModel.cancelSigningIn()
        }
    }

    private val micPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        val action = pendingAudioAction
        pendingAudioAction = null
        if (granted) action?.invoke() else android.widget.Toast.makeText(this, "Enable microphone access in Android settings to talk.", android.widget.Toast.LENGTH_LONG).show()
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
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
        )
        handleIncomingIntent(intent)
        refreshSystemPermissions()
        viewModel.setBiometricAvailable(canUseBiometrics())

        setContent {
            val state by viewModel.state.collectAsState()
            val live = state.activeCall?.phase?.let { it != "ended" } == true
            LaunchedEffect(live) {
                setShowWhenLocked(live)
                setTurnScreenOn(live)
                if (live) cancelActiveBiometricPrompt()
            }
            LabApp(this, state)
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

    fun canUseBiometrics(): Boolean {
        val manager = getSystemService(BiometricManager::class.java) ?: return false
        val authenticators =
            BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.BIOMETRIC_WEAK
        return manager.canAuthenticate(authenticators) == BiometricManager.BIOMETRIC_SUCCESS
    }

    fun cancelActiveBiometricPrompt() {
        runCatching { activeBiometricCancel?.cancel() }
        activeBiometricCancel = null
        biometricPromptInFlight = false
    }

    fun promptBiometricAuth(
        title: String,
        subtitle: String,
        onSuccess: () -> Unit,
        onError: (String) -> Unit = {},
    ) {
        if (!canUseBiometrics() || biometricPromptInFlight || viewModel.state.value.activeCall != null) return
        biometricPromptInFlight = true
        val cancelSignal = CancellationSignal()
        activeBiometricCancel = cancelSignal
        val authenticators =
            BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.BIOMETRIC_WEAK
        val prompt = BiometricPrompt.Builder(this)
            .setTitle(title)
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(authenticators)
            .setNegativeButton("Cancel", mainExecutor) { _, _ -> cancelActiveBiometricPrompt() }
            .build()
        prompt.authenticate(
            cancelSignal,
            mainExecutor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) {
                    activeBiometricCancel = null
                    biometricPromptInFlight = false
                    if (!cancelSignal.isCanceled && viewModel.state.value.activeCall == null) onSuccess()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) {
                    activeBiometricCancel = null
                    biometricPromptInFlight = false
                    val cancelled = errorCode == BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED ||
                        errorCode == BiometricPrompt.BIOMETRIC_ERROR_CANCELED ||
                        errorCode == 13
                    if (!cancelled) {
                        onError(errString?.toString()?.takeIf { it.isNotBlank() } ?: "Biometric check could not complete.")
                    }
                }

                override fun onAuthenticationFailed() {
                    onError("Not recognized. Try again or use device PIN.")
                }
            },
        )
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    fun refreshSystemPermissions() {
        backgroundAllowed = IncomingCallNotifier.isBatteryOptimizationIgnored(this)
        notificationsAllowed = IncomingCallNotifier.hasNotificationPermission(this)
    }

    fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !IncomingCallNotifier.hasNotificationPermission(this)) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            refreshSystemPermissions()
        }
    }

    fun requestBackgroundPermission() {
        if (!IncomingCallNotifier.hasNotificationPermission(this) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        runCatching {
            startActivity(IncomingCallNotifier.buildBatteryOptimizationIntent(this))
        }
    }

    fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return

        // 1. Handle synchronized Android CallStyle notification panel taps (Open / Answer / Decline / End)
        val callAction = intent.getStringExtra(IncomingCallNotifier.EXTRA_CALL_ACTION) ?: intent.action
        val callId = intent.getStringExtra(IncomingCallNotifier.EXTRA_CALL_ID).orEmpty()
        when (callAction) {
            IncomingCallNotifier.ACTION_ANSWER_CALL -> {
                if (!IncomingCallNotifier.consumeAnswer(this, intent, callId)) return
                cancelActiveBiometricPrompt()
                ensureMicPermission {
                    viewModel.handleNotificationCallAction(IncomingCallNotifier.ACTION_ANSWER_CALL, callId)
                }
                return
            }
            // Decline and hang-up are handled only by the non-exported receiver.
            IncomingCallNotifier.ACTION_DECLINE_CALL,
            IncomingCallNotifier.ACTION_END_CALL,
            IncomingCallNotifier.ACTION_OPEN_CALL -> return
        }

        // 2. Handle Chrome Custom Tabs OAuth callback deep link: io.nomino.app.lab://auth?code=...
        val uri = intent.data ?: return
        if (uri.scheme == packageName && uri.host == "auth") {
            val store = getSharedPreferences("lab_auth", MODE_PRIVATE)
            val state = store.getString("state", null) ?: return
            if (uri.getQueryParameter("state") != state ||
                System.currentTimeMillis() - store.getLong("started", 0) !in 0L..900000L) return
            store.edit().clear().apply()
            val code = uri.getQueryParameter("code")
            if (!code.isNullOrBlank()) {
                viewModel.onAuthCodeReceived(code)
            }
        }
    }

    /**
     * Opens Android's native OS Google Account Picker listing all logged-in Google accounts on the phone.
     * The account picker is only a hint. Every account selected here launches OAuth
     * with switch_account=1 so Chrome never silently reuses a stale browser session.
     */
    fun launchDirectGoogleSignIn() {
        viewModel.markSigningIn()
        val pickerIntent = runCatching {
            AccountManager.newChooseAccountIntent(
                null,
                null,
                arrayOf("com.google"),
                null,
                null,
                null,
                null,
            )
        }.getOrNull()
        if (pickerIntent != null) {
            val launched = runCatching {
                googleAccountPickerLauncher.launch(pickerIntent)
            }.isSuccess
            if (launched) return
        }
        openDirectGoogleCustomTab(loginHint = null)
    }

    fun openDirectGoogleCustomTab(loginHint: String?) {
        val hintParam = loginHint?.takeIf { it.isNotBlank() }?.let { "&login_hint=${Uri.encode(it)}" }.orEmpty()
        openAuth("google&direct=1$hintParam")
    }

    fun openAuth(provider: String) {
        viewModel.markSigningIn()
        val state = java.util.UUID.randomUUID().toString()
        getSharedPreferences("lab_auth", MODE_PRIVATE).edit().putString("state", state)
            .putLong("started", System.currentTimeMillis()).apply()
        openCustomTab("https://usenomino.vercel.app/mobile?native_auth=1&lab_state=$state&switch_account=1&provider=$provider")
    }

    fun launchPhotoPicker() {
        photoPickerLauncher.launch(
            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
        )
    }

    fun encodeAndUploadPhoto(uri: Uri) {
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

    fun ensureMicPermission(action: () -> Unit) {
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

    fun openCustomTab(url: String) {
        val customTabs = CustomTabsIntent.Builder()
            .setShowTitle(true)
            .build()
        customTabs.launchUrl(this, Uri.parse(url))
    }
}
