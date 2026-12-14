package io.nomino.app.ui.screens

import android.graphics.Bitmap
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.nomino.app.data.ActiveCallState
import io.nomino.app.ui.theme.PeerAvatar
import kotlinx.coroutines.delay
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

private val CallerEase = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

private data class CapsulePreset(
    val wFrac: Double,
    val hFrac: Double,
    val xFrac: Double,
    val yFrac: Double,
    val rDeg: Double,
    val vxFrac: Double,
    val vyFrac: Double,
    val vr: Double,
    val gradStart: Color,
    val gradEnd: Color,
    val opacity: Float,
    val insetHighlightAlpha: Float,
)

private class CapsuleBody(
    val preset: CapsulePreset,
    var w: Double,
    var h: Double,
    var radius: Double,
    var halfLen: Double,
    var mass: Double,
    var invM: Double,
    var inertia: Double,
    var invI: Double,
    var x: Double,
    var y: Double,
    var angle: Double,
    var vx: Double,
    var vy: Double,
    var vr: Double,
    var fx: Double = 0.0,
    var fy: Double = 0.0,
    var tau: Double = 0.0,
    var inContact: Boolean = false,
)

private data class CapsuleEndpoints(
    val ax: Double,
    val ay: Double,
    val bx: Double,
    val by: Double,
)

private data class CapsuleContact(
    val overlap: Double,
    val nx: Double,
    val ny: Double,
    val cpx: Double,
    val cpy: Double,
)

// Exact order from HTML DOM: c2, c3, c1, c4
private val CAPSULE_PRESETS = listOf(
    CapsulePreset(
        wFrac = 0.42, hFrac = 0.70, xFrac = 0.22, yFrac = 0.34, rDeg = -20.0,
        vxFrac = 0.028, vyFrac = 0.024, vr = 0.026,
        gradStart = Color(0xFF2F55E0), gradEnd = Color(0xFF2338B8),
        opacity = 1f, insetHighlightAlpha = 0.14f,
    ),
    CapsulePreset(
        wFrac = 0.24, hFrac = 0.46, xFrac = 0.92, yFrac = 0.12, rDeg = 28.0,
        vxFrac = -0.034, vyFrac = 0.026, vr = -0.032,
        gradStart = Color(0xFF8FBCFF), gradEnd = Color(0xFF5F93F7),
        opacity = 0.85f, insetHighlightAlpha = 0.30f,
    ),
    CapsulePreset(
        wFrac = 0.50, hFrac = 0.86, xFrac = 0.18, yFrac = 0.84, rDeg = 16.0,
        vxFrac = 0.026, vyFrac = -0.026, vr = -0.018,
        gradStart = Color(0xFF7A3CF5), gradEnd = Color(0xFF4A1FD2),
        opacity = 1f, insetHighlightAlpha = 0.18f,
    ),
    CapsulePreset(
        wFrac = 0.20, hFrac = 0.36, xFrac = 0.86, yFrac = 0.78, rDeg = -35.0,
        vxFrac = -0.032, vyFrac = -0.028, vr = 0.036,
        gradStart = Color(0xFF6F4CF0), gradEnd = Color(0xFF4A38D6),
        opacity = 0.90f, insetHighlightAlpha = 0.0f,
    ),
)

private class CapsulePhysicsWorld {
    var bodies: List<CapsuleBody>? = null
    var lastW: Double = 0.0
    var lastH: Double = 0.0

    fun syncDimensions(W: Double, H: Double) {
        if (W <= 0.0 || H <= 0.0) return
        val current = bodies
        if (current == null) {
            bodies = CAPSULE_PRESETS.map { p ->
                val w = p.wFrac * W
                val h = p.hFrac * W
                val radius = w / 2.0
                val halfLen = (h - w) / 2.0
                val area = PI * radius * radius + w * 2.0 * halfLen
                val mass = area.pow(0.65)
                val inertia = mass * (w * w + h * h) / 10.0
                CapsuleBody(
                    preset = p,
                    w = w, h = h, radius = radius, halfLen = halfLen,
                    mass = mass, invM = 1.0 / mass, inertia = inertia, invI = 1.0 / inertia,
                    x = p.xFrac * W, y = p.yFrac * H, angle = p.rDeg * PI / 180.0,
                    vx = p.vxFrac * W, vy = p.vyFrac * W, vr = p.vr,
                )
            }
        } else if (lastW > 0.0 && lastH > 0.0) {
            val sx = W / lastW
            val sy = H / lastH
            for (c in current) {
                val p = c.preset
                val w = p.wFrac * W
                val h = p.hFrac * W
                val radius = w / 2.0
                val halfLen = (h - w) / 2.0
                val area = PI * radius * radius + w * 2.0 * halfLen
                val mass = area.pow(0.65)
                val inertia = mass * (w * w + h * h) / 10.0
                c.w = w; c.h = h; c.radius = radius; c.halfLen = halfLen
                c.mass = mass; c.invM = 1.0 / mass; c.inertia = inertia; c.invI = 1.0 / inertia
                c.x *= sx; c.y *= sy; c.vx *= sx; c.vy *= sy
            }
        }
        lastW = W
        lastH = H
        computeForces(W, H)
    }

