package io.nomino.app.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.MailOutline
import androidx.compose.material.icons.rounded.PersonOutline
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.nomino.app.R
import io.nomino.app.data.NominoAccount
import io.nomino.app.data.SavedDeviceAccount
import io.nomino.app.data.WalletSetupChoice
import io.nomino.app.data.shortAddress
import io.nomino.app.ui.theme.NominoBad
import io.nomino.app.ui.theme.NominoBadSoft
import io.nomino.app.ui.theme.NominoBody
import io.nomino.app.ui.theme.NominoBorder
import io.nomino.app.ui.theme.NominoBrand
import io.nomino.app.ui.theme.NominoBrandSoft
import io.nomino.app.ui.theme.NominoCanvas
import io.nomino.app.ui.theme.NominoGood
import io.nomino.app.ui.theme.NominoInk
import io.nomino.app.ui.theme.NominoLogoMark
import io.nomino.app.ui.theme.NominoMint
import io.nomino.app.ui.theme.NominoMintSoft
import io.nomino.app.ui.theme.NominoMute
import io.nomino.app.ui.theme.NominoSurface
import io.nomino.app.ui.theme.PeerAvatar
import io.nomino.app.ui.theme.SculptedVoicePass
import io.nomino.app.ui.theme.SilkEasing
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

private val LightEmeraldTop = Color(0xFF065F46)
private val LightEmeraldMid = Color(0xFF10B981)
private val LightEmeraldWash = Color(0xFFD1FAE5)

@Composable
private fun LightOnboardingProgressBar(stepIndex: Int, totalSteps: Int = 6) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        for (i in 1..totalSteps) {
            val active = i <= stepIndex
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(3.dp)
                    .clip(CircleShape)
                    .background(
                        when {
                            i == stepIndex -> Color(0xFF059669)
                            active -> Color(0xFF10B981).copy(alpha = 0.35f)
                            else -> Color(0xFFE2E8F0)
                        },
                    ),
            )
        }
    }
}

/**
 * Remotion-choreographed + unslopped 3D satin-porcelain Nomino 4-bar emblem:
 * Each acoustic bar smoothly fades and glides into place sequentially (staggered 140ms),
 * then breathes gently with specular porcelain rim light and subtle 3D parallax sway.
 */
@Composable
private fun FloatingWhiteNominoMark(
    revealProgress: Float,
    modifier: Modifier = Modifier,
) {
    val transition = rememberInfiniteTransition(label = "welcome_3d_mark")
    val phase by transition.animateFloat(
        initialValue = 0f,
        targetValue = (2f * PI).toFloat(),
        animationSpec = infiniteRepeatable(tween(5200, easing = LinearEasing), RepeatMode.Restart),
        label = "phase",
    )

    fun barAlpha(index: Int): Float {
        val start = index * 0.16f
        return ((revealProgress - start) / 0.42f).coerceIn(0f, 1f)
    }

    Canvas(modifier = modifier.size(94.dp)) {
        val s = size.width / 46f
        val stroke = 4.1f * s
        val cy = 23f * s
        val yaw = sin(phase) * 0.22f * revealProgress
        val pitchOffset = cos(phase * 0.5f) * 1.2f * s * revealProgress

        fun draw3DCapsule(x: Float, y1: Float, y2: Float, depthBias: Float, alpha: Float) {
            if (alpha <= 0.01f) return
            val lift = (1f - alpha) * 9f * s
            val sx = 23f * s + (x - 23f * s) * (1f - kotlin.math.abs(yaw) * 0.14f) + yaw * depthBias * s
            val sy1 = y1 + lift + pitchOffset * (0.4f + depthBias * 0.15f)
            val sy2 = y2 + lift + pitchOffset * (0.4f + depthBias * 0.15f)

            // Soft directional depth cast shadow
            drawLine(
                color = Color(0xFF043B2C).copy(alpha = 0.24f * alpha),
                start = Offset(sx + 1.5f * s, sy1 + 2.6f * s),
                end = Offset(sx + 1.5f * s, sy2 + 2.6f * s),
                strokeWidth = stroke * 1.06f,
                cap = StrokeCap.Round,
            )
            // Satin porcelain 3D cylinder shading
            val capsuleBrush = Brush.linearGradient(
                colors = listOf(
                    Color.White.copy(alpha = alpha),
                    Color(0xFFF3FDF9).copy(alpha = alpha),
                    Color(0xFFCFF4E5).copy(alpha = alpha),
                ),
                start = Offset(sx - stroke, sy1),
                end = Offset(sx + stroke, sy2),
            )
            drawLine(
                brush = capsuleBrush,
                start = Offset(sx, sy1),
                end = Offset(sx, sy2),
                strokeWidth = stroke,
                cap = StrokeCap.Round,
            )
            // Crisp specular studio rim line
            drawLine(
                color = Color.White.copy(alpha = 0.88f * alpha),
                start = Offset(sx - stroke * 0.22f, sy1 + stroke * 0.18f),
                end = Offset(sx - stroke * 0.22f, sy2 - stroke * 0.28f),
                strokeWidth = stroke * 0.24f,
                cap = StrokeCap.Round,
            )
        }

        // Bar 1: Horizontal lead-in porcelain pill
        val a0 = barAlpha(0)
        if (a0 > 0.01f) {
            val lift0 = (1f - a0) * 8f * s
            val leadY = cy + lift0 + pitchOffset * 0.35f
            val leadStartX = 9.4f * s + yaw * 1.0f * s
            val leadEndX = 13.8f * s + yaw * 1.0f * s
            drawLine(
                color = Color(0xFF043B2C).copy(alpha = 0.24f * a0),
                start = Offset(leadStartX + 1.5f * s, leadY + 2.6f * s),
                end = Offset(leadEndX + 1.5f * s, leadY + 2.6f * s),
                strokeWidth = stroke * 1.06f,
                cap = StrokeCap.Round,
            )
            drawLine(
                brush = Brush.verticalGradient(
                    listOf(Color.White.copy(alpha = a0), Color(0xFFD2F5E7).copy(alpha = a0)),
                ),
                start = Offset(leadStartX, leadY),
                end = Offset(leadEndX, leadY),
                strokeWidth = stroke,
                cap = StrokeCap.Round,
            )
        }

        val h2 = (7.2f + 1.15f * sin(phase)) * s
        val h3 = (12.4f + 1.45f * sin(phase + 1.05f)) * s
        val h4 = (5.6f + 1.05f * sin(phase + 2.1f)) * s

        draw3DCapsule(18.5f * s, cy - h2, cy + h2, 0.5f, barAlpha(1))
        draw3DCapsule(25.8f * s, cy - h3, cy + h3, -0.3f, barAlpha(2))
        draw3DCapsule(33.1f * s, cy - h4, cy + h4, -1.0f, barAlpha(3))
    }
}

