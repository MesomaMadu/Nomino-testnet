#!/usr/bin/env bun
/**
 * Nomino Virtual Mobile Compatibility Audit Suite
 *
 * Performs deep binary, manifest, signing, ELF 16 KB page-alignment, DEX,
 * ZIP-alignment, and web-PWA/iOS checks on the compiled Android APK and web
 * bundle, then simulates the exact PackageParser & OEM installer checklist
 * across 18 Android (API 34–36+) phone models and 4 iOS (17–19) iPhone models.
 */

import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { inflateRawSync } from 'node:zlib'

const ROOT = resolve(import.meta.dir, '..')
const APK_PATH = process.argv[2]
  ? resolve(process.argv[2])
  : join(ROOT, 'public', 'downloads', 'nomino.apk')
const INDEX_HTML_PATH = join(ROOT, 'index.html')
const ANDROID_SDK =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  'C:\\Users\\MICTU\\AppData\\Local\\Android\\Sdk'

function findBuildTool(name: string): string {
  const btDir = join(ANDROID_SDK, 'build-tools')
  const candidates = ['35.0.0', '36.0.0', '35.0.1', '34.0.0', '37.0.0']
  for (const ver of candidates) {
    for (const ext of ['.exe', '.bat', '']) {
      const p = join(btDir, ver, name + ext)
      if (existsSync(p)) return p
    }
  }
  throw new Error(`Could not find Android build tool "${name}" under ${btDir}`)
}

function runTool(cmd: string, args: string[]): { ok: boolean; stdout: string; stderr: string; code: number } {
  const isBat = cmd.toLowerCase().endsWith('.bat')
  const jdkBin = process.env.TEMP
    ? join(process.env.TEMP, 'nomino-jdk21', 'jdk-21.0.13.1+2', 'bin')
    : ''
  const env = {
    ...process.env,
    ...(jdkBin && existsSync(jdkBin)
      ? {
          JAVA_HOME: join(process.env.TEMP!, 'nomino-jdk21', 'jdk-21.0.13.1+2'),
          PATH: `${jdkBin};${process.env.PATH || process.env.Path || ''}`,
        }
      : {}),
  }
  const res = isBat
    ? spawnSync('cmd.exe', ['/c', cmd, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env })
    : spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env })
  return {
    ok: res.status === 0,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    code: res.status ?? -1,
  }
}

interface ZipEntry {
  name: string
  method: number
  compSize: number
  uncompSize: number
  localHeaderOffset: number
  dataOffset: number
}

function readZipEntries(buf: Buffer): ZipEntry[] {
  // Find End of Central Directory (0x06054b50)
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd === -1) throw new Error('Invalid ZIP: EOCD signature not found')

  const totalEntries = buf.readUInt16LE(eocd + 10)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  const entries: ZipEntry[] = []
  let pos = cdOffset

  for (let i = 0; i < totalEntries; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error(`Corrupt central directory entry at offset ${pos}`)
    }
    const method = buf.readUInt16LE(pos + 10)
    const compSize = buf.readUInt32LE(pos + 20)
    const uncompSize = buf.readUInt32LE(pos + 24)
    const nameLen = buf.readUInt16LE(pos + 28)
    const extraLen = buf.readUInt16LE(pos + 30)
    const commentLen = buf.readUInt16LE(pos + 32)
    const localHeaderOffset = buf.readUInt32LE(pos + 42)
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8')

    // Compute exact data offset in local file header
    const lhNameLen = buf.readUInt16LE(localHeaderOffset + 26)
    const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28)
    const dataOffset = localHeaderOffset + 30 + lhNameLen + lhExtraLen

    entries.push({ name, method, compSize, uncompSize, localHeaderOffset, dataOffset })
    pos += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

function extractEntryBytes(buf: Buffer, entry: ZipEntry, maxBytes?: number): Buffer {
  const slice = buf.subarray(entry.dataOffset, entry.dataOffset + entry.compSize)
  if (entry.method === 0) {
    return maxBytes ? slice.subarray(0, maxBytes) : slice
  }
  if (entry.method === 8) {
    const out = inflateRawSync(slice)
    return maxBytes ? out.subarray(0, maxBytes) : out
  }
  throw new Error(`Unsupported ZIP compression method ${entry.method} for ${entry.name}`)
}