    fun step(W: Double, H: Double, dt: Double) {
        val list = bodies ?: return
        if (dt <= 0.0) return
        val steps = max(4, ceil(dt / 0.004).toInt())
        val h = dt / steps
        for (s in 0 until steps) {
            for (c in list) {
                c.vx += 0.5 * c.fx * c.invM * h
                c.vy += 0.5 * c.fy * c.invM * h
                c.vr += 0.5 * c.tau * c.invI * h
                c.x += c.vx * h
                c.y += c.vy * h
                c.angle += c.vr * h
            }
            computeForces(W, H)
            for (c in list) {
                c.vx += 0.5 * c.fx * c.invM * h
                c.vy += 0.5 * c.fy * c.invM * h
                c.vr += 0.5 * c.tau * c.invI * h
            }
        }
        val vMin = 0.028 * W
        val vMax = 0.045 * W
        val maxVr = 0.085
        val ease = 1.0 - exp(-dt / 0.8)
        for (c in list) {
            val sp = hypot(c.vx, c.vy)
            if (!c.inContact && sp > 1e-4) {
                val target = when {
                    sp < vMin -> vMin
                    sp > vMax -> vMax
                    else -> sp
                }
                if (target != sp) {
                    val next = sp + (target - sp) * ease
                    val sc = next / sp
                    c.vx *= sc
                    c.vy *= sc
                }
            }
            if (abs(c.vr) > maxVr) {
                val lim = if (c.vr < 0) -maxVr else maxVr
                c.vr += (lim - c.vr) * ease
            }
        }
    }

    private fun endpoints(c: CapsuleBody): CapsuleEndpoints {
        val ux = -sin(c.angle)
        val uy = cos(c.angle)
        return CapsuleEndpoints(
            ax = c.x - ux * c.halfLen,
            ay = c.y - uy * c.halfLen,
            bx = c.x + ux * c.halfLen,
            by = c.y + uy * c.halfLen,
        )
    }

    private fun projPtSeg(px: Double, py: Double, ax: Double, ay: Double, bx: Double, by: Double): Pair<Double, Double> {
        val dx = bx - ax
        val dy = by - ay
        val len2 = dx * dx + dy * dy
        val t = if (len2 > 1e-8) (((px - ax) * dx + (py - ay) * dy) / len2).coerceIn(0.0, 1.0) else 0.0
        return Pair(ax + t * dx, ay + t * dy)
    }

    private fun capsuleContact(ci: CapsuleBody, ei: CapsuleEndpoints, cj: CapsuleBody, ej: CapsuleEndpoints): CapsuleContact? {
        val Ri = ci.radius
        val Rj = cj.radius
        val sumR = Ri + Rj
        val p1 = projPtSeg(ei.ax, ei.ay, ej.ax, ej.ay, ej.bx, ej.by)
        val p2 = projPtSeg(ei.bx, ei.by, ej.ax, ej.ay, ej.bx, ej.by)
        val p3 = projPtSeg(ej.ax, ej.ay, ei.ax, ei.ay, ei.bx, ei.by)
        val p4 = projPtSeg(ej.bx, ej.by, ei.ax, ei.ay, ei.bx, ei.by)
        val cands = arrayOf(
            doubleArrayOf(ei.ax, ei.ay, p1.first, p1.second),
            doubleArrayOf(ei.bx, ei.by, p2.first, p2.second),
            doubleArrayOf(p3.first, p3.second, ej.ax, ej.ay),
            doubleArrayOf(p4.first, p4.second, ej.bx, ej.by),
        )
        var maxOv = 0.0
        var wSum = 0.0
        var nxSum = 0.0
        var nySum = 0.0
        var cpxSum = 0.0
        var cpySum = 0.0
        for (cand in cands) {
            val c1x = cand[0]; val c1y = cand[1]; val c2x = cand[2]; val c2y = cand[3]
            val dx = c2x - c1x
            val dy = c2y - c1y
            val dist = hypot(dx, dy)
            val ov = sumR - dist
            if (ov > 0.0) {
                if (ov > maxOv) maxOv = ov
                val w = ov * ov
                var nx = 0.0
                var ny = 0.0
                if (dist > 1e-6) {
                    nx = dx / dist
                    ny = dy / dist
                }
                val cpx = 0.5 * (c1x + c2x) + 0.5 * (Ri - Rj) * nx
                val cpy = 0.5 * (c1y + c2y) + 0.5 * (Ri - Rj) * ny
                wSum += w
                nxSum += w * nx
                nySum += w * ny
                cpxSum += w * cpx
                cpySum += w * cpy
            }
        }
        if (maxOv <= 0.0) return null
        val nLen = hypot(nxSum, nySum)
        val nx: Double
        val ny: Double
        if (nLen > 1e-6) {
            nx = nxSum / nLen
            ny = nySum / nLen
        } else {
            val cdx = cj.x - ci.x
            val cdy = cj.y - ci.y
            val cd = hypot(cdx, cdy)
            nx = if (cd > 1e-6) cdx / cd else 1.0
            ny = if (cd > 1e-6) cdy / cd else 0.0
        }
        return CapsuleContact(
            overlap = maxOv,
            nx = nx,
            ny = ny,
            cpx = cpxSum / wSum,
            cpy = cpySum / wSum,
        )
    }