/**
 * Step 1: Welcome Page — Redesigned with Remotion frame-sequenced slow buttery fade-in appearing animation
 * and unslopped botanical-emerald-to-pure-white editorial composition.
 */
@Composable
fun WelcomeStepScreen(
    onGetStarted: () -> Unit,
) {
    var stage by remember { mutableStateOf(0) }

    LaunchedEffect(Unit) {
        delay(120)
        stage = 1 // Atmosphere blooms + staggered 4-bar logo fade-in
        delay(560)
        stage = 2 // "Nomino" wordmark glides & fades in
        delay(520)
        stage = 3 // Line 1 "Voice calls, settled" fades in cleanly on pure white
        delay(320)
        stage = 4 // Line 2 "by the second" fades in
        delay(440)
        stage = 5 // Elevated "Get started" pill + quiet footer appear smoothly
    }

    val skyAlpha by animateFloatAsState(if (stage >= 1) 1f else 0f, tween(1100, easing = SilkEasing), label = "skyA")
    val markReveal by animateFloatAsState(if (stage >= 1) 1f else 0f, tween(1250, easing = SilkEasing), label = "markR")
    val titleAlpha by animateFloatAsState(if (stage >= 2) 1f else 0f, tween(1050, easing = SilkEasing), label = "tA")
    val titleY by animateFloatAsState(if (stage >= 2) 0f else 18f, tween(1050, easing = SilkEasing), label = "tY")
    val line1Alpha by animateFloatAsState(if (stage >= 3) 1f else 0f, tween(1000, easing = SilkEasing), label = "l1A")
    val line1Y by animateFloatAsState(if (stage >= 3) 0f else 14f, tween(1000, easing = SilkEasing), label = "l1Y")
    val line2Alpha by animateFloatAsState(if (stage >= 4) 1f else 0f, tween(1000, easing = SilkEasing), label = "l2A")
    val line2Y by animateFloatAsState(if (stage >= 4) 0f else 14f, tween(1000, easing = SilkEasing), label = "l2Y")
    val ctaAlpha by animateFloatAsState(if (stage >= 5) 1f else 0f, tween(1050, easing = SilkEasing), label = "cA")
    val ctaY by animateFloatAsState(if (stage >= 5) 0f else 22f, tween(1050, easing = SilkEasing), label = "cY")

    val infinite = rememberInfiniteTransition(label = "sky_glow")
    val glowShift by infinite.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(8200, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "glow",
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.White),
    ) {
        // Refined Botanical-Emerald zenith feathering cleanly into pure white by 56% height
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .alpha(skyAlpha),
        ) {
            val h = size.height
            val w = size.width
            drawRect(
                brush = Brush.verticalGradient(
                    0.00f to LightEmeraldTop,
                    0.22f to Color(0xFF0A875D),
                    0.38f to LightEmeraldMid.copy(alpha = 0.72f + glowShift * 0.06f),
                    0.50f to LightEmeraldWash.copy(alpha = 0.52f),
                    0.60f to Color.White,
                    1.00f to Color.White,
                ),
            )
            // Whisper-soft top-center studio radiance behind the porcelain mark
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(NominoMint.copy(alpha = 0.36f), Color.Transparent),
                    center = Offset(w * 0.5f, h * (0.21f + glowShift * 0.02f)),
                    radius = w * 0.72f,
                ),
                center = Offset(w * 0.5f, h * (0.21f + glowShift * 0.02f)),
                radius = w * 0.72f,
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 28.dp, vertical = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.weight(1.05f))

            // Sculpted Porcelain Logo + "Nomino" floating cleanly inside the deep emerald upper canopy
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                FloatingWhiteNominoMark(revealProgress = markReveal)
                Spacer(Modifier.height(10.dp))
                Text(
                    text = "Nomino",
                    color = Color.White,
                    fontSize = 36.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = (-0.9).sp,
                    modifier = Modifier
                        .offset(y = titleY.dp)
                        .alpha(titleAlpha),
                )
            }

            Spacer(Modifier.weight(0.72f))

            // High-contrast editorial two-line tagline resting cleanly in the pure white zone!
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    text = "Voice calls, settled",
                    color = NominoInk,
                    fontSize = 25.sp,
                    lineHeight = 31.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = (-0.5).sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .offset(y = line1Y.dp)
                        .alpha(line1Alpha),
                )
                Text(
                    text = "by the second",
                    color = Color(0xFF065F46),
                    fontSize = 25.sp,
                    lineHeight = 31.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = (-0.5).sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .offset(y = line2Y.dp)
                        .alpha(line2Alpha),
                )
            }

            Spacer(Modifier.weight(1.1f))

            // Elevated pure-white pill CTA ("Get started") + quiet legal footer
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .fillMaxWidth()
                    .offset(y = ctaY.dp)
                    .alpha(ctaAlpha),
            ) {
                Surface(
                    onClick = onGetStarted,
                    shape = CircleShape,
                    color = Color.White,
                    border = BorderStroke(1.dp, Color(0xFFE3EAE7)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(58.dp)
                        .shadow(
                            elevation = 18.dp,
                            shape = CircleShape,
                            ambientColor = Color(0xFF065F46).copy(alpha = 0.14f),
                            spotColor = Color(0xFF065F46).copy(alpha = 0.16f),
                        ),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Text(
                            text = "Get started",
                            color = NominoInk,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.SemiBold,
                            letterSpacing = (-0.2).sp,
                        )
                    }
                }

                Spacer(Modifier.height(18.dp))

                Text(
                    text = "By continuing, you agree to our Privacy Policy\nand Terms of Use.",
                    color = Color(0xFF94A3B8),
                    fontSize = 11.5.sp,
                    lineHeight = 16.sp,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

/**
 * Step 2: Light-Mode Privy Sign-In — Direct Google account chooser on the phone (official 4-color Google G).
 */
@Composable
fun PrivySignInStepScreen(
    signingIn: Boolean,
    error: String?,
    onBack: () -> Unit,
    onGoogleSignIn: () -> Unit,
    onEmailSignIn: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    0.0f to Color(0xFFF0F6FF),
                    0.35f to Color.White,
                    1.0f to Color.White,
                ),
            )
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 24.dp, vertical = 20.dp),
    ) {
        LightOnboardingProgressBar(stepIndex = 2)
        Spacer(Modifier.height(16.dp))

        IconButton(
            onClick = onBack,
            modifier = Modifier
                .size(42.dp)
                .clip(CircleShape)
                .background(NominoCanvas),
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                contentDescription = "Back",
                tint = NominoInk,
            )
        }

        Spacer(Modifier.height(30.dp))

        NominoLogoMark(size = 52.dp, cornerRadius = 15.dp)

        Spacer(Modifier.height(22.dp))

        Text(
            text = "Sign in to Nomino",
            color = NominoInk,
            fontSize = 30.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = (-0.7).sp,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = "Choose one of your Google accounts on this phone, or continue with your email address.",
            color = NominoMute,
            fontSize = 15.sp,
            lineHeight = 22.sp,
        )

        Spacer(Modifier.height(32.dp))

        // Official 4-color Google Sign-In button
        Surface(
            onClick = onGoogleSignIn,
            enabled = !signingIn,
            shape = CircleShape,
            color = Color.White,
            border = BorderStroke(1.2.dp, Color(0xFFD5DCE8)),
            shadowElevation = 2.dp,
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                if (signingIn) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        strokeWidth = 2.2.dp,
                        color = NominoBrand,
                    )
                    Spacer(Modifier.width(12.dp))
                    Text("Opening Google accounts…", color = NominoInk, fontSize = 15.5.sp, fontWeight = FontWeight.Medium)
                } else {
                    Image(
                        painter = painterResource(id = R.drawable.ic_google_g),
                        contentDescription = "Google",
                        modifier = Modifier.size(22.dp),
                    )
                    Spacer(Modifier.width(12.dp))
                    Text(
                        text = "Continue with Google",
                        color = Color(0xFF1F1F1F),
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        OutlinedButton(
            onClick = onEmailSignIn,
            enabled = !signingIn,
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp),
            shape = CircleShape,
            border = BorderStroke(1.dp, NominoBorder),
            colors = ButtonDefaults.outlinedButtonColors(
                containerColor = NominoCanvas,
                contentColor = NominoInk,
            ),
        ) {
            Icon(
                imageVector = Icons.Rounded.MailOutline,
                contentDescription = null,
                tint = NominoInk,
                modifier = Modifier.size(20.dp),
            )
            Spacer(Modifier.width(10.dp))
            Text(
                text = "Continue with email",
                fontSize = 15.5.sp,
                fontWeight = FontWeight.Medium,
            )
        }

        if (!error.isNullOrBlank()) {
            Spacer(Modifier.height(16.dp))
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = NominoBadSoft,
                border = BorderStroke(1.dp, NominoBad.copy(alpha = 0.25f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = error,
                    color = NominoBad,
                    fontSize = 13.5.sp,
                    modifier = Modifier.padding(14.dp),
                )
            }
        }

        Spacer(Modifier.weight(1f))

        Text(
            text = "Your account lets you save contacts, pick a handle, and keep your voice calls private.",
            color = Color(0xFF94A3B8),
            fontSize = 12.5.sp,
            lineHeight = 18.sp,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/**
 * Step 3: Choose Username (Light Mode, Unslopped Minimalist Photo Selector, NO Voice ID assigned yet!).
 */
@Composable
fun ChooseUsernameStepScreen(
    draft: String,
    verdict: String,
    available: Boolean,
    avatarDataUrl: String?,
    onDraftChange: (String) -> Unit,
    onPickPhoto: () -> Unit,
    onContinue: () -> Unit,
    onSignOut: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.White)
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 20.dp),
    ) {
        LightOnboardingProgressBar(stepIndex = 3)
        Spacer(Modifier.height(18.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "Step 3 of 6",
                color = NominoBrand,
                fontSize = 12.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
            TextButton(onClick = onSignOut) {
                Text("Sign out", color = NominoMute, fontSize = 13.sp)
            }
        }

        Spacer(Modifier.height(6.dp))

        Text(
            text = "Choose your username",
            color = NominoInk,
            fontSize = 30.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = (-0.7).sp,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = "Friends can find and call you using your @username. You can also add a profile photo.",
            color = NominoMute,
            fontSize = 14.5.sp,
            lineHeight = 21.sp,
        )

        Spacer(Modifier.height(26.dp))

        // Unslopped tactile light-mode photo selector (replaces generic gradient circle!)
        Surface(
            onClick = onPickPhoto,
            shape = RoundedCornerShape(20.dp),
            color = NominoCanvas,
            border = BorderStroke(1.dp, NominoBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier.padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Box(modifier = Modifier.size(62.dp)) {
                    if (!avatarDataUrl.isNullOrBlank()) {
                        PeerAvatar(
                            name = draft.ifBlank { "Nomino" },
                            avatarUrl = avatarDataUrl,
                            size = 62.dp,
                            ringColor = NominoMint,
                        )
                    } else {
                        // Refined stone/alabaster architectural portrait frame (zero generic gradients)
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(CircleShape)
                                .background(Color.White)
                                .border(1.2.dp, Color(0xFFD5DCE8), CircleShape),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.PersonOutline,
                                contentDescription = "Add profile photo",
                                tint = NominoInk.copy(alpha = 0.72f),
                                modifier = Modifier.size(28.dp),
                            )
                        }
                    }
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .size(24.dp)
                            .clip(CircleShape)
                            .background(NominoInk)
                            .border(2.dp, NominoCanvas, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CameraAlt,
                            contentDescription = "Choose photo",
                            tint = Color.White,
                            modifier = Modifier.size(12.dp),
                        )
                    }
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (avatarDataUrl != null) "Profile photo added" else "Add a profile photo",
                        color = NominoInk,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = "Optional · Shown when you call or appear in contacts",
                        color = NominoMute,
                        fontSize = 12.5.sp,
                    )
                }
            }
        }

        Spacer(Modifier.height(22.dp))

        Text(
            text = "Username",
            color = NominoInk,
            fontSize = 13.5.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(Modifier.height(8.dp))

        OutlinedTextField(
            value = draft,
            onValueChange = onDraftChange,
            singleLine = true,
            leadingIcon = {
                Text("@", color = NominoBrand, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            },
            placeholder = {
                Text("yourname", color = NominoMute.copy(alpha = 0.6f))
            },
            trailingIcon = {
                if (available) {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = "Available",
                        tint = NominoGood,
                    )
                }
            },
            shape = RoundedCornerShape(18.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = Color.White,
                unfocusedContainerColor = NominoCanvas,
                focusedBorderColor = NominoBrand,
                unfocusedBorderColor = NominoBorder,
                focusedTextColor = NominoInk,
                unfocusedTextColor = NominoInk,
                cursorColor = NominoBrand,
            ),
            modifier = Modifier.fillMaxWidth(),
        )

        Spacer(Modifier.height(10.dp))
        Text(
            text = verdict.ifBlank { "Use 3–20 lowercase letters, numbers, or underscores." },
            color = when {
                available -> NominoGood
                verdict.contains("Checking") || verdict.isBlank() -> NominoMute
                else -> NominoBad
            },
            fontSize = 13.sp,
            fontWeight = if (available) FontWeight.SemiBold else FontWeight.Normal,
        )

        Spacer(Modifier.weight(1f))
        Spacer(Modifier.height(28.dp))

        Button(
            onClick = onContinue,
            enabled = available,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            shape = CircleShape,
            colors = ButtonDefaults.buttonColors(
                containerColor = NominoInk,
                contentColor = Color.White,
                disabledContainerColor = Color(0xFFE6EAF2),
                disabledContentColor = NominoMute,
            ),
        ) {
            Text("Continue", fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

/**
 * Step 4: Wallet Setup (Light Mode, Crystal-Clear Human Language — Zero Crypto Jargon!).
 */
@Composable
fun WalletSetupStepScreen(
    choice: WalletSetupChoice,
    seedInput: String,
    derivedAddress: String?,
    error: String?,
    onSelectChoice: (WalletSetupChoice) -> Unit,
    onSeedInputChange: (String) -> Unit,
    onContinue: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.White)
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 20.dp),
    ) {
        LightOnboardingProgressBar(stepIndex = 4)
        Spacer(Modifier.height(22.dp))

        Text(
            text = "Step 4 of 6",
            color = NominoBrand,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            text = "Set up your wallet",
            color = NominoInk,
            fontSize = 30.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = (-0.7).sp,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = "Your wallet holds USDC for paid calls and automatically receives anything you earn.",
            color = NominoMute,
            fontSize = 14.5.sp,
            lineHeight = 21.sp,
        )

        Spacer(Modifier.height(24.dp))

        // Choice 1: Create a new wallet (clear, human language!)
        val smartSelected = choice == WalletSetupChoice.SMART_ACCOUNT
        Surface(
            onClick = { onSelectChoice(WalletSetupChoice.SMART_ACCOUNT) },
            shape = RoundedCornerShape(22.dp),
            color = if (smartSelected) Color(0xFFF4F8FF) else NominoCanvas,
            border = BorderStroke(
                width = if (smartSelected) 1.8.dp else 1.dp,
                color = if (smartSelected) NominoBrand else NominoBorder,
            ),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier.padding(18.dp),
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (smartSelected) NominoBrand else Color.White),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.AutoAwesome,
                        contentDescription = null,
                        tint = if (smartSelected) Color.White else NominoBrand,
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = "Create a new wallet",
                            color = NominoInk,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Surface(
                            shape = CircleShape,
                            color = NominoMintSoft,
                        ) {
                            Text(
                                text = "Recommended",
                                color = NominoGood,
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                            )
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = "We’ll set up a secure wallet for you automatically so you can fund calls and receive payments right away.",
                        color = NominoBody,
                        fontSize = 13.5.sp,
                        lineHeight = 19.sp,
                    )
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        // Choice 2: Import an existing wallet (clear, human language!)
        val importSelected = choice == WalletSetupChoice.IMPORT_SEED
        Surface(
            onClick = { onSelectChoice(WalletSetupChoice.IMPORT_SEED) },
            shape = RoundedCornerShape(22.dp),
            color = if (importSelected) Color(0xFFF4F8FF) else NominoCanvas,
            border = BorderStroke(
                width = if (importSelected) 1.8.dp else 1.dp,
                color = if (importSelected) NominoBrand else NominoBorder,
            ),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (importSelected) NominoInk else Color.White),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Key,
                            contentDescription = null,
                            tint = if (importSelected) Color.White else NominoInk,
                        )
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Import an existing wallet",
                            color = NominoInk,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "Bring your own wallet by entering your 12-word recovery phrase.",
                            color = NominoBody,
                            fontSize = 13.5.sp,
                            lineHeight = 19.sp,
                        )
                    }
                }

                AnimatedVisibility(
                    visible = importSelected,
                    enter = fadeIn(tween(420, easing = SilkEasing)) + expandVertically(tween(500, easing = SilkEasing)),
                    exit = fadeOut(tween(240)) + shrinkVertically(tween(320)),
                ) {
                    Column(modifier = Modifier.padding(top = 16.dp)) {
                        OutlinedTextField(
                            value = seedInput,
                            onValueChange = onSeedInputChange,
                            minLines = 3,
                            maxLines = 4,
                            placeholder = {
                                Text(
                                    "Enter your 12 or 24 recovery words separated by spaces…",
                                    color = NominoMute.copy(alpha = 0.7f),
                                    fontSize = 13.sp,
                                )
                            },
                            shape = RoundedCornerShape(16.dp),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedContainerColor = Color.White,
                                unfocusedContainerColor = Color.White,
                                focusedBorderColor = NominoBrand,
                                unfocusedBorderColor = NominoBorder,
                                focusedTextColor = NominoInk,
                                unfocusedTextColor = NominoInk,
                                cursorColor = NominoBrand,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        )

                        if (!derivedAddress.isNullOrBlank()) {
                            Spacer(Modifier.height(10.dp))
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = NominoGood,
                                    modifier = Modifier.size(16.dp),
                                )
                                Text(
                                    text = "Wallet ready (${shortAddress(derivedAddress)})",
                                    color = NominoGood,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }

                        if (!error.isNullOrBlank()) {
                            Spacer(Modifier.height(8.dp))
                            Text(error, color = NominoBad, fontSize = 12.5.sp)
                        }
                    }
                }
            }
        }

        Spacer(Modifier.weight(1f))
        Spacer(Modifier.height(28.dp))

        val canProceed = smartSelected || !derivedAddress.isNullOrBlank()
        Button(
            onClick = onContinue,
            enabled = canProceed,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            shape = CircleShape,
            colors = ButtonDefaults.buttonColors(
                containerColor = NominoInk,
                contentColor = Color.White,
                disabledContainerColor = Color(0xFFE6EAF2),
                disabledContentColor = NominoMute,
            ),
        ) {
            Text(
                text = if (smartSelected) "Create account & ID" else "Import wallet & continue",
                fontSize = 15.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

/**
 * Clean radio-playing acoustic wave motion for Step 5:
 * 7 sculpted emerald equalizer bars dancing organically with multi-harmonic broadcast rhythms
 * at buttery 60fps — zero circular ripple rings.
 */
@Composable
private fun NominoBreathMorphCanvas(modifier: Modifier = Modifier) {
    val infinite = rememberInfiniteTransition(label = "nomino_radio_vibrations")
    val time by infinite.animateFloat(
        initialValue = 0f,
        targetValue = (2f * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 4200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "radio_time",
    )

    Canvas(modifier = modifier.size(196.dp)) {
        val cx = size.width / 2f
        val cy = size.height / 2f

        // 7 organic radio-wave equalizer bars vibrating smoothly like a live voice broadcast
        val barCount = 7
        val spacing = 15.dp.toPx()
        val strokeW = 7.5.dp.toPx()
        val baseEnvelopes = floatArrayOf(0.32f, 0.58f, 0.86f, 1.0f, 0.82f, 0.56f, 0.30f)
        val freq1 = floatArrayOf(1f, 2f, 1f, 2f, 3f, 2f, 1f)
        val freq2 = floatArrayOf(2f, 3f, 3f, 1f, 2f, 3f, 2f)
        val phaseShift = floatArrayOf(0.0f, 0.9f, 1.8f, 2.5f, 3.4f, 4.3f, 5.1f)

        val barBrush = Brush.verticalGradient(
            listOf(Color(0xFF3FD6A6), Color(0xFF059669)),
        )

        for (i in 0 until barCount) {
            val x = cx + (i - (barCount - 1) / 2f) * spacing
            val v1 = sin(time * freq1[i] + phaseShift[i])
            val v2 = cos(time * freq2[i] - phaseShift[i] * 0.7f)
            val energy = (0.55f + 0.32f * v1 + 0.18f * v2).coerceIn(0.24f, 1.12f)
            val halfH = (36.dp.toPx() * baseEnvelopes[i] * energy).coerceAtLeast(6.dp.toPx())

            drawLine(
                brush = barBrush,
                start = Offset(x, cy - halfH),
                end = Offset(x, cy + halfH),
                strokeWidth = strokeW,
                cap = StrokeCap.Round,
            )
        }
    }
}

/**
 * Step 5: Breathwrk-Inspired Motion Animation Setup Screen (Light Mode, Exact 4-Bar Morphing Replication!).
 */
@Composable
fun ProvisioningAnimationScreen(
    stage: Int,
    error: String?,
    onRetry: () -> Unit,
) {
    val heading = when {
        stage <= 1 -> "Just a second"
        stage == 2 -> "Creating your ID"
        else -> "Almost ready"
    }
    val caption = when {
        stage <= 1 -> "We are creating your account\nand personal Nomino ID."
        stage == 2 -> "Setting up your private wallet\nand numeric voice ID."
        else -> "Saved contacts connect free.\nPaid calls settle by the second."
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    0.0f to Color(0xFFECFDF5),
                    0.42f to Color(0xFFF7FCFA),
                    1.0f to Color.White,
                ),
            )
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 28.dp, vertical = 22.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            // Top quiet Nomino wordmark matching Video 2's top centered brand label
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                LightOnboardingProgressBar(stepIndex = 5)
                Text(
                    text = "Nomino",
                    color = NominoInk.copy(alpha = 0.72f),
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = (-0.2).sp,
                )
            }

            // Centerpiece: Crossfading heading -> 4-bar Breathwrk morph -> Crossfading calm caption
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.fillMaxWidth(),
            ) {
                AnimatedContent(
                    targetState = heading,
                    transitionSpec = {
                        fadeIn(tween(900, easing = SilkEasing)).togetherWith(fadeOut(tween(620)))
                    },
                    label = "prov_heading",
                ) { text ->
                    Text(
                        text = text,
                        color = NominoInk,
                        fontSize = 21.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = (-0.3).sp,
                        textAlign = TextAlign.Center,
                    )
                }

                Spacer(Modifier.height(42.dp))

                NominoBreathMorphCanvas()

                Spacer(Modifier.height(42.dp))

                AnimatedContent(
                    targetState = caption,
                    transitionSpec = {
                        fadeIn(tween(940, easing = SilkEasing)).togetherWith(fadeOut(tween(620)))
                    },
                    label = "prov_caption",
                ) { text ->
                    Text(
                        text = text,
                        color = NominoBody,
                        fontSize = 17.sp,
                        lineHeight = 25.sp,
                        fontWeight = FontWeight.Medium,
                        textAlign = TextAlign.Center,
                    )
                }

                if (!error.isNullOrBlank()) {
                    Spacer(Modifier.height(22.dp))
                    Text(error, color = NominoBad, fontSize = 13.5.sp, textAlign = TextAlign.Center)
                    Spacer(Modifier.height(10.dp))
                    Button(
                        onClick = onRetry,
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(containerColor = NominoInk, contentColor = Color.White),
                    ) {
                        Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Try again", fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            Spacer(Modifier.height(24.dp))
        }
    }
}

/**
 * Step 6: Account Created Final Screen (Light Mode — Reveals newly assigned Numeric Nomino ID!).
 */
@Composable
fun AccountReadyScreen(
    account: NominoAccount,
    onFundWallet: () -> Unit,
    onGoToDashboard: () -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    var copiedAddress by remember { mutableStateOf(false) }
    var revealed by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        delay(80)
        revealed = true
    }

    val cardScale by animateFloatAsState(
        targetValue = if (revealed) 1f else 0.93f,
        animationSpec = tween(durationMillis = 1100, easing = SilkEasing),
        label = "ready_card_scale",
    )
    val cardAlpha by animateFloatAsState(
        targetValue = if (revealed) 1f else 0f,
        animationSpec = tween(durationMillis = 1100, easing = SilkEasing),
        label = "ready_card_alpha",
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    0.0f to Color(0xFFF3F8FF),
                    0.35f to Color.White,
                    1.0f to Color.White,
                ),
            )
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 20.dp),
    ) {
        LightOnboardingProgressBar(stepIndex = 6)
        Spacer(Modifier.height(24.dp))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(NominoMintSoft),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Check,
                    contentDescription = null,
                    tint = NominoGood,
                    modifier = Modifier.size(20.dp),
                )
            }
            Text(
                text = "Account ready",
                color = NominoGood,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }

        Spacer(Modifier.height(14.dp))

        Text(
            text = "Welcome to Nomino,\n${account.handleLabel}",
            color = NominoInk,
            fontSize = 31.sp,
            lineHeight = 36.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = (-0.7).sp,
        )
        Spacer(Modifier.height(10.dp))
        Text(
            text = "Your personal Nomino ID and wallet are ready. Add test USDC now or jump straight to your dashboard.",
            color = NominoMute,
            fontSize = 14.5.sp,
            lineHeight = 21.sp,
        )

        Spacer(Modifier.height(26.dp))

        Box(
            modifier = Modifier
                .scale(cardScale)
                .alpha(cardAlpha),
        ) {
            SculptedVoicePass(
                formattedId = account.formattedId,
                handleLabel = account.handleLabel,
                rateLabel = "Default rate · ${account.ratePerMinLabel}",
            )
        }

        Spacer(Modifier.height(16.dp))

        // Clean light-mode wallet copy pill
        Surface(
            onClick = {
                account.address?.let {
                    clipboard.setText(AnnotatedString(it))
                    copiedAddress = true
                }
            },
            shape = RoundedCornerShape(18.dp),
            color = NominoCanvas,
            border = BorderStroke(1.dp, NominoBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier.padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.AccountBalanceWallet,
                        contentDescription = null,
                        tint = NominoBrand,
                        modifier = Modifier.size(20.dp),
                    )
                    Column {
                        Text("Your wallet address", color = NominoMute, fontSize = 11.5.sp)
                        Text(
                            text = shortAddress(account.address),
                            color = NominoInk,
                            fontSize = 14.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
                Icon(
                    imageVector = if (copiedAddress) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                    contentDescription = "Copy address",
                    tint = if (copiedAddress) NominoGood else NominoMute,
                    modifier = Modifier.size(18.dp),
                )
            }
        }

        Spacer(Modifier.weight(1f))
        Spacer(Modifier.height(28.dp))

        // Action 1: Fund wallet
        OutlinedButton(
            onClick = {
                account.address?.let { clipboard.setText(AnnotatedString(it)) }
                onFundWallet()
            },
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            shape = CircleShape,
            border = BorderStroke(1.2.dp, NominoBrand),
            colors = ButtonDefaults.outlinedButtonColors(
                containerColor = NominoBrandSoft.copy(alpha = 0.55f),
                contentColor = NominoBrand,
            ),
            contentPadding = PaddingValues(horizontal = 20.dp),
        ) {
            Icon(Icons.Rounded.AccountBalanceWallet, contentDescription = null, modifier = Modifier.size(19.dp))
            Spacer(Modifier.width(10.dp))
            Text("Fund wallet", fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold)
        }

        Spacer(Modifier.height(12.dp))

        // Action 2: Go straight to Dashboard
        Button(
            onClick = onGoToDashboard,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            shape = CircleShape,
            colors = ButtonDefaults.buttonColors(
                containerColor = NominoInk,
                contentColor = Color.White,
            ),
        ) {
            Text("Go to Dashboard", fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }
    }
}