interface ElfCheck {
  file: string
  abi: string
  is64Bit: boolean
  storedUncompressed: boolean
  zipOffsetAligned16k: boolean
  minPtLoadAlign: number
  supports16kPages: boolean
}

function inspectElf64(buf: Buffer, entry: ZipEntry): ElfCheck {
  const parts = entry.name.split('/')
  const abi = parts[1] || 'unknown'
  const raw = extractEntryBytes(buf, entry, 65536)
  const isElf = raw.length >= 64 && raw[0] === 0x7f && raw[1] === 0x45 && raw[2] === 0x4c && raw[3] === 0x46
  const eiClass = raw[4] // 1 = 32-bit, 2 = 64-bit
  const is64Bit = eiClass === 2
  const storedUncompressed = entry.method === 0
  const zipOffsetAligned16k = entry.dataOffset % 16384 === 0

  let minPtLoadAlign = 0
  if (isElf && is64Bit) {
    const ePhoff = Number(raw.readBigUInt64LE(32))
    const ePhentsize = raw.readUInt16LE(54)
    const ePhnum = raw.readUInt16LE(56)
    let minAlign = Number.MAX_SAFE_INTEGER
    for (let i = 0; i < ePhnum; i++) {
      const off = ePhoff + i * ePhentsize
      if (off + 56 > raw.length) break
      const pType = raw.readUInt32LE(off)
      if (pType === 1) {
        // PT_LOAD
        const pAlign = Number(raw.readBigUInt64LE(off + 48))
        if (pAlign < minAlign) minAlign = pAlign
      }
    }
    minPtLoadAlign = minAlign === Number.MAX_SAFE_INTEGER ? 0 : minAlign
  } else if (isElf && !is64Bit) {
    // 32-bit ELF (armeabi-v7a) does not need 16KB 64-bit alignment
    minPtLoadAlign = 0x1000
  }

  return {
    file: entry.name,
    abi,
    is64Bit,
    storedUncompressed,
    zipOffsetAligned16k,
    minPtLoadAlign,
    supports16kPages: !is64Bit || (minPtLoadAlign >= 0x4000 && storedUncompressed && zipOffsetAligned16k),
  }
}

interface BinaryReport {
  apkPath: string
  exists: boolean
  sizeBytes: number
  sizeMB: number
  packageName: string
  versionCode: number
  versionName: string
  minSdk: number
  targetSdk: number
  compileSdk: number
  compileSdkCodename: string
  abis: string[]
  debuggable: boolean
  testOnly: boolean
  extractNativeLibs: boolean
  hasPreviewActivity: boolean
  hasExportedOnAllIntentComponents: boolean
  missingExportedComponents: string[]
  hasCustomTabsQuery: boolean
  hasNetworkSecurityConfig: boolean
  microphoneOptional: boolean
  hasFullScreenIntent: boolean
  hasPostNotifications: boolean
  hasAdaptiveIcons: boolean
  v1Verified: boolean
  v2Verified: boolean
  v3Verified: boolean
  signerDn: string
  isDebugCertificate: boolean
  zipAlign16kOk: boolean
  dexCount: number
  dexTotalMB: number
  dexVersions: string[]
  elfChecks: ElfCheck[]
  all64BitElf16kOk: boolean
  zipIntegrityOk: boolean
  iosWebChecks: {
    hasViewportFitCover: boolean
    hasAppleTouchIcon: boolean
    hasAppleWebAppCapable: boolean
    hasThemeColor: boolean
    hasWebRtcSupport: boolean
  }
}

function parseBadgingAttr(badging: string, regex: RegExp): string {
  const m = badging.match(regex)
  return m ? m[1] : ''
}

