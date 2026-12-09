package io.nomino.app.ui.theme

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Wifi
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.nomino.app.data.initialsOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.URL

// Unslopped Nomino Token System: Obsidian acoustic slate + crisp paper canvas + emerald signal + cobalt Voice Pass
val ObsidianBg = Color(0xFF141923)
val ObsidianSurface = Color(0xFF1D2330)
val ObsidianCard = Color(0xFF232A38)
val ObsidianBorder = Color(0xFF2D3648)
val ObsidianMute = Color(0xFF94A3B8)

val NominoCanvas = Color(0xFFF5F6F9)
val NominoSurface = Color(0xFFFFFFFF)
val NominoInk = Color(0xFF1D2330)
val NominoBody = Color(0xFF4B5563)
val NominoMute = Color(0xFF6B7280)
val NominoBorder = Color(0xFFE4E7EE)
val NominoChip = Color(0xFFECEFF4)
val NominoMint = Color(0xFF3FD6A6)
val NominoMintSoft = Color(0xFFD6F6E6)
val NominoBrand = Color(0xFF2563EB)
val NominoBrandSoft = Color(0xFFE8F0FF)
val NominoCobaltLight = Color(0xFF5C96F5)
val NominoCobaltDeep = Color(0xFF193C9C)
val NominoGood = Color(0xFF0F7A4D)
val NominoGold = Color(0xFFE6C873)
val NominoBad = Color(0xFFD92D20)
val NominoBadSoft = Color(0xFFFEE4E2)

/** Slow, buttery-smooth exponential deceleration curve for effortless unhurried transitions. */
val SilkEasing = CubicBezierEasing(0.19f, 1f, 0.22f, 1f)

/**
 * Slow, buttery-smooth press scale on any tap across the app.
 */
fun Modifier.silkClickable(
    enabled: Boolean = true,
    pressedScale: Float = 0.968f,
    onClick: () -> Unit,
): Modifier = composed {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) pressedScale else 1f,
        animationSpec = tween(durationMillis = 420, easing = SilkEasing),
        label = "silk_press_scale",
    )
    this
        .scale(scale)
        .clickable(
            interactionSource = interactionSource,
            indication = null,
            enabled = enabled,
            onClick = onClick,
        )
}

/**
 * Staggered slow, buttery-smooth section entrance (fade + gentle upward glide).
 */
@Composable
fun SilkReveal(
    index: Int = 0,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        kotlinx.coroutines.delay((index * 135L).coerceAtMost(600L))
        shown = true
    }
    val alpha by animateFloatAsState(
        targetValue = if (shown) 1f else 0f,
        animationSpec = tween(durationMillis = 1050, easing = SilkEasing),
        label = "silk_reveal_alpha",
    )
    val offsetY by animateFloatAsState(
        targetValue = if (shown) 0f else 22f,
        animationSpec = tween(durationMillis = 1100, easing = SilkEasing),
        label = "silk_reveal_y",
    )
    Box(
        modifier = modifier
            .offset(y = offsetY.dp)
            .alpha(alpha),
    ) {
        content()
    }
}

private val NominoLightScheme = lightColorScheme(
    primary = NominoInk,
    onPrimary = Color.White,
    secondary = NominoBrand,
    onSecondary = Color.White,
    tertiary = NominoMint,
    background = NominoCanvas,
    onBackground = NominoInk,
    surface = NominoSurface,
    onSurface = NominoInk,
    surfaceVariant = NominoChip,
    onSurfaceVariant = NominoBody,
    outline = NominoBorder,
    error = NominoBad,
    onError = Color.White,
)

@Composable
fun NominoTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = NominoLightScheme,
        content = content,
    )
}

/**
 * Nomino's original 4-bar emerald acoustic waveform mark on anodized slate (#1D2330 + #3FD6A6).
 */