    private fun computeForces(W: Double, H: Double) {
        val list = bodies ?: return
        val eps = list.map { endpoints(it) }
        val omegaCenter = 0.13
        val omegaCap = 5.2
        val dSoft = 0.005 * W
        val omegaWall = 1.35
        val deadR = 0.25 * min(W, H)

        for (ci in list) {
            val dxC = W * 0.5 - ci.x
            val dyC = H * 0.5 - ci.y
            val distC = hypot(dxC, dyC)
            if (distC > deadR) {
                val excess = distC - deadR
                val scaleC = excess / hypot(excess, W * 0.40)
                val fC = ci.mass * omegaCenter * omegaCenter * W * 0.40 * scaleC
                ci.fx = fC * dxC / distC
                ci.fy = fC * dyC / distC
            } else {
                ci.fx = 0.0
                ci.fy = 0.0
            }
            ci.tau = 0.0
            ci.inContact = false
        }

        for (i in list.indices) {
            for (j in i + 1 until list.size) {
                val ci = list[i]
                val cj = list[j]
                val hit = capsuleContact(ci, eps[i], cj, eps[j])
                if (hit != null) {
                    ci.inContact = true
                    cj.inContact = true
                    val mEff = 1.0 / (ci.invM + cj.invM)
                    val fMag = mEff * omegaCap * omegaCap * hit.overlap * (1.0 + hit.overlap / dSoft)
                    val fx = fMag * hit.nx
                    val fy = fMag * hit.ny
                    ci.fx -= fx; ci.fy -= fy
                    cj.fx += fx; cj.fy += fy
                    ci.tau += 0.14 * ((hit.cpx - ci.x) * (-fy) - (hit.cpy - ci.y) * (-fx))
                    cj.tau += 0.14 * ((hit.cpx - cj.x) * fy - (hit.cpy - cj.y) * fx)
                }
            }
        }

        for (i in list.indices) {
            val ci = list[i]
            val e = eps[i]
            val kWall = ci.mass * omegaWall * omegaWall * 0.5
            val m = 0.35 * ci.radius
            val pts = arrayOf(doubleArrayOf(e.ax, e.ay), doubleArrayOf(e.bx, e.by))
            for (pt in pts) {
                val px = pt[0]
                val py = pt[1]
                var wfx = 0.0
                var wfy = 0.0
                if (px < m) wfx = kWall * (m - px) else if (px > W - m) wfx = -kWall * (px - (W - m))
                if (py < m) wfy = kWall * (m - py) else if (py > H - m) wfy = -kWall * (py - (H - m))
                if (wfx != 0.0 || wfy != 0.0) {
                    ci.fx += wfx
                    ci.fy += wfy
                    ci.tau += 0.12 * ((px - ci.x) * wfy - (py - ci.y) * wfx)
                }
            }
        }
    }
}

private data class CurtainStop(val pos: Float, val r: Int, val g: Int, val b: Int, val a: Float)

private data class AuroraCurtain(
    val tex: ImageBitmap,
    val yBase: Double,
    val tilt: Double,
    val height: Double,
    val amp1: Double,
    val amp2: Double,
    val amp3: Double,
    val f1: Double,
    val f2: Double,
    val f3: Double,
    val s1: Double,
    val s2: Double,
    val s3: Double,
    val p1: Double,
    val p2: Double,
    val p3: Double,
    val alpha: Double,
    val rayFreq: Double,
    val raySpeed: Double,
)

private data class StarSpec(
    val x: Double,
    val y: Double,
    val r: Float,
    val a: Double,
    val amp: Double,
    val sp: Double,
    val ph: Double,
)

private fun buildCurtainSprite(stops: List<CurtainStop>): ImageBitmap {
    val sw = 16
    val sh = 256
    val bmp = Bitmap.createBitmap(sw, sh, Bitmap.Config.ARGB_8888)
    val bell = DoubleArray(sw) { x -> sin(PI * (x + 0.5) / sw).pow(1.6) }
    val pixels = IntArray(sw * sh)

    for (y in 0 until sh) {
        val t = y.toFloat() / (sh - 1).toFloat()
        var s0 = stops.first()
        var s1 = stops.last()
        for (i in 0 until stops.size - 1) {
            if (t >= stops[i].pos && t <= stops[i + 1].pos) {
                s0 = stops[i]
                s1 = stops[i + 1]
                break
            }
        }
        val span = (s1.pos - s0.pos).coerceAtLeast(1e-5f)
        val frac = ((t - s0.pos) / span).coerceIn(0f, 1f)
        val r = (s0.r + (s1.r - s0.r) * frac).roundToInt().coerceIn(0, 255)
        val g = (s0.g + (s1.g - s0.g) * frac).roundToInt().coerceIn(0, 255)
        val b = (s0.b + (s1.b - s0.b) * frac).roundToInt().coerceIn(0, 255)
        val baseA = (s0.a + (s1.a - s0.a) * frac).coerceIn(0f, 1f)

        val row = y * sw
        for (x in 0 until sw) {
            val a = (baseA * bell[x] * 255.0).roundToInt().coerceIn(0, 255)
            pixels[row + x] = (a shl 24) or (r shl 16) or (g shl 8) or b
        }
    }
    bmp.setPixels(pixels, 0, sw, 0, 0, sw, sh)
    return bmp.asImageBitmap()
}