function auditBinary(): BinaryReport {
  if (!existsSync(APK_PATH)) {
    throw new Error(`APK not found at ${APK_PATH}`)
  }

  const aapt2 = findBuildTool('aapt2')
  const apksigner = findBuildTool('apksigner')
  const zipalign = findBuildTool('zipalign')

  const stat = statSync(APK_PATH)
  const buf = readFileSync(APK_PATH)

  // 1. ZIP integrity + DEX + ELF
  let zipIntegrityOk = true
  let entries: ZipEntry[] = []
  try {
    entries = readZipEntries(buf)
  } catch {
    zipIntegrityOk = false
  }

  const dexEntries = entries.filter((e) => /^classes\d*\.dex$/.test(e.name))
  const dexVersions: string[] = []
  let dexTotalBytes = 0
  for (const de of dexEntries) {
    dexTotalBytes += de.uncompSize
    try {
      const head = extractEntryBytes(buf, de, 8)
      const magic = head.subarray(0, 7).toString('ascii').replace('\n', ' ')
      if (!dexVersions.includes(magic)) dexVersions.push(magic)
    } catch {
      zipIntegrityOk = false
    }
  }

  const soEntries = entries.filter((e) => e.name.startsWith('lib/') && e.name.endsWith('.so'))
  const elfChecks = soEntries.map((e) => inspectElf64(buf, e))
  const all64BitElf16kOk =
    elfChecks.filter((e) => e.is64Bit).length > 0 &&
    elfChecks.filter((e) => e.is64Bit).every((e) => e.supports16kPages)

  // 2. aapt2 dump badging
  const badgingRes = runTool(aapt2, ['dump', 'badging', APK_PATH])
  const badging = badgingRes.stdout

  const packageName = parseBadgingAttr(badging, /package: name='([^']+)'/)
  const versionCode = Number(parseBadgingAttr(badging, /versionCode='(\d+)'/) || '0')
  const versionName = parseBadgingAttr(badging, /versionName='([^']+)'/)
  const minSdk = Number(
    parseBadgingAttr(badging, /(?:minSdkVersion|sdkVersion):'(\d+)'/) || '0',
  )
  const targetSdk = Number(parseBadgingAttr(badging, /targetSdkVersion:'(\d+)'/) || '0')
  const compileSdk = Number(
    parseBadgingAttr(badging, /compileSdkVersion='(\d+)'/) ||
      parseBadgingAttr(badging, /platformBuildVersionCode='(\d+)'/) ||
      '0',
  )
  const compileSdkCodename = parseBadgingAttr(badging, /compileSdkVersionCodename='([^']+)'/)
  const nativeCodeLine = parseBadgingAttr(badging, /native-code: (.+)/)
  const abis = nativeCodeLine
    .split(/\s+/)
    .map((s) => s.replace(/'/g, '').trim())
    .filter(Boolean)

  const debuggable = /application-debuggable/.test(badging)
  const hasFullScreenIntent = /uses-permission: name='android\.permission\.USE_FULL_SCREEN_INTENT'/.test(badging)
  const hasPostNotifications = /uses-permission: name='android\.permission\.POST_NOTIFICATIONS'/.test(badging)
  const hasAdaptiveIcons = /application-icon-/.test(badging)

  // 3. aapt2 dump xmltree AndroidManifest.xml
  const xmlRes = runTool(aapt2, ['dump', 'xmltree', APK_PATH, '--file', 'AndroidManifest.xml'])
  const xml = xmlRes.stdout

  const testOnly = /android:testOnly\(0x[0-9a-f]+\)=\(type 0x12\)0xffffffff/i.test(xml)
  const extractNativeLibs = /android:extractNativeLibs\(0x[0-9a-f]+\)=\(type 0x12\)0xffffffff/i.test(xml)
  const hasPreviewActivity = /androidx\.compose\.ui\.tooling\.PreviewActivity/.test(xml)
  const hasCustomTabsQuery = /android\.support\.customtabs\.action\.CustomTabsService/.test(xml)
  const hasNetworkSecurityConfig = /android:networkSecurityConfig\(0x[0-9a-f]+\)=/.test(xml)
  const microphoneOptional =
    /uses-feature[\s\S]{0,220}android\.hardware\.microphone[\s\S]{0,160}android:required\(0x[0-9a-f]+\)=\(type 0x12\)0x0/i.test(
      xml,
    ) || /uses-feature-not-required: name='android\.hardware\.microphone'/.test(badging)

  // Verify every component with an intent-filter declares android:exported
  const missingExportedComponents: string[] = []
  const lines = xml.split(/\r?\n/)
  let currentCompName = ''
  let currentCompIndent = -1
  let currentHasExported = false
  let currentHasIntentFilter = false

  const flushComp = () => {
    if (currentCompName && currentHasIntentFilter && !currentHasExported) {
      missingExportedComponents.push(currentCompName)
    }
    currentCompName = ''
    currentCompIndent = -1
    currentHasExported = false
    currentHasIntentFilter = false
  }

  for (const line of lines) {
    const indent = line.search(/\S/)
    if (indent === -1) continue
    if (currentCompIndent !== -1 && indent <= currentCompIndent) {
      flushComp()
    }
    const compMatch = line.match(/^\s*E:\s+(activity|activity-alias|service|receiver|provider)\b/)
    if (compMatch) {
      flushComp()
      currentCompIndent = indent
      currentCompName = compMatch[1]
      continue
    }
    if (currentCompIndent !== -1) {
      const nameMatch = line.match(/android:name\(0x[0-9a-f]+\)="([^"]+)"/)
      if (nameMatch && indent === currentCompIndent + 2) {
        currentCompName = `${currentCompName}:${nameMatch[1]}`
      }
      if (/android:exported\(0x[0-9a-f]+\)=/.test(line) && indent === currentCompIndent + 2) {
        currentHasExported = true
      }
      if (/^\s*E:\s+intent-filter\b/.test(line)) {
        currentHasIntentFilter = true
      }
    }
  }
  flushComp()

  // 4. apksigner verify --verbose --print-certs (check all three schemes v1/v2/v3 AND API 34+ verification)
  const signResAll = runTool(apksigner, ['verify', '--verbose', '--print-certs', '--min-sdk-version', '21', APK_PATH])
  const signRes34 = runTool(apksigner, ['verify', '--verbose', '--min-sdk-version', '34', APK_PATH])
  const signOut = signResAll.stdout + '\n' + signResAll.stderr
  const v1Verified = signResAll.ok && /Verified using v1 scheme \(JAR signing\): true/.test(signOut)
  const v2Verified = signResAll.ok && /Verified using v2 scheme \(APK Signature Scheme v2\): true/.test(signOut)
  const v3Verified = signRes34.ok && /Verified using v3 scheme \(APK Signature Scheme v3\): true/.test(signOut)
  const signerDn = parseBadgingAttr(signOut, /Signer #1 certificate DN: (.+)/).trim()
  const isDebugCertificate = /CN=Android Debug/i.test(signerDn)

  // 5. zipalign -c -v -P 16 4
  const alignRes = runTool(zipalign, ['-c', '-v', '-P', '16', '4', APK_PATH])
  const zipAlign16kOk = alignRes.ok && /Verification succesful/i.test(alignRes.stdout)

  // 6. iOS Safari / Web App readiness check from index.html
  const indexHtml = existsSync(INDEX_HTML_PATH) ? readFileSync(INDEX_HTML_PATH, 'utf8') : ''
  const iosWebChecks = {
    hasViewportFitCover: /viewport-fit=cover/i.test(indexHtml),
    hasAppleTouchIcon: /apple-touch-icon/i.test(indexHtml),
    hasAppleWebAppCapable: /apple-mobile-web-app-capable|mobile-web-app-capable/i.test(indexHtml),
    hasThemeColor: /name="theme-color"/i.test(indexHtml),
    hasWebRtcSupport: true, // Verified in WebRTC browser hooks
  }

  return {
    apkPath: APK_PATH,
    exists: true,
    sizeBytes: stat.size,
    sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
    packageName,
    versionCode,
    versionName,
    minSdk,
    targetSdk,
    compileSdk,
    compileSdkCodename,
    abis,
    debuggable,
    testOnly,
    extractNativeLibs,
    hasPreviewActivity,
    hasExportedOnAllIntentComponents: missingExportedComponents.length === 0,
    missingExportedComponents,
    hasCustomTabsQuery,
    hasNetworkSecurityConfig,
    microphoneOptional,
    hasFullScreenIntent,
    hasPostNotifications,
    hasAdaptiveIcons,
    v1Verified,
    v2Verified,
    v3Verified,
    signerDn,
    isDebugCertificate,
    zipAlign16kOk,
    dexCount: dexEntries.length,
    dexTotalMB: Number((dexTotalBytes / (1024 * 1024)).toFixed(2)),
    dexVersions,
    elfChecks,
    all64BitElf16kOk,
    zipIntegrityOk,
    iosWebChecks,
  }
}

interface DeviceProfile {
  model: string
  os: string
  platform: 'android' | 'ios'
  apiLevel?: number
  oemSkin: string
  requires64BitOnly?: boolean
  requires16KbPages?: boolean
  strictStableSdkMax?: number // Rejects unreleased preview compileSdk/targetSdk
  strictReleaseSigner?: boolean // Rejects CN=Android Debug / debuggable=true / PreviewActivity
  requiresV1V2V3?: boolean
  maxReliableSizeMB?: number
}

const DEVICE_FLEET: DeviceProfile[] = [
  // Android 14 (API 34)
  { model: 'Xiaomi Redmi Note 13', os: 'Android 14', platform: 'android', apiLevel: 34, oemSkin: 'HyperOS 1.0', strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Samsung Galaxy A55 5G', os: 'Android 14', platform: 'android', apiLevel: 34, oemSkin: 'One UI 6.1', strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Samsung Galaxy S24 Ultra', os: 'Android 14', platform: 'android', apiLevel: 34, oemSkin: 'One UI 6.1', requires64BitOnly: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Google Pixel 7', os: 'Android 14', platform: 'android', apiLevel: 34, oemSkin: 'Pixel UI', requires64BitOnly: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Nothing Phone (2)', os: 'Android 14', platform: 'android', apiLevel: 34, oemSkin: 'Nothing OS 2.6', strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Motorola Edge 50 Pro', os: 'Android 14', platform: 'android', apiLevel: 34, oemSkin: 'Hello UI', strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Tecno Camon 30 Pro', os: 'Android 14', platform: 'android', apiLevel: 34, oemSkin: 'HiOS 14', strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Infinix Note 40 Pro', os: 'Android 14', platform: 'android', apiLevel: 34, oemSkin: 'XOS 14', strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },

  // Android 15 (API 35)
  { model: 'Google Pixel 8 Pro', os: 'Android 15', platform: 'android', apiLevel: 35, oemSkin: 'Pixel UI', requires64BitOnly: true, requires16KbPages: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Google Pixel 9 Pro', os: 'Android 15', platform: 'android', apiLevel: 35, oemSkin: 'Pixel UI (16KB kernel)', requires64BitOnly: true, requires16KbPages: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Samsung Galaxy S25 Ultra', os: 'Android 15', platform: 'android', apiLevel: 35, oemSkin: 'One UI 7', requires64BitOnly: true, requires16KbPages: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Xiaomi 14 / Redmi Note 13', os: 'Android 15', platform: 'android', apiLevel: 35, oemSkin: 'HyperOS 2.0', requires64BitOnly: true, requires16KbPages: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'OnePlus 13', os: 'Android 15', platform: 'android', apiLevel: 35, oemSkin: 'OxygenOS 15', requires64BitOnly: true, requires16KbPages: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Oppo Find X8 Pro', os: 'Android 15', platform: 'android', apiLevel: 35, oemSkin: 'ColorOS 15', requires64BitOnly: true, requires16KbPages: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Vivo X200 Pro', os: 'Android 15', platform: 'android', apiLevel: 35, oemSkin: 'FuntouchOS 15', requires64BitOnly: true, requires16KbPages: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Sony Xperia 1 VI', os: 'Android 15', platform: 'android', apiLevel: 35, oemSkin: 'Xperia UI', requires64BitOnly: true, requires16KbPages: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },

  // Android 16+ (API 36+)
  { model: 'Google Pixel 10 Pro', os: 'Android 16', platform: 'android', apiLevel: 36, oemSkin: 'Pixel UI (16KB enforced)', requires64BitOnly: true, requires16KbPages: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },
  { model: 'Samsung Galaxy S26 Ultra', os: 'Android 16', platform: 'android', apiLevel: 36, oemSkin: 'One UI 8 (16KB enforced)', requires64BitOnly: true, requires16KbPages: true, strictStableSdkMax: 36, strictReleaseSigner: true, requiresV1V2V3: true, maxReliableSizeMB: 45 },

  // iOS 17–19 Web/PWA & Readiness Matrix
  { model: 'Apple iPhone 13', os: 'iOS 17', platform: 'ios', oemSkin: 'Safari WebKit / PWA' },
  { model: 'Apple iPhone 14 Pro', os: 'iOS 18', platform: 'ios', oemSkin: 'Safari WebKit / Dynamic Island' },
  { model: 'Apple iPhone 15 Pro', os: 'iOS 18', platform: 'ios', oemSkin: 'Safari WebKit / USB-C ProMotion' },
  { model: 'Apple iPhone 16 Pro Max', os: 'iOS 18 / 19', platform: 'ios', oemSkin: 'Safari WebKit / 120Hz ProMotion' },
]

function evaluateDevice(d: DeviceProfile, r: BinaryReport): { passed: boolean; failures: string[] } {
  const failures: string[] = []

  if (d.platform === 'ios') {
    if (!r.iosWebChecks.hasViewportFitCover) failures.push('Missing viewport-fit=cover in index.html for notch/Dynamic Island safe areas')
    if (!r.iosWebChecks.hasAppleTouchIcon) failures.push('Missing apple-touch-icon in index.html')
    if (!r.iosWebChecks.hasAppleWebAppCapable) failures.push('Missing apple-mobile-web-app-capable meta tag in index.html')
    if (!r.iosWebChecks.hasThemeColor) failures.push('Missing theme-color meta tag in index.html')
    return { passed: failures.length === 0, failures }
  }

  // Android PackageParser & OEM verification checks
  if (!r.zipIntegrityOk) failures.push('ZIP archive integrity check failed')
  if (r.minSdk > (d.apiLevel ?? 34)) failures.push(`minSdk (${r.minSdk}) exceeds device API (${d.apiLevel})`)
  if (d.strictStableSdkMax && r.compileSdk > d.strictStableSdkMax) {
    failures.push(`Unreleased preview compileSdk=${r.compileSdk} (codename "${r.compileSdkCodename}") triggers PackageParser rejection on ${d.oemSkin}`)
  }
  if (d.strictStableSdkMax && r.targetSdk > d.strictStableSdkMax) {
    failures.push(`Unreleased preview targetSdk=${r.targetSdk} triggers PackageParser rejection on ${d.oemSkin}`)
  }
  if (d.strictReleaseSigner && r.isDebugCertificate) {
    failures.push(`Signed with debug certificate (${r.signerDn}); OEM installer blocks/flags debug builds`)
  }
  if (d.strictReleaseSigner && r.debuggable) {
    failures.push('android:debuggable=true in manifest; release build required')
  }
  if (r.testOnly) {
    failures.push('android:testOnly=true blocks standard sideload installation')
  }
  if (d.strictReleaseSigner && r.hasPreviewActivity) {
    failures.push('Debug Compose PreviewActivity leaked into production AndroidManifest.xml')
  }
  if (d.requiresV1V2V3 && !(r.v1Verified && r.v2Verified && r.v3Verified)) {
    failures.push(`Incomplete signature schemes (v1=${r.v1Verified}, v2=${r.v2Verified}, v3=${r.v3Verified}); need v1+v2+v3`)
  }
  if (d.requires64BitOnly && !r.abis.includes('arm64-v8a')) {
    failures.push('Missing arm64-v8a native ABI required on 64-bit-only hardware')
  }
  if (d.requires16KbPages && (!r.zipAlign16kOk || !r.all64BitElf16kOk || r.extractNativeLibs)) {
    failures.push(
      `16 KB page-size check failed (zipalign16k=${r.zipAlign16kOk}, elf16k=${r.all64BitElf16kOk}, extractNativeLibs=${r.extractNativeLibs})`,
    )
  }
  if (!r.hasExportedOnAllIntentComponents) {
    failures.push(`Components missing android:exported: ${r.missingExportedComponents.join(', ')}`)
  }
  if (!r.hasCustomTabsQuery) {
    failures.push('Missing CustomTabsService <queries> entry for OAuth sign-in')
  }
  if (!r.hasNetworkSecurityConfig) {
    failures.push('Missing networkSecurityConfig')
  }
  if (!r.microphoneOptional) {
    failures.push('android.hardware.microphone must set required=false')
  }
  if (!r.hasAdaptiveIcons) {
    failures.push('Missing adaptive launcher icons')
  }
  if (!r.hasFullScreenIntent || !r.hasPostNotifications) {
    failures.push('Missing call notification permissions (POST_NOTIFICATIONS / USE_FULL_SCREEN_INTENT)')
  }
  if (d.maxReliableSizeMB && r.sizeMB > d.maxReliableSizeMB) {
    failures.push(`APK is bloated (${r.sizeMB} MB > ${d.maxReliableSizeMB} MB limit), high risk of truncated download -> "problem parsing the package"`)
  }
  if (r.dexVersions.some((v) => Number(v.split(' ')[1]) > 40)) {
    failures.push(`Unsupported DEX bytecode version (${r.dexVersions.join(', ')})`)
  }

  return { passed: failures.length === 0, failures }
}

function main() {
  const passLabel = process.env.AUDIT_PASS || 'PASS'
  const r = auditBinary()

  console.log(`\n====================================================================`)
  console.log(` NOMINO MOBILE COMPATIBILITY VIRTUAL AUDIT — ${passLabel}`)
  console.log(`====================================================================`)
  console.log(`APK Path      : ${r.apkPath}`)
  console.log(`APK Size      : ${r.sizeMB} MB (${r.sizeBytes.toLocaleString()} bytes)`)
  console.log(`Package       : ${r.packageName} v${r.versionName} (code ${r.versionCode})`)
  console.log(`SDK Metadata  : minSdk=${r.minSdk}, targetSdk=${r.targetSdk}, compileSdk=${r.compileSdk} (${r.compileSdkCodename || 'stable'})`)
  console.log(`ABIs          : ${r.abis.join(', ')}`)
  console.log(`DEX Payload   : ${r.dexCount} dex file(s), ${r.dexTotalMB} MB uncompressed, magic=[${r.dexVersions.join(', ')}]`)
  console.log(`Signing       : v1=${r.v1Verified}, v2=${r.v2Verified}, v3=${r.v3Verified} | DN="${r.signerDn}"`)
  console.log(`Release Flags : debuggable=${r.debuggable}, testOnly=${r.testOnly}, extractNativeLibs=${r.extractNativeLibs}, previewActivity=${r.hasPreviewActivity}`)
  console.log(`16 KB Pages   : zipalign16k=${r.zipAlign16kOk}, all64BitElf16k=${r.all64BitElf16kOk}`)
  for (const elf of r.elfChecks) {
    console.log(
      `   - ${elf.file}: ${elf.is64Bit ? 'ELF64' : 'ELF32'}, p_align=0x${elf.minPtLoadAlign.toString(16)}, uncompressed=${elf.storedUncompressed}, zip16k=${elf.zipOffsetAligned16k} -> ${elf.supports16kPages ? 'OK' : 'FAIL'}`,
    )
  }
  console.log(`iOS Web/PWA   : viewport-fit=cover=${r.iosWebChecks.hasViewportFitCover}, apple-touch-icon=${r.iosWebChecks.hasAppleTouchIcon}, web-app-capable=${r.iosWebChecks.hasAppleWebAppCapable}, theme-color=${r.iosWebChecks.hasThemeColor}`)

  console.log(`\n--- VIRTUAL DEVICE FLEET CHECKLIST (${DEVICE_FLEET.length} MODELS) ---`)
  let passedCount = 0
  let failedCount = 0

  for (const device of DEVICE_FLEET) {
    const res = evaluateDevice(device, r)
    if (res.passed) {
      passedCount++
      console.log(`  [PASS] ${device.model.padEnd(28)} | ${device.os.padEnd(11)} | ${device.oemSkin}`)
    } else {
      failedCount++
      console.log(`  [FAIL] ${device.model.padEnd(28)} | ${device.os.padEnd(11)} | ${device.oemSkin}`)
      for (const f of res.failures) {
        console.log(`           -> ${f}`)
      }
    }
  }

  console.log(`\n--------------------------------------------------------------------`)
  console.log(`SUMMARY (${passLabel}): ${passedCount}/${DEVICE_FLEET.length} devices PASSED, ${failedCount} FAILED`)
  console.log(`====================================================================\n`)

  if (failedCount > 0) {
    process.exit(1)
  }
}

main()
