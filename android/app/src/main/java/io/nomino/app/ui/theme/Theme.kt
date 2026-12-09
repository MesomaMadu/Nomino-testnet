package io.nomino.app.ui.theme

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

val NominoInk = Color(0xFF1D2330)
val NominoInkDeep = Color(0xFF141923)
val NominoInkHover = Color(0xFF2B3446)
val NominoWhite = Color(0xFFFFFFFF)
val NominoCanvas = Color(0xFFF5F6F9)
val NominoChip = Color(0xFFECEEF3)
val NominoHair = Color(0xFFE4E7EE)
val NominoLine = Color(0xFFD5D8E0)
val NominoBody = Color(0xFF4B5563)
val NominoMute = Color(0xFF5F6672)
val NominoBrand = Color(0xFF2563EB)
val NominoBrandSoft = Color(0xFFEAF1FF)
val NominoMint = Color(0xFF3FD6A6)
val NominoGood = Color(0xFF0F7A4D)
val NominoGoodSoft = Color(0xFFE3F9EE)
val NominoBad = Color(0xFFB42318)
val NominoBadSoft = Color(0xFFFDEAEA)
val NominoGold = Color(0xFFE6C873)
val NominoCream = Color(0xFFFDF0D5)

private val NominoColorScheme = lightColorScheme(
    primary = NominoInk,
    onPrimary = NominoWhite,
    secondary = NominoBrand,
    onSecondary = NominoWhite,
    tertiary = NominoMint,
    onTertiary = NominoInkDeep,
    background = NominoCanvas,
    onBackground = NominoInk,
    surface = NominoWhite,
    onSurface = NominoInk,
    surfaceVariant = NominoChip,
    onSurfaceVariant = NominoBody,
    outline = NominoLine,
    outlineVariant = NominoHair,
    error = NominoBad,
    onError = NominoWhite,
)

@Composable
fun NominoTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = NominoColorScheme,
        content = content,
    )
}

@Composable
fun NominoLogoMark(
    size: Dp = 44.dp,
    cornerRadius: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(cornerRadius))
            .background(NominoInk),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.size(size)) {
            val w = this.size.width
            val h = this.size.height
            val stroke = w * 0.082f
            drawLine(
                color = NominoMint,
                start = Offset(w * (9f / 36f), h * (18f / 36f)),
                end = Offset(w * (12f / 36f), h * (18f / 36f)),
                strokeWidth = stroke,
                cap = StrokeCap.Round,
            )
            drawLine(
                color = NominoMint,
                start = Offset(w * (15f / 36f), h * (12f / 36f)),
                end = Offset(w * (15f / 36f), h * (24f / 36f)),
                strokeWidth = stroke,
                cap = StrokeCap.Round,
            )
            drawLine(
                color = NominoMint,
                start = Offset(w * (21f / 36f), h * (8f / 36f)),
                end = Offset(w * (21f / 36f), h * (28f / 36f)),
                strokeWidth = stroke,
                cap = StrokeCap.Round,
            )
            drawLine(
                color = NominoMint,
                start = Offset(w * (27f / 36f), h * (14f / 36f)),
                end = Offset(w * (27f / 36f), h * (22f / 36f)),
                strokeWidth = stroke,
                cap = StrokeCap.Round,
            )
        }
    }
}