private fun buildAuroraCurtains(): List<AuroraCurtain> = listOf(
    AuroraCurtain(
        tex = buildCurtainSprite(
            listOf(
                CurtainStop(0f, 148, 66, 255, 0f),
                CurtainStop(0.24f, 156, 74, 255, 0.20f),
                CurtainStop(0.56f, 68, 128, 255, 0.42f),
                CurtainStop(0.82f, 28, 224, 214, 0.72f),
                CurtainStop(0.90f, 54, 248, 184, 0.52f),
                CurtainStop(1f, 54, 248, 184, 0f),
            ),
        ),
        yBase = 0.43, tilt = -0.08, height = 0.36,
        amp1 = 0.042, amp2 = 0.022, amp3 = 0.011,
        f1 = 3.1, f2 = 5.7, f3 = 9.4,
        s1 = 0.24, s2 = -0.34, s3 = 0.48,
        p1 = 0.4, p2 = 1.7, p3 = 2.9,
        alpha = 0.21, rayFreq = 14.0, raySpeed = 0.42,
    ),
    AuroraCurtain(
        tex = buildCurtainSprite(
            listOf(
                CurtainStop(0f, 176, 72, 245, 0f),
                CurtainStop(0.22f, 176, 72, 245, 0.16f),
                CurtainStop(0.46f, 54, 152, 255, 0.34f),
                CurtainStop(0.72f, 26, 232, 198, 0.72f),
                CurtainStop(0.87f, 48, 255, 162, 1.0f),
                CurtainStop(0.94f, 92, 255, 188, 0.55f),
                CurtainStop(1f, 48, 255, 162, 0f),
            ),
        ),
        yBase = 0.59, tilt = -0.13, height = 0.42,
        amp1 = 0.052, amp2 = 0.026, amp3 = 0.012,
        f1 = 2.6, f2 = 4.9, f3 = 8.3,
        s1 = -0.29, s2 = 0.22, s3 = -0.44,
        p1 = 2.1, p2 = 0.6, p3 = 4.2,
        alpha = 0.29, rayFreq = 18.0, raySpeed = -0.52,
    ),
    AuroraCurtain(
        tex = buildCurtainSprite(
            listOf(
                CurtainStop(0f, 90, 96, 255, 0f),
                CurtainStop(0.30f, 44, 168, 255, 0.22f),
                CurtainStop(0.68f, 28, 228, 212, 0.60f),
                CurtainStop(0.86f, 52, 250, 174, 0.88f),
                CurtainStop(1f, 52, 250, 174, 0f),
            ),
        ),
        yBase = 0.74, tilt = 0.09, height = 0.32,
        amp1 = 0.038, amp2 = 0.019, amp3 = 0.010,
        f1 = 3.5, f2 = 6.3, f3 = 10.1,
        s1 = 0.21, s2 = -0.28, s3 = 0.37,
        p1 = 4.0, p2 = 2.5, p3 = 1.1,
        alpha = 0.19, rayFreq = 15.0, raySpeed = 0.36,
    ),
)

private fun buildAuroraStars(): List<StarSpec> {
    var seed = 133742L
    fun rnd(): Double {
        seed = (seed * 1664525L + 1013904223L) and 0xFFFFFFFFL
        return seed.toDouble() / 4294967296.0
    }
    return List(28) {
        StarSpec(
            x = 0.04 + 0.92 * rnd(),
            y = 0.03 + 0.45 * rnd(),
            r = (0.6 + 0.65 * rnd()).toFloat(),
            a = 0.14 + 0.13 * rnd(),
            amp = 0.04 + 0.05 * rnd(),
            sp = 0.45 + 0.75 * rnd(),
            ph = 6.283 * rnd(),
        )
    }
}

private fun formatZeroPaddedDur(seconds: Int): String {
    val safe = seconds.coerceAtLeast(0)
    val m = safe / 60
    val s = safe % 60
    return String.format(Locale.US, "%02d:%02d", m, s)
}

private fun formatNowTime(): String = runCatching {
    LocalTime.now().format(DateTimeFormatter.ofPattern("h:mm a", Locale.getDefault()))
}.getOrDefault("Just now")

/**
 * Exact native Android implementation of the Nomino Caller UI:
 * - Slide 1 (Incoming / Calling / Ringing): Blue-to-violet gradient (#3f86f5 -> #3569ee -> #3a3bd6)
 *   with 4 Velocity-Verlet physics colliding capsules (c2, c3, c1, c4), top 11% caller name/ID/avatar,
 *   and swipe-up Accept (#22b455) / tap-or-swipe-up Decline (#ef3b3b) white 64dp buttons.
 * - Slide 2 (In-Call / Picked): 950ms crossfade to the 3-curtain twinkling-star Northern Lights aurora
 *   canvas, Connected -> 00:00 timer crossfade after 1100ms, and solo centered End Call button.
 * - Slide 3 (Call Summary): 650ms fade to obsidian (#0c0e14 -> #07080d) summary with duration,
 *   number, timestamp, green Call again button, and Done button.
 */
