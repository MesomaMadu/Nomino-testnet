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
import androidx.compose.material.icons.rounded.ContentCopy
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

        if (online == true) {
            val dotSize = (size.value * 0.27f).coerceIn(10f, 15f).dp
            Box(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .size(dotSize)
                    .clip(CircleShape)
                    .background(onlineBorderColor)
                    .padding(2.dp)
                    .clip(CircleShape)
                    .background(Color(0xFF10B981)),
            )
        }
    }
}

/**
 * Unslopped Nomino Voice Pass — architectural anodized-obsidian acoustic instrument card.
 * Shared across Step 6 (Account Created) & Cards/Wallet tab, matching Web & Landing pixel-for-pixel.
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
    val cleanDigits = formattedId.filter { it.isDigit() }
    val displayId = if (cleanDigits.length == 12) {
        "${cleanDigits.substring(0, 4)}  ${cleanDigits.substring(4, 8)}  ${cleanDigits.substring(8, 12)}"
    } else {
        formattedId.replace("-", "  ").replace("·", "  ")
    }
    val compactRate = Regex("\\$[0-9.,]+/min").find(rateLabel)?.value ?: rateLabel

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(206.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(
                Brush.linearGradient(
                    colors = listOf(Color(0xFF11151E), Color(0xFF171D2A)),
                    start = Offset(0f, 0f),
                    end = Offset(720f, 520f),
                ),
            )
            .border(
                width = 1.dp,
                color = Color.White.copy(alpha = 0.09f),
                shape = RoundedCornerShape(20.dp),
            )
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 22.dp, vertical = 20.dp),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            // Top Row: Original 5-bar acoustic mark + sentence-case "Voice pass" | Status pill
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Canvas(modifier = Modifier.size(20.dp)) {
                        val barW = 2.dp.toPx()
                        val r = CornerRadius(1.dp.toPx(), 1.dp.toPx())
                        val heights = listOf(0.24f, 0.54f, 0.80f, 0.54f, 0.24f)
                        val xs = listOf(2f, 5.5f, 9f, 12.5f, 16f)
                        heights.forEachIndexed { idx, h ->
                            val bh = size.height * h
                            val top = (size.height - bh) / 2f
                            val tint = when (idx) {
                                2 -> NominoMint
                                1, 3 -> Color.White.copy(alpha = 0.88f)
                                else -> Color.White.copy(alpha = 0.62f)
                            }
                            drawRoundRect(
                                color = tint,
                                topLeft = Offset(xs[idx].dp.toPx(), top),
                                size = Size(barW, bh),
                                cornerRadius = r,
                            )
                        }
                    }
                    Text(
                        text = "Voice pass",
                        color = Color.White.copy(alpha = 0.72f),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }

                Row(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(if (copied) NominoMint.copy(alpha = 0.16f) else Color.White.copy(alpha = 0.05f))
                        .border(
                            width = 1.dp,
                            color = if (copied) NominoMint.copy(alpha = 0.36f) else Color.White.copy(alpha = 0.09f),
                            shape = CircleShape,
                        )
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (copied) {
                        Icon(
                            imageVector = Icons.Rounded.Check,
                            contentDescription = null,
                            tint = NominoMint,
                            modifier = Modifier.size(13.dp),
                        )
                        Text(
                            text = "ID copied",
                            color = NominoMint,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    } else {
                        Box(
                            modifier = Modifier
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(NominoMint),
                        )
                        Text(
                            text = "Copy ID",
                            color = Color.White.copy(alpha = 0.72f),
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Icon(
                            imageVector = Icons.Rounded.ContentCopy,
                            contentDescription = null,
                            tint = Color.White.copy(alpha = 0.65f),
                            modifier = Modifier.size(12.dp),
                        )
                    }
                }
            }

            // Middle Focal Band: Crisp 12-digit monospace Nomino ID + etched 7-bar acoustic scale
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(
                        text = "Nomino ID",
                        color = Color.White.copy(alpha = 0.46f),
                        fontSize = 11.5.sp,
                    )
                    Text(
                        text = displayId,
                        color = Color.White,
                        fontSize = 20.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Medium,
                        letterSpacing = 0.8.sp,
                    )
                }

                Canvas(modifier = Modifier.size(width = 38.dp, height = 28.dp)) {
                    val bars = listOf(0.28f, 0.56f, 0.36f, 0.86f, 0.50f, 0.22f, 0.36f)
                    val barW = 1.5.dp.toPx()
                    val step = size.width / (bars.size - 1)
                    bars.forEachIndexed { idx, frac ->
                        val bh = size.height * frac
                        val top = (size.height - bh) / 2f
                        drawRoundRect(
                            color = if (idx == 3) NominoMint.copy(alpha = 0.88f) else Color.White.copy(alpha = 0.20f),
                            topLeft = Offset((idx * step - barW / 2f).coerceIn(0f, size.width - barW), top),
                            size = Size(barW, bh),
                            cornerRadius = CornerRadius(barW / 2f, barW / 2f),
                        )
                    }
                }
            }

            // Bottom Telemetry Row separated by 1dp hairline
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(1.dp)
                        .background(Color.White.copy(alpha = 0.09f)),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Bottom,
                ) {
                    Column {
                        Text(
                            text = handleLabel,
                            color = Color.White,
                            fontSize = 14.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = "Arc Testnet · Free for contacts",
                            color = Color.White.copy(alpha = 0.46f),
                            fontSize = 11.sp,
                        )
                    }

                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = compactRate,
                            color = Color.White,
                            fontSize = 13.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Medium,
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = "Per-second rate",
                            color = Color.White.copy(alpha = 0.46f),
                            fontSize = 11.sp,
                        )
                    }
                }
            }
        }
    }
}
