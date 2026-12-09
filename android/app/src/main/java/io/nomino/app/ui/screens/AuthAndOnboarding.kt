package io.nomino.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Email
import androidx.compose.material.icons.rounded.VerifiedUser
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
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.nomino.app.ui.theme.NominoBad
import io.nomino.app.ui.theme.NominoBadSoft
import io.nomino.app.ui.theme.NominoBody
import io.nomino.app.ui.theme.NominoBrand
import io.nomino.app.ui.theme.NominoChip
import io.nomino.app.ui.theme.NominoGood
import io.nomino.app.ui.theme.NominoInk
import io.nomino.app.ui.theme.NominoLine
import io.nomino.app.ui.theme.NominoMute
import io.nomino.app.ui.theme.NominoWhite
import io.nomino.app.ui.theme.NominoLogoMark

@Composable
fun NativeWelcomeScreen(
    signingIn: Boolean,
    error: String?,
    onGoogleSignIn: () -> Unit,
    onEmailSignIn: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        Color(0xFFD9F6E8),
                        Color(0xFFDFEAFF),
                        Color(0xFFF7F8FB),
                        NominoWhite,
                    ),
                ),
            )
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 24.dp, vertical = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(28.dp))

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                NominoLogoMark(size = 46.dp, cornerRadius = 15.dp)
                Text(
                    text = "Nomino",
                    fontSize = 26.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = (-0.5).sp,
                    color = NominoInk,
                )
            }

            Spacer(Modifier.height(34.dp))

            Text(
                text = "Talk by the second.\nPay by the second.",
                fontSize = 34.sp,
                lineHeight = 38.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = (-0.8).sp,
                color = NominoInk,
                textAlign = TextAlign.Center,
            )

            Spacer(Modifier.height(14.dp))

            Text(
                text = "Encrypted voice calls settled per second in Arc USDC — with saved contacts always free.",
                fontSize = 15.sp,
                lineHeight = 22.sp,
                color = NominoBody,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(horizontal = 8.dp),
            )

            Spacer(Modifier.height(22.dp))

            Surface(
                shape = RoundedCornerShape(999.dp),
                color = NominoWhite.copy(alpha = 0.85f),
                border = BorderStroke(1.dp, NominoLine.copy(alpha = 0.65f)),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.VerifiedUser,
                        contentDescription = null,
                        tint = NominoGood,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = "Native Android · Chrome Custom Tabs Sign-In",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        color = NominoInk,
                    )
                }
            }

            Spacer(Modifier.weight(1f))

            if (error != null) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = NominoBadSoft,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 14.dp),
                ) {
                    Text(
                        text = error,
                        color = NominoBad,
                        fontSize = 13.sp,
                        lineHeight = 18.sp,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                    )
                }
            }

            if (signingIn) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.padding(vertical = 18.dp),
                ) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(22.dp),
                        strokeWidth = 2.5.dp,
                        color = NominoInk,
                    )
                    Text(
                        text = "Completing secure sign-in…",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium,
                        color = NominoInk,
                    )
                }
            } else {
                Button(
                    onClick = onGoogleSignIn,
                    shape = RoundedCornerShape(999.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = NominoInk,
                        contentColor = NominoWhite,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(54.dp),
                ) {
                    Text(
                        text = "G",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF3FD6A6),
                    )
                    Spacer(Modifier.width(10.dp))
                    Text(
                        text = "Continue with Google",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }

                Spacer(Modifier.height(12.dp))

                OutlinedButton(
                    onClick = onEmailSignIn,
                    shape = RoundedCornerShape(999.dp),
                    border = BorderStroke(1.2.dp, NominoLine),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = NominoWhite,
                        contentColor = NominoInk,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(54.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Email,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(10.dp))
                    Text(
                        text = "Continue with Email code",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            Spacer(Modifier.height(18.dp))

            Text(
                text = "Live on Arc Testnet · Non-custodial embedded wallet · No real funds at risk.",
                fontSize = 12.sp,
                color = NominoMute,
                textAlign = TextAlign.Center,
            )
        }
    }
}

@Composable
fun NativeUsernameScreen(
    draft: String,
    verdict: String?,
    available: Boolean,
    busy: Boolean,
    onDraftChange: (String) -> Unit,
    onClaim: () -> Unit,
    onSignOut: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(NominoWhite)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 24.dp, vertical = 20.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            IconButton(
                onClick = onSignOut,
                modifier = Modifier
                    .size(40.dp)
                    .background(NominoChip, RoundedCornerShape(999.dp)),
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = "Sign out",
                    tint = NominoInk,
                )
            }
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(4.dp)
                    .background(NominoInk, RoundedCornerShape(999.dp)),
            )
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(4.dp)
                    .background(NominoChip, RoundedCornerShape(999.dp)),
            )
        }

        Spacer(Modifier.height(34.dp))

        Text(
            text = "Choose your @handle",
            fontSize = 30.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = (-0.6).sp,
            color = NominoInk,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = "People can call you using your @handle or your private 12-character Nomino ID.",
            fontSize = 15.sp,
            lineHeight = 22.sp,
            color = NominoBody,
        )

        Spacer(Modifier.height(26.dp))

        OutlinedTextField(
            value = draft,
            onValueChange = onDraftChange,
            singleLine = true,
            prefix = { Text("@", fontWeight = FontWeight.SemiBold, color = NominoMute) },
            placeholder = { Text("yourhandle", color = NominoMute) },
            shape = RoundedCornerShape(16.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = NominoBrand,
                unfocusedBorderColor = NominoLine,
                focusedContainerColor = NominoWhite,
                unfocusedContainerColor = NominoWhite,
            ),
            modifier = Modifier.fillMaxWidth(),
        )

        if (verdict != null) {
            Spacer(Modifier.height(10.dp))
            Text(
                text = verdict,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                color = if (available) NominoGood else NominoBody,
            )
        }

        Spacer(Modifier.weight(1f))

        Button(
            onClick = onClaim,
            enabled = available && !busy,
            shape = RoundedCornerShape(999.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = NominoInk,
                contentColor = NominoWhite,
            ),
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp),
        ) {
            if (busy) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    strokeWidth = 2.dp,
                    color = NominoWhite,
                )
            } else {
                Text(
                    text = "Claim username",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}