@Composable
fun NominoLogoMark(
    size: Dp = 44.dp,
    cornerRadius: Dp = 14.dp,
    animated: Boolean = true,
    tileColor: Color = NominoInk,
    modifier: Modifier = Modifier,
) {
    val transition = rememberInfiniteTransition(label = "nomino_logo_bars")
    val bar2Scale by transition.animateFloat(
        initialValue = 0.78f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(
            animation = tween(2200, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "bar2",
    )
    val bar3Scale by transition.animateFloat(
        initialValue = 1.04f,
        targetValue = 0.80f,
        animationSpec = infiniteRepeatable(
            animation = tween(2600, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "bar3",
    )
    val bar4Scale by transition.animateFloat(
        initialValue = 0.84f,
        targetValue = 1.12f,
        animationSpec = infiniteRepeatable(
            animation = tween(2000, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "bar4",
    )

    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val s = w / 36f
        val r = cornerRadius.toPx()

        drawRoundRect(
            color = tileColor,
            topLeft = Offset.Zero,
            size = Size(w, h),
            cornerRadius = CornerRadius(r, r),
        )

        val strokeW = 3.1f * s
        val cy = 18f * s

        // Bar 1: horizontal lead-in dash
        drawLine(
            color = NominoMint,
            start = Offset(8.5f * s, cy),
            end = Offset(11.8f * s, cy),
            strokeWidth = strokeW,
            cap = StrokeCap.Round,
        )

        fun drawVerticalBar(x: Float, halfHeight: Float, scale: Float) {
            val hh = halfHeight * (if (animated) scale else 1f) * s
            drawLine(
                color = NominoMint,
                start = Offset(x * s, cy - hh),
                end = Offset(x * s, cy + hh),
                strokeWidth = strokeW,
                cap = StrokeCap.Round,
            )
        }

        drawVerticalBar(15f, 6f, bar2Scale)
        drawVerticalBar(21f, 10f, bar3Scale)
        drawVerticalBar(27f, 4.2f, bar4Scale)
    }
}

private val AVATAR_BG_TONES = listOf(
    Color(0xFFEEF2F8),
    Color(0xFFEAF6F0),
    Color(0xFFF1EFF9),
    Color(0xFFF6F2E9),
    Color(0xFFF4EEF2),
)

private val AVATAR_FG_TONES = listOf(
    NominoInk,
    NominoGood,
    Color(0xFF334155),
    Color(0xFF475569),
    NominoInk,
)

/**
 * Displays a user's synced Supabase profile photo (base64 data-URL or HTTPS URL),
 * falling back cleanly to initials, with an optional real live online presence indicator.
 */
@Composable
fun PeerAvatar(
    name: String,
    avatarUrl: String?,
    size: Dp = 44.dp,
    online: Boolean? = null,
    ringColor: Color? = null,
    onlineBorderColor: Color = Color.White,
    modifier: Modifier = Modifier,
) {
    var bitmap by remember(avatarUrl) { mutableStateOf<ImageBitmap?>(null) }

    LaunchedEffect(avatarUrl) {
        if (avatarUrl.isNullOrBlank()) {
            bitmap = null
            return@LaunchedEffect
        }
        bitmap = withContext(Dispatchers.IO) {
            runCatching {
                val bytes = if (avatarUrl.startsWith("data:image/")) {
                    val commaIdx = avatarUrl.indexOf(',')
                    if (commaIdx <= 0) return@runCatching null
                    Base64.decode(avatarUrl.substring(commaIdx + 1), Base64.DEFAULT)
                } else if (avatarUrl.startsWith("https://")) {
                    URL(avatarUrl).openStream().use { it.readBytes() }
                } else {
                    return@runCatching null
                }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
            }.getOrNull()
        }
    }

    val hash = remember(name) { name.fold(0) { acc, c -> (acc * 31 + c.code) and 0x7fffffff } }
    val bg = AVATAR_BG_TONES[hash % AVATAR_BG_TONES.size]
    val fg = AVATAR_FG_TONES[hash % AVATAR_FG_TONES.size]

    Box(modifier = modifier.size(size)) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .then(
                    if (ringColor != null) Modifier.border(2.dp, ringColor, CircleShape) else Modifier,
                )
                .clip(CircleShape)
                .background(bg),
            contentAlignment = Alignment.Center,
        ) {
            val loaded = bitmap
            if (loaded != null) {
                Image(
                    bitmap = loaded,
                    contentDescription = name,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                Text(
                    text = initialsOf(name),
                    color = fg,
                    fontSize = (size.value * 0.32f).coerceIn(11f, 26f).sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }

        if (online != null) {
            val dotSize = (size.value * 0.27f).coerceIn(10f, 16f).dp
            Box(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .offset(x = 2.dp, y = 2.dp)
                    .size(dotSize + 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                if (online) {
                    val pulseTransition = rememberInfiniteTransition(label = "live_online_beacon")
                    val ringScale by pulseTransition.animateFloat(
                        initialValue = 0.85f,
                        targetValue = 1.95f,
                        animationSpec = infiniteRepeatable(
                            animation = tween(durationMillis = 2200, easing = SilkEasing),
                            repeatMode = RepeatMode.Restart,
                        ),
                        label = "online_ring_scale",
                    )
                    val ringAlpha by pulseTransition.animateFloat(
                        initialValue = 0.65f,
                        targetValue = 0f,
                        animationSpec = infiniteRepeatable(
                            animation = tween(durationMillis = 2200, easing = SilkEasing),
                            repeatMode = RepeatMode.Restart,
                        ),
                        label = "online_ring_alpha",
                    )
                    Box(
                        modifier = Modifier
                            .size(dotSize)
                            .scale(ringScale)
                            .alpha(ringAlpha)
                            .clip(CircleShape)
                            .background(NominoMint),
                    )
                }
                Box(
                    modifier = Modifier
                        .size(dotSize)
                        .clip(CircleShape)
                        .background(onlineBorderColor)
                        .padding(2.dp)
                        .clip(CircleShape)
                        .background(if (online) Color(0xFF10B981) else Color(0xFFCBD5E1)),
                )
            }
        }
    }
}

/**
 * Sculpted metallic cobalt Nomino Voice Pass — shared across Step 6 (Account Created) & Dashboard Home.
 */
@Composable
fun SculptedVoicePass(
    formattedId: String,
    handleLabel: String,
    rateLabel: String,
    copied: Boolean = false,
    onClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(196.dp)
            .clip(RoundedCornerShape(24.dp))
            .background(
                Brush.linearGradient(
                    colors = listOf(NominoCobaltLight, NominoBrand, NominoCobaltDeep),
                    start = Offset(0f, 0f),
                    end = Offset(900f, 600f),
                ),
            )
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
    ) {
        // Subtle architectural light arcs inside the card
        Canvas(modifier = Modifier.fillMaxSize()) {
            drawCircle(
                color = NominoMint.copy(alpha = 0.16f),
                radius = size.width * 0.42f,
                center = Offset(size.width * 0.94f, -size.height * 0.12f),
            )
            drawCircle(
                color = Color.White.copy(alpha = 0.09f),
                radius = size.width * 0.34f,
                center = Offset(size.width * 0.06f, size.height * 1.08f),
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(22.dp),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (copied) "NOMINO ID COPIED" else "NOMINO VOICE PASS",
                    color = Color.White.copy(alpha = 0.88f),
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 1.2.sp,
                )
                Icon(
                    imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.Wifi,
                    contentDescription = null,
                    tint = if (copied) NominoMint else Color.White.copy(alpha = 0.82f),
                    modifier = Modifier.size(18.dp),
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                // Metallic EMV chip
                Canvas(modifier = Modifier.size(width = 38.dp, height = 26.dp)) {
                    drawRoundRect(
                        color = Color(0xFFFDF0D5),
                        cornerRadius = CornerRadius(6.dp.toPx(), 6.dp.toPx()),
                    )
                    val lineColor = NominoInk.copy(alpha = 0.22f)
                    drawLine(lineColor, Offset(size.width * 0.34f, 0f), Offset(size.width * 0.34f, size.height), 1.5f)
                    drawLine(lineColor, Offset(size.width * 0.66f, 0f), Offset(size.width * 0.66f, size.height), 1.5f)
                    drawLine(lineColor, Offset(0f, size.height * 0.36f), Offset(size.width * 0.34f, size.height * 0.36f), 1.5f)
                    drawLine(lineColor, Offset(size.width * 0.66f, size.height * 0.36f), Offset(size.width, size.height * 0.36f), 1.5f)
                    drawLine(lineColor, Offset(0f, size.height * 0.66f), Offset(size.width * 0.34f, size.height * 0.66f), 1.5f)
                    drawLine(lineColor, Offset(size.width * 0.66f, size.height * 0.66f), Offset(size.width, size.height * 0.66f), 1.5f)
                }

                Text(
                    text = formattedId,
                    color = Color.White,
                    fontSize = 18.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 1.2.sp,
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom,
            ) {
                Column {
                    Text(
                        text = rateLabel,
                        color = Color.White.copy(alpha = 0.78f),
                        fontSize = 11.5.sp,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = handleLabel,
                        color = Color.White,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }

                // Dual overlapping emerald + frost circles
                Canvas(modifier = Modifier.size(width = 42.dp, height = 26.dp)) {
                    drawCircle(
                        color = NominoMint.copy(alpha = 0.94f),
                        radius = 11.dp.toPx(),
                        center = Offset(14.dp.toPx(), size.height / 2f),
                    )
                    drawCircle(
                        color = Color.White.copy(alpha = 0.72f),
                        radius = 11.dp.toPx(),
                        center = Offset(28.dp.toPx(), size.height / 2f),
                    )
                }
            }
        }
    }
}