@Composable
fun NativeCallerScreen(
    call: ActiveCallState,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
    onEnd: () -> Unit,
    onCallAgain: () -> Unit,
    onDismissEnded: () -> Unit,
) {
    val inCall = call.phase == "active"
    val ended = call.phase == "ended"
    val isIncoming = call.isIncomingRinging

    val physics = remember { CapsulePhysicsWorld() }
    val curtains = remember { buildAuroraCurtains() }
    val stars = remember { buildAuroraStars() }

    var frameTick by remember { mutableLongStateOf(0L) }
    var auroraT by remember { mutableStateOf(0.0) }
    var capsFadeUntilMs by remember { mutableLongStateOf(0L) }
    var auroraFadeUntilMs by remember { mutableLongStateOf(0L) }
    var prevInCall by remember { mutableStateOf(inCall) }

    // Connected -> 00:00 timer crossfade exactly 1100ms after call is picked
    var showTimer by remember(call.callId) { mutableStateOf(false) }
    var summaryTimeLabel by remember(call.callId) { mutableStateOf(formatNowTime()) }

    LaunchedEffect(inCall, ended, call.callId) {
        val nowMs = System.nanoTime() / 1_000_000L
        if (inCall && !prevInCall) {
            capsFadeUntilMs = nowMs + 1100L
            showTimer = false
            delay(1100L)
            showTimer = true
        } else if (!inCall && prevInCall) {
            auroraFadeUntilMs = nowMs + 750L
            showTimer = false
        }
        if (ended) {
            summaryTimeLabel = formatNowTime()
        }
        prevInCall = inCall
    }

    val auroraAlpha by animateFloatAsState(
        targetValue = if (inCall) 1f else 0f,
        animationSpec = tween(durationMillis = 950, easing = CallerEase),
        label = "aurora_opacity",
    )

    val summaryAlpha by animateFloatAsState(
        targetValue = if (ended) 1f else 0f,
        animationSpec = tween(durationMillis = 650, easing = CallerEase),
        label = "summary_opacity",
    )
    val summaryShiftY by animateDpAsState(
        targetValue = if (ended) 0.dp else 14.dp,
        animationSpec = tween(durationMillis = 650, easing = CallerEase),
        label = "summary_shift",
    )

    val numAlpha by animateFloatAsState(
        targetValue = if (inCall && showTimer) 0f else 0.85f,
        animationSpec = tween(durationMillis = 450, easing = CallerEase),
        label = "num_alpha",
    )
    val numOffsetY by animateDpAsState(
        targetValue = if (inCall && showTimer) (-5).dp else 0.dp,
        animationSpec = tween(durationMillis = 450, easing = CallerEase),
        label = "num_offset",
    )
    val timerAlpha by animateFloatAsState(
        targetValue = if (inCall && showTimer) 0.85f else 0f,
        animationSpec = tween(durationMillis = 450, easing = CallerEase),
        label = "timer_alpha",
    )
    val timerOffsetY by animateDpAsState(
        targetValue = if (inCall && showTimer) 0.dp else 5.dp,
        animationSpec = tween(durationMillis = 450, easing = CallerEase),
        label = "timer_offset",
    )

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF3569EE)),
    ) {
        val density = LocalDensity.current
        val widthPx = with(density) { maxWidth.toPx().toDouble() }
        val heightPx = with(density) { maxHeight.toPx().toDouble() }

        // Synchronize physics + aurora animation on every display VSYNC frame
        LaunchedEffect(widthPx, heightPx, inCall, ended) {
            if (widthPx > 0.0 && heightPx > 0.0 && (physics.bodies == null || physics.lastW != widthPx || physics.lastH != heightPx)) {
                physics.syncDimensions(widthPx, heightPx)
            }
            var lastNs = 0L
            while (true) {
                withFrameNanos { nowNs ->
                    val dt = if (lastNs == 0L) 0.0 else ((nowNs - lastNs) / 1_000_000_000.0).coerceIn(0.0, 0.05)
                    lastNs = nowNs
                    val nowMs = nowNs / 1_000_000L
                    val runCaps = (!inCall && !ended) || nowMs < capsFadeUntilMs
                    val runAurora = inCall || nowMs < auroraFadeUntilMs
                    if (dt > 0.0 && runCaps) {
                        physics.step(widthPx, heightPx, dt)
                    }
                    if (runAurora) {
                        auroraT += dt
                    }
                    if (runCaps || runAurora || frameTick == 0L) {
                        frameTick = nowNs
                    }
                }
            }
        }

        // Layer 0 (z-index: 0): Slide 1 165deg Background Gradient + Floating Velocity-Verlet Physics Capsules (c2, c3, c1, c4)
        Canvas(modifier = Modifier.fillMaxSize()) {
            @Suppress("UNUSED_VARIABLE")
            val tick = frameTick
            // Exact CSS linear-gradient(165deg, #3f86f5 0%, #3569ee 45%, #3a3bd6 100%)
            val rad165 = Math.toRadians(165.0)
            val vx = sin(rad165).toFloat()
            val vy = -cos(rad165).toFloat()
            val halfDiag = hypot(size.width.toDouble(), size.height.toDouble()).toFloat() * 0.5f
            val cx = size.width * 0.5f
            val cy = size.height * 0.5f
            drawRect(
                brush = Brush.linearGradient(
                    colorStops = arrayOf(
                        0.0f to Color(0xFF3F86F5),
                        0.45f to Color(0xFF3569EE),
                        1.0f to Color(0xFF3A3BD6),
                    ),
                    start = Offset(cx - vx * halfDiag, cy - vy * halfDiag),
                    end = Offset(cx + vx * halfDiag, cy + vy * halfDiag),
                ),
            )

            val bodies = physics.bodies ?: return@Canvas
            for (body in bodies) {
                val cw = body.w.toFloat()
                val ch = body.h.toFloat()
                val radius = cw * 0.5f
                val angleDeg = Math.toDegrees(body.angle).toFloat()
                val p = body.preset
                withTransform({
                    translate(left = body.x.toFloat(), top = body.y.toFloat())
                    rotate(degrees = angleDeg, pivot = Offset.Zero)
                }) {
                    val topLeft = Offset(-cw * 0.5f, -ch * 0.5f)
                    val sz = Size(cw, ch)
                    val cr = CornerRadius(radius, radius)
                    // 160deg linear gradient across the capsule
                    drawRoundRect(
                        brush = Brush.linearGradient(
                            colors = listOf(p.gradStart, p.gradEnd),
                            start = Offset(-cw * 0.34f, -ch * 0.47f),
                            end = Offset(cw * 0.34f, ch * 0.47f),
                        ),
                        topLeft = topLeft,
                        size = sz,
                        cornerRadius = cr,
                        alpha = p.opacity,
                    )
                    // Soft inset top-left white highlight replicating CSS inset box-shadow
                    if (p.insetHighlightAlpha > 0f) {
                        drawRoundRect(
                            brush = Brush.linearGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = p.insetHighlightAlpha),
                                    Color.White.copy(alpha = p.insetHighlightAlpha * 0.25f),
                                    Color.Transparent,
                                ),
                                start = Offset(-cw * 0.45f, -ch * 0.45f),
                                end = Offset(cw * 0.35f, ch * 0.25f),
                            ),
                            topLeft = Offset(topLeft.x + 2.dp.toPx(), topLeft.y + 2.dp.toPx()),
                            size = Size((cw - 4.dp.toPx()).coerceAtLeast(1f), (ch - 4.dp.toPx()).coerceAtLeast(1f)),
                            cornerRadius = CornerRadius((radius - 2.dp.toPx()).coerceAtLeast(1f)),
                            style = Stroke(width = 4.dp.toPx()),
                            alpha = p.opacity,
                        )
                    }
                }
            }
        }

        // Layer 1 (z-index: 1): Slide 2 Northern Lights Aurora Canvas (fades in smoothly when call is picked)
        if (auroraAlpha > 0.002f) {
            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer(
                        alpha = auroraAlpha,
                        compositingStrategy = CompositingStrategy.Offscreen,
                    ),
            ) {
                @Suppress("UNUSED_VARIABLE")
                val tick = frameTick
                val W = size.width
                val H = size.height
                val t = auroraT

                // Night sky vertical gradient (#030816 -> #061529 -> #081e36 -> #0b1c38)
                drawRect(
                    brush = Brush.verticalGradient(
                        colorStops = arrayOf(
                            0.0f to Color(0xFF030816),
                            0.38f to Color(0xFF061529),
                            0.72f to Color(0xFF081E36),
                            1.0f to Color(0xFF0B1C38),
                        ),
                    ),
                )

                // 28 twinkling stars (#e8f4ff)
                val starColor = Color(0xFFE8F4FF)
                val dpScale = density.density
                for (st in stars) {
                    val alpha = (st.a + st.amp * sin(st.sp * t + st.ph)).toFloat().coerceIn(0f, 1f)
                    drawCircle(
                        color = starColor,
                        radius = st.r * dpScale,
                        center = Offset((st.x * W).toFloat(), (st.y * H).toFloat()),
                        alpha = alpha,
                    )
                }

                // 2 additive radial ambient glows
                val gx1 = ((0.45 + 0.14 * sin(0.18 * t)) * W).toFloat()
                val gy1 = ((0.56 + 0.06 * cos(0.14 * t)) * H).toFloat()
                drawRect(
                    brush = Brush.radialGradient(
                        colorStops = arrayOf(
                            0.0f to Color(28, 224, 180, (0.14f * 255).roundToInt()),
                            0.55f to Color(24, 150, 210, (0.05f * 255).roundToInt()),
                            1.0f to Color(24, 150, 210, 0),
                        ),
                        center = Offset(gx1, gy1),
                        radius = (0.7f * W).coerceAtLeast(1f),
                    ),
                    blendMode = BlendMode.Plus,
                )

                val gx2 = ((0.55 + 0.14 * cos(0.15 * t)) * W).toFloat()
                val gy2 = ((0.34 + 0.05 * sin(0.19 * t)) * H).toFloat()
                drawRect(
                    brush = Brush.radialGradient(
                        colorStops = arrayOf(
                            0.0f to Color(138, 72, 245, (0.13f * 255).roundToInt()),
                            0.55f to Color(64, 96, 230, (0.04f * 255).roundToInt()),
                            1.0f to Color(64, 96, 230, 0),
                        ),
                        center = Offset(gx2, gy2),
                        radius = (0.65f * W).coerceAtLeast(1f),
                    ),
                    blendMode = BlendMode.Plus,
                )

                // 3 vertical-ray Northern Lights curtains (N = 96 slices, BlendMode.Plus)
                val N = 96
                val du = 1.16 / N
                val dx = du * W
                val sliceW = (dx * 3.1).roundToInt().coerceAtLeast(2)
                for (c in curtains) {
                    for (k in 0..N) {
                        val u = -0.08 + k * du
                        val x = (u * W).toFloat()
                        val wave =
                            c.amp1 * sin(c.f1 * u + c.s1 * t + c.p1) +
                                c.amp2 * sin(c.f2 * u + c.s2 * t + c.p2) +
                                c.amp3 * sin(c.f3 * u + c.s3 * t + c.p3)
                        val slope =
                            c.amp1 * c.f1 * cos(c.f1 * u + c.s1 * t + c.p1) +
                                c.amp2 * c.f2 * cos(c.f2 * u + c.s2 * t + c.p2)
                        val fold = 0.72 + 0.42 / (1.0 + 14.0 * slope * slope)
                        val rayBase = 0.5 + 0.5 * sin(c.rayFreq * u + c.raySpeed * t + 1.8 * sin(3.4 * u - 0.25 * t + c.p2))
                        val ray = 0.42 + 0.58 * rayBase.coerceAtLeast(0.0).pow(1.5)
                        val hScale = 0.78 + 0.30 * (0.5 + 0.5 * sin(4.2 * u - 0.32 * t + c.p1)) + 0.16 * sin(9.1 * u + 0.45 * t)
                        val yBot = ((c.yBase + c.tilt * (u - 0.5) + wave) * H).toFloat()
                        val sliceH = (c.height * H * hScale).roundToInt().coerceAtLeast(2)
                        val fanDeg = Math.toDegrees((u - 0.5) * 0.11).toFloat()
                        val sliceAlpha = min(1.0, c.alpha * fold * ray).toFloat().coerceIn(0f, 1f)

                        withTransform({
                            translate(left = x, top = yBot)
                            rotate(degrees = fanDeg, pivot = Offset.Zero)
                        }) {
                            drawImage(
                                image = c.tex,
                                dstOffset = IntOffset(-sliceW / 2, -sliceH),
                                dstSize = IntSize(sliceW, sliceH),
                                alpha = sliceAlpha,
                                blendMode = BlendMode.Plus,
                            )
                        }
                    }
                }
            }
        }

        // Layer 2 (z-index: 2): Top Caller Identity + Avatar (top: 11%)
        val topPadding = maxHeight * 0.11f
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = topPadding, start = 24.dp, end = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = call.peerLabel,
                color = Color.White,
                fontSize = 30.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 0.2.sp,
                textAlign = TextAlign.Center,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )

            // Subtitle slot: Number / Status crossfades smoothly into 00:00 timer 1.1s after pick-up
            val subText = when {
                inCall -> "Connected"
                isIncoming -> call.peerIdFormatted
                call.phase == "ringing" -> "Ringing…"
                call.phase == "connecting" -> "Connecting…"
                else -> call.peerIdFormatted
            }
            Box(
                modifier = Modifier
                    .padding(top = 8.dp)
                    .defaultMinSize(minHeight = 20.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = subText,
                    color = Color.White,
                    fontSize = 15.sp,
                    letterSpacing = 0.6.sp,
                    lineHeight = 20.sp,
                    modifier = Modifier
                        .offset(y = numOffsetY)
                        .alpha(numAlpha),
                )
                Text(
                    text = formatZeroPaddedDur(call.seconds),
                    color = Color.White,
                    fontSize = 15.sp,
                    letterSpacing = 0.8.sp,
                    lineHeight = 20.sp,
                    modifier = Modifier
                        .offset(y = timerOffsetY)
                        .alpha(timerAlpha),
                )
            }

            // 108dp Circular Caller Avatar with 3dp solid white border + soft shadow
            Spacer(Modifier.height(34.dp))
            Box(
                modifier = Modifier
                    .size(108.dp)
                    .shadow(
                        elevation = 16.dp,
                        shape = CircleShape,
                        ambientColor = Color(0x59141478),
                        spotColor = Color(0x59141478),
                    )
                    .clip(CircleShape)
                    .background(Color(0xFFD9DEFA))
                    .border(3.dp, Color.White, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                PeerAvatar(
                    name = call.peerLabel,
                    avatarUrl = call.peerAvatarUrl,
                    size = 102.dp,
                    ringColor = Color.Transparent,
                )
            }
        }

        // Layer 2 Bottom Actions (bottom: 11%, horizontal padding: 15% of width)
        if (!ended) {
            val bottomOffset = maxHeight * 0.11f
            val horizPad = maxWidth * 0.15f
            Row(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(bottom = bottomOffset, start = horizPad, end = horizPad),
                horizontalArrangement = if (isIncoming) Arrangement.SpaceBetween else Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (isIncoming) {
                    SwipeUpCallButton(
                        contentDescription = "Accept call",
                        iconTint = Color(0xFF22B455),
                        rotateIconDeg = 0f,
                        allowTap = false,
                        enabled = !inCall && !ended,
                        onTrigger = onAccept,
                    )
                }
                SwipeUpCallButton(
                    contentDescription = if (inCall) "End call" else "Decline call",
                    iconTint = Color(0xFFEF3B3B),
                    rotateIconDeg = 135f,
                    allowTap = true,
                    enabled = !ended,
                    onTrigger = if (inCall) onEnd else onDecline,
                )
            }
        }

        // Layer 3 (z-index: 3): Slide 3 Call Summary Overlay (#0c0e14 -> #07080d)
        if (ended || summaryAlpha > 0.002f) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer(alpha = summaryAlpha)
                    .background(
                        Brush.verticalGradient(
                            listOf(Color(0xFF0C0E14), Color(0xFF07080D)),
                        ),
                    )
                    .padding(horizontal = 24.dp),
            ) {
                Column(
                    modifier = Modifier
                        .align(Alignment.Center)
                        .offset(y = summaryShiftY),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = "CALL SUMMARY",
                        color = Color.White.copy(alpha = 0.45f),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 1.6.sp,
                    )
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = call.peerLabel,
                        color = Color.White,
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.2.sp,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = "${formatZeroPaddedDur(call.seconds)} · ${call.peerIdFormatted} · $summaryTimeLabel",
                        color = Color.White.copy(alpha = 0.55f),
                        fontSize = 13.sp,
                        letterSpacing = 0.3.sp,
                        textAlign = TextAlign.Center,
                    )
                }

                Row(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .navigationBarsPadding()
                        .padding(bottom = 44.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Button(
                        onClick = onCallAgain,
                        enabled = ended,
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF22B455),
                            contentColor = Color.White,
                        ),
                        contentPadding = PaddingValues(horizontal = 22.dp, vertical = 0.dp),
                        modifier = Modifier
                            .defaultMinSize(minWidth = 124.dp)
                            .height(44.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Call,
                            contentDescription = null,
                            modifier = Modifier.size(15.dp),
                        )
                        Spacer(Modifier.width(8.dp))
                        Text("Call again", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    }

                    Surface(
                        onClick = { if (ended) onDismissEnded() },
                        shape = CircleShape,
                        color = Color.White.copy(alpha = 0.08f),
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f)),
                        modifier = Modifier
                            .defaultMinSize(minWidth = 124.dp)
                            .height(44.dp),
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier.padding(horizontal = 22.dp),
                        ) {
                            Text("Done", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }

        // Layer 4 (z-index: 4): Bottom indicator bar (34% width, 4dp height, bottom 10dp)
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 10.dp)
                .fillMaxWidth(0.34f)
                .height(4.dp)
                .clip(RoundedCornerShape(4.dp))
                .background(Color.White.copy(alpha = 0.90f)),
        )
    }
}

