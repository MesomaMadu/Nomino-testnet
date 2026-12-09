package io.nomino.app.data

import android.content.Context
import org.bouncycastle.asn1.x9.X9ECParameters
import org.bouncycastle.crypto.digests.SHA512Digest
import org.bouncycastle.crypto.ec.CustomNamedCurves
import org.bouncycastle.crypto.generators.PKCS5S2ParametersGenerator
import org.bouncycastle.crypto.macs.HMac
import org.bouncycastle.crypto.params.KeyParameter
import org.bouncycastle.jcajce.provider.digest.Keccak
import org.bouncycastle.math.ec.FixedPointCombMultiplier
import java.math.BigInteger
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.security.SecureRandom

/**
 * Pure-Kotlin + BouncyCastle EVM key derivation supporting:
 * - Fresh secp256k1 Smart Account keypair creation
 * - 12/24-word BIP-39 seed phrase import (m/44'/60'/0'/0/0)
 * - 64-hex raw private key import
 */
object WalletKeyDerivation {
    private val curve: X9ECParameters = CustomNamedCurves.getByName("secp256k1")
    private val curveN: BigInteger = curve.n
    private val secureRandom = SecureRandom()

    data class DerivedWallet(
        val address: String,
        val privateKeyHex: String,
        val source: String,
    )

    fun createSmartAccountWallet(): DerivedWallet {
        val keyBytes = ByteArray(32)
        var d: BigInteger
        do {
            secureRandom.nextBytes(keyBytes)
            d = BigInteger(1, keyBytes)
        } while (d < BigInteger.ONE || d >= curveN)
        val hex = keyBytes.toHex()
        return DerivedWallet(
            address = privateKeyToAddress(d),
            privateKeyHex = hex,
            source = "smart-account",
        )
    }

    fun importSeedOrPrivateKey(rawInput: String): DerivedWallet {
        val trimmed = rawInput.trim().replace(Regex("\\s+"), " ")
        require(trimmed.isNotBlank()) { "Enter a 12/24-word seed phrase or 0x private key." }

        val hexCandidate = trimmed.removePrefix("0x").removePrefix("0X")
        if (hexCandidate.length == 64 && hexCandidate.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }) {
            val d = BigInteger(hexCandidate, 16)
            require(d >= BigInteger.ONE && d < curveN) { "Private key is out of range." }
            return DerivedWallet(
                address = privateKeyToAddress(d),
                privateKeyHex = hexCandidate.lowercase(),
                source = "private-key",
            )
        }

        val words = trimmed.lowercase().split(" ").filter { it.isNotBlank() }
        require(words.size == 12 || words.size == 15 || words.size == 18 || words.size == 21 || words.size == 24) {
            "Enter a valid 12 or 24-word seed phrase, or a 64-character 0x private key."
        }
        require(words.all { word -> word.length in 2..12 && word.all { it in 'a'..'z' } }) {
            "Seed phrase words should contain only lowercase English letters."
        }

        val normalizedMnemonic = words.joinToString(" ")
        val seed = pbkdf2HmacSha512(
            password = normalizedMnemonic.toByteArray(StandardCharsets.UTF_8),
            salt = "mnemonic".toByteArray(StandardCharsets.UTF_8),
            iterations = 2048,
            keyLengthBytes = 64,
        )

        // BIP-32 master key -> m/44'/60'/0'/0/0
        var node = bip32Master(seed)
        val path = intArrayOf(
            44 or HARDENED,
            60 or HARDENED,
            0 or HARDENED,
            0,
            0,
        )
        for (index in path) {
            node = bip32DeriveChild(node, index)
        }

        val d = BigInteger(1, node.key)
        return DerivedWallet(
            address = privateKeyToAddress(d),
            privateKeyHex = node.key.toHex(),
            source = "seed-phrase",
        )
    }

    fun persistLocalWallet(context: Context, wallet: DerivedWallet) {
        val prefs = context.applicationContext.getSharedPreferences("nomino_local_vault", Context.MODE_PRIVATE)
        prefs.edit()
            .putString("address", wallet.address)
            .putString("source", wallet.source)
            .apply()
    }

    private const val HARDENED = 0x80000000.toInt()

    private data class Bip32Node(val key: ByteArray, val chainCode: ByteArray)

    private fun bip32Master(seed: ByteArray): Bip32Node {
        val i = hmacSha512("Bitcoin seed".toByteArray(StandardCharsets.UTF_8), seed)
        return Bip32Node(i.copyOfRange(0, 32), i.copyOfRange(32, 64))
    }

    private fun bip32DeriveChild(parent: Bip32Node, index: Int): Bip32Node {
        val data = ByteBuffer.allocate(37)
        if ((index and HARDENED) != 0) {
            data.put(0.toByte())
            data.put(parent.key)
        } else {
            val pubCompressed = FixedPointCombMultiplier()
                .multiply(curve.g, BigInteger(1, parent.key))
                .getEncoded(true)
            data.put(pubCompressed)
        }
        data.putInt(index)

        val i = hmacSha512(parent.chainCode, data.array())
        val il = BigInteger(1, i.copyOfRange(0, 32))
        val parentInt = BigInteger(1, parent.key)
        val childKeyInt = il.add(parentInt).mod(curveN)
        return Bip32Node(childKeyInt.toUnsigned32Bytes(), i.copyOfRange(32, 64))
    }

    private fun privateKeyToAddress(d: BigInteger): String {
        val point = FixedPointCombMultiplier().multiply(curve.g, d).normalize()
        val uncompressed = point.getEncoded(false) // 65 bytes: 0x04 || X || Y
        val pub64 = uncompressed.copyOfRange(1, 65)
        val digest = Keccak.Digest256()
        digest.update(pub64, 0, pub64.size)
        val hash = digest.digest()
        val addrBytes = hash.copyOfRange(12, 32)
        return toChecksumAddress(addrBytes.toHex())
    }

    private fun toChecksumAddress(hexNoPrefix: String): String {
        val lower = hexNoPrefix.lowercase()
        val digest = Keccak.Digest256()
        val lowerBytes = lower.toByteArray(StandardCharsets.US_ASCII)
        digest.update(lowerBytes, 0, lowerBytes.size)
        val hashHex = digest.digest().toHex()
        val sb = StringBuilder(42).append("0x")
        for (i in lower.indices) {
            val ch = lower[i]
            val nibble = Character.digit(hashHex[i], 16)
            sb.append(if (ch in 'a'..'f' && nibble >= 8) ch.uppercaseChar() else ch)
        }
        return sb.toString()
    }

    private fun pbkdf2HmacSha512(
        password: ByteArray,
        salt: ByteArray,
        iterations: Int,
        keyLengthBytes: Int,
    ): ByteArray {
        val gen = PKCS5S2ParametersGenerator(SHA512Digest())
        gen.init(password, salt, iterations)
        return (gen.generateDerivedParameters(keyLengthBytes * 8) as KeyParameter).key
    }

    private fun hmacSha512(key: ByteArray, data: ByteArray): ByteArray {
        val hmac = HMac(SHA512Digest())
        hmac.init(KeyParameter(key))
        hmac.update(data, 0, data.size)
        val out = ByteArray(64)
        hmac.doFinal(out, 0)
        return out
    }

    private fun BigInteger.toUnsigned32Bytes(): ByteArray {
        val raw = toByteArray()
        return when {
            raw.size == 32 -> raw
            raw.size > 32 -> raw.copyOfRange(raw.size - 32, raw.size)
            else -> ByteArray(32).also { System.arraycopy(raw, 0, it, 32 - raw.size, raw.size) }
        }
    }

    private fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }
}