/**
 * Default Returning-User Logged-in Email Modal shown when Nomino opens for already-registered users.
 * Displays the user's logged-in email, lets them sign in with biometrics immediately, switch between
 * saved accounts or device Google accounts, and never forces them back through "Get started".
 */
@Composable
fun ReturningAccountModalScreen(
    displayName: String,
    emailLabel: String,
    handleLabel: String,
    avatarUrl: String?,
    savedAccounts: List<SavedDeviceAccount>,
    selectedAccountId: String?,
    biometricAvailable: Boolean,
    biometricRequired: Boolean,
    unlocking: Boolean,
    errorMessage: String?,
    onSelectSavedAccount: (String) -> Unit,
    onBiometricSignIn: () -> Unit,
    onContinueWithoutBiometrics: () -> Unit,
    onSwitchGoogleAccount: () -> Unit,
    onUseEmailSignIn: () -> Unit,
    onRemoveAccount: (String) -> Unit,
) {
    var confirmRemoveId by remember { mutableStateOf<String?>(null) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFFF6F8FB)),
    ) {
        // Subtle light-mode botanical emerald top radiance matching Nomino's brand
        Canvas(modifier = Modifier.fillMaxSize()) {
            drawRect(
                brush = Brush.verticalGradient(
                    0.00f to Color(0xFFE7F7F0),
                    0.34f to Color(0xFFF6F8FB),
                    1.00f to Color(0xFFF6F8FB),
                ),
            )
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(NominoMint.copy(alpha = 0.22f), Color.Transparent),
                    center = Offset(size.width * 0.5f, size.height * 0.14f),
                    radius = size.width * 0.68f,
                ),
                center = Offset(size.width * 0.5f, size.height * 0.14f),
                radius = size.width * 0.68f,
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(26.dp))

            // Brand header
            NominoLogoMark(size = 54.dp, cornerRadius = 16.dp)
            Spacer(Modifier.height(12.dp))
            Text(
                text = "Nomino",
                color = NominoInk,
                fontSize = 24.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.6).sp,
            )

            Spacer(Modifier.weight(1f))
            Spacer(Modifier.height(24.dp))

            // Elevated Logged-in Email Modal Sheet
            Surface(
                shape = RoundedCornerShape(28.dp),
                color = Color.White,
                border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                shadowElevation = 14.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 22.dp, vertical = 24.dp),
                ) {
                    Text(
                        text = "Welcome back",
                        color = NominoInk,
                        fontSize = 23.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.5).sp,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = "Continue with your signed-in account or switch Google accounts on this device.",
                        color = NominoMute,
                        fontSize = 13.5.sp,
                        lineHeight = 19.sp,
                    )

                    Spacer(Modifier.height(18.dp))

                    val displayAccounts = if (savedAccounts.isNotEmpty()) {
                        savedAccounts
                    } else {
                        listOf(
                            SavedDeviceAccount(
                                nominoId = selectedAccountId ?: "active",
                                email = emailLabel.takeIf { it.contains("@") },
                                handle = handleLabel.removePrefix("@").takeIf { it.isNotBlank() },
                                displayName = displayName,
                                avatarUrl = avatarUrl,
                                address = null,
                                refreshToken = null,
                            ),
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        displayAccounts.forEach { acct ->
                            val isSelected = acct.nominoId == (selectedAccountId ?: displayAccounts.first().nominoId)
                            Surface(
                                onClick = { onSelectSavedAccount(acct.nominoId) },
                                shape = RoundedCornerShape(20.dp),
                                color = if (isSelected) Color(0xFFF5F8FF) else NominoCanvas,
                                border = BorderStroke(
                                    width = if (isSelected) 1.5.dp else 1.dp,
                                    color = if (isSelected) NominoBrand.copy(alpha = 0.55f) else NominoBorder,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 14.dp, vertical = 13.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(modifier = Modifier.size(48.dp)) {
                                        PeerAvatar(
                                            name = acct.displayTitle,
                                            avatarUrl = acct.avatarUrl,
                                            size = 48.dp,
                                            ringColor = if (isSelected) NominoMint else NominoBorder,
                                        )
                                        Box(
                                            modifier = Modifier
                                                .align(Alignment.BottomEnd)
                                                .size(13.dp)
                                                .clip(CircleShape)
                                                .background(Color(0xFF10B981))
                                                .border(2.dp, Color.White, CircleShape),
                                        )
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = acct.displayTitle,
                                            color = NominoInk,
                                            fontSize = 15.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Spacer(Modifier.height(2.dp))
                                        Text(
                                            text = acct.emailLabel,
                                            color = NominoMute,
                                            fontSize = 13.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    if (isSelected) {
                                        Box(
                                            modifier = Modifier
                                                .size(24.dp)
                                                .clip(CircleShape)
                                                .background(NominoBrand),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Check,
                                                contentDescription = "Selected account",
                                                tint = Color.White,
                                                modifier = Modifier.size(14.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (!errorMessage.isNullOrBlank()) {
                        Spacer(Modifier.height(14.dp))
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = NominoBadSoft,
                            border = BorderStroke(1.dp, NominoBad.copy(alpha = 0.22f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = errorMessage,
                                color = NominoBad,
                                fontSize = 13.sp,
                                lineHeight = 18.sp,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            )
                        }
                    }

                    Spacer(Modifier.height(20.dp))

                    // Primary CTA: Sign in with biometrics (or Continue if device has no biometrics enrolled)
                    Button(
                        onClick = onBiometricSignIn,
                        enabled = !unlocking,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(56.dp),
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = NominoInk,
                            contentColor = Color.White,
                        ),
                    ) {
                        if (unlocking) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(20.dp),
                                strokeWidth = 2.2.dp,
                                color = Color.White,
                            )
                            Spacer(Modifier.width(10.dp))
                            Text("Signing in…", fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold)
                        } else if (biometricAvailable) {
                            Icon(
                                imageVector = Icons.Rounded.Fingerprint,
                                contentDescription = null,
                                modifier = Modifier.size(21.dp),
                            )
                            Spacer(Modifier.width(10.dp))
                            Text(
                                text = "Sign in with biometrics",
                                fontSize = 15.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        } else {
                            Text(
                                text = "Continue to Nomino",
                                fontSize = 15.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }

                    // Optional direct continue when biometric lock isn't strictly required in Settings
                    if (biometricAvailable && !biometricRequired) {
                        Spacer(Modifier.height(10.dp))
                        OutlinedButton(
                            onClick = onContinueWithoutBiometrics,
                            enabled = !unlocking,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(50.dp),
                            shape = CircleShape,
                            border = BorderStroke(1.dp, NominoBorder),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = NominoCanvas,
                                contentColor = NominoInk,
                            ),
                        ) {
                            Text("Continue without biometrics", fontSize = 14.5.sp, fontWeight = FontWeight.Medium)
                        }
                    }

                    Spacer(Modifier.height(12.dp))

                    // Switch Google account directly via Android's native device Google account chooser
                    Surface(
                        onClick = onSwitchGoogleAccount,
                        enabled = !unlocking,
                        shape = CircleShape,
                        color = Color.White,
                        border = BorderStroke(1.2.dp, Color(0xFFD5DCE8)),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Image(
                                painter = painterResource(id = R.drawable.ic_google_g),
                                contentDescription = "Google",
                                modifier = Modifier.size(20.dp),
                            )
                            Spacer(Modifier.width(10.dp))
                            Text(
                                text = "Choose another Google account",
                                color = Color(0xFF1F1F1F),
                                fontSize = 14.5.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }

                    Spacer(Modifier.height(10.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        TextButton(onClick = onUseEmailSignIn, enabled = !unlocking) {
                            Text("Use email code", color = NominoMute, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                        val removableId = selectedAccountId ?: savedAccounts.firstOrNull()?.nominoId
                        if (!removableId.isNullOrBlank() && savedAccounts.isNotEmpty()) {
                            TextButton(onClick = { confirmRemoveId = removableId }, enabled = !unlocking) {
                                Text("Remove account", color = NominoBad.copy(alpha = 0.85f), fontSize = 13.sp)
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(12.dp))
        }
    }

    if (confirmRemoveId != null) {
        AlertDialog(
            onDismissRequest = { confirmRemoveId = null },
            containerColor = Color.White,
            titleContentColor = NominoInk,
            textContentColor = NominoMute,
            title = { Text("Remove account from device?", fontWeight = FontWeight.SemiBold) },
            text = {
                Text("You can sign back in anytime using your Google account or email.")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val id = confirmRemoveId
                        confirmRemoveId = null
                        if (id != null) onRemoveAccount(id)
                    },
                ) {
                    Text("Remove", color = NominoBad, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmRemoveId = null }) {
                    Text("Cancel", color = NominoMute)
                }
            },
        )
    }
}