/**
 * Exact replica of `bindSwipeUp` from the HTML:
 * - 64dp pure white circular button with 28dp phone icon
 * - Upward rubber-band drag (1:1 up to -96dp, 0.25x past -96dp, capped -135dp)
 * - Instant trigger at <= -92dp, release trigger at <= -50dp or upward flick (<= -24dp & vel < -0.35 dp/ms)
 * - Accept (`allowTap = false`): swipe up to answer (also accessible via TalkBack action)
 * - Decline / End (`allowTap = true`): tap OR swipe up
 */
@Composable
private fun SwipeUpCallButton(
    contentDescription: String,
    iconTint: Color,
    rotateIconDeg: Float,
    allowTap: Boolean,
    enabled: Boolean,
    onTrigger: () -> Unit,
) {
    val density = LocalDensity.current
    var dragDyDp by remember { mutableStateOf(0f) }
    var isDragging by remember { mutableStateOf(false) }

    val animatedDy by animateDpAsState(
        targetValue = dragDyDp.dp,
        animationSpec = tween(durationMillis = if (isDragging) 0 else 200, easing = CallerEase),
        label = "swipe_dy",
    )

    // Stationary outer gesture box guarantees jitter-free screen-space Y tracking while inner circle slides upward
    Box(
        modifier = Modifier
            .size(64.dp)
            .semantics {
                this.contentDescription = contentDescription
                this.role = Role.Button
                onClick(label = contentDescription) {
                    if (enabled) onTrigger()
                    true
                }
            }
            .pointerInput(enabled, allowTap, onTrigger) {
                if (!enabled) return@pointerInput
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    isDragging = true
                    val startY = down.position.y
                    var lastY = startY
                    var lastTime = down.uptimeMillis
                    var velYDpPerMs = 0f
                    var curDyDp = 0f
                    var maxDragDp = 0f
                    var triggered = false

                    while (true) {
                        val event = awaitPointerEvent()
                        val change = event.changes.firstOrNull { it.id == down.id } ?: break
                        if (!change.pressed) {
                            val swiped = curDyDp <= -50f || (curDyDp <= -24f && velYDpPerMs < -0.35f)
                            val tapped = allowTap && maxDragDp < 8f
                            isDragging = false
                            dragDyDp = 0f
                            if (!triggered && (swiped || tapped)) {
                                onTrigger()
                            }
                            break
                        }
                        val now = change.uptimeMillis
                        val dtMs = max(1L, now - lastTime).toFloat()
                        val dyStepDp = (change.position.y - lastY) / density.density
                        velYDpPerMs = dyStepDp / dtMs
                        lastY = change.position.y
                        lastTime = now

                        val rawDyDp = (change.position.y - startY) / density.density
                        maxDragDp = max(maxDragDp, abs(rawDyDp))
                        curDyDp = when {
                            rawDyDp >= 0f -> 0f
                            rawDyDp > -96f -> rawDyDp
                            else -> -96f - (abs(rawDyDp) - 96f) * 0.25f
                        }.coerceAtLeast(-135f)

                        dragDyDp = curDyDp
                        change.consume()

                        if (curDyDp <= -92f) {
                            triggered = true
                            isDragging = false
                            dragDyDp = 0f
                            onTrigger()
                            break
                        }
                    }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .offset(y = if (isDragging) dragDyDp.dp else animatedDy)
                .size(64.dp)
                .shadow(
                    elevation = 12.dp,
                    shape = CircleShape,
                    ambientColor = Color(0x4D0F146E),
                    spotColor = Color(0x4D0F146E),
                )
                .clip(CircleShape)
                .background(Color.White),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Rounded.Call,
                contentDescription = null,
                tint = iconTint,
                modifier = Modifier
                    .size(28.dp)
                    .rotate(rotateIconDeg),
            )
        }
    }
}
