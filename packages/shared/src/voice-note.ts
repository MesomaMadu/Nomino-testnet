import { CompactEncrypt, calculateJwkThumbprint, compactDecrypt, importJWK, type JWK } from 'jose'

// Called only after the sender explicitly confirms a separately recorded note.
export async function sealVoiceNote(callId: string, key: JWK, bytes: Uint8Array, consent: boolean) {
  if (!consent || !bytes.length || bytes.length > 280000) throw Error('invalid-note')
  const kid = await calculateJwkThumbprint(key)
  const envelope = await new CompactEncrypt(bytes)
    .setProtectedHeader({ alg: 'RSA-OAEP-256', enc: 'A256GCM', callId, kid })
    .encrypt(await importJWK(key, 'RSA-OAEP-256'))
  return { callId, kid, consent, envelope }
}

export async function openVoiceNote(callId: string, key: CryptoKey, envelope: string) {
  const result = await compactDecrypt(envelope, key, {
    keyManagementAlgorithms: ['RSA-OAEP-256'], contentEncryptionAlgorithms: ['A256GCM'],
  })
  if (result.protectedHeader.callId !== callId) throw Error('wrong-call')
  return result.plaintext
}
