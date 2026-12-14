# Nomino Android Release R8 / ProGuard Rules
# Keeps JNI bindings (WebRTC), secp256k1/Keccak crypto, OkHttp, and Compose entrypoints intact
# while stripping 50+ MB of unused BouncyCastle PQC/ASN.1 classes for lean, parse-safe APKs.

-keepattributes Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# WebRTC native JNI callbacks (MUST NOT be obfuscated or stripped)
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**

# BouncyCastle classes used by WalletKeyDerivation (secp256k1, Keccak256, PBKDF2-HMAC-SHA512)
-keep class org.bouncycastle.crypto.ec.CustomNamedCurves { *; }
-keep class org.bouncycastle.crypto.ec.CustomNamedCurves$* { *; }
-keep class org.bouncycastle.asn1.x9.X9ECParameters { *; }
-keep class org.bouncycastle.asn1.x9.X9ECParametersHolder { *; }
-keep class org.bouncycastle.math.ec.** { *; }
-keep class org.bouncycastle.jcajce.provider.digest.Keccak$* { *; }
-keep class org.bouncycastle.crypto.digests.SHA512Digest { *; }
-keep class org.bouncycastle.crypto.digests.KeccakDigest { *; }
-keep class org.bouncycastle.crypto.generators.PKCS5S2ParametersGenerator { *; }
-keep class org.bouncycastle.crypto.macs.HMac { *; }
-keep class org.bouncycastle.crypto.params.KeyParameter { *; }
-dontwarn org.bouncycastle.**

# OkHttp / Okio
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**
-dontwarn org.openjsse.**

# App models & entrypoints
-keep class io.nomino.app.MainActivity { *; }
-keep class io.nomino.app.data.** { *; }
-keep class io.nomino.app.audio.** { *; }
