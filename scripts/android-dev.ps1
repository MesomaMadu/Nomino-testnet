param(
  [string]$ServerUrl = "http://localhost:5173/mobile",
  [switch]$BuildOnly
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

$bunBin = "$env:TEMP\nomino-bun-1.4.5\package\bin"
if (Test-Path "$bunBin\bun.exe") { $env:PATH = "$bunBin;$env:PATH" }

$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$adb = "$sdk\platform-tools\adb.exe"
$jdk = Get-ChildItem "$env:LOCALAPPDATA\nomino-jdk21" -Directory -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
if (-not $jdk -and $env:JAVA_HOME) { $jdk = $env:JAVA_HOME }
if (-not $jdk) { throw "JDK 21 not found. Set JAVA_HOME or install into $env:LOCALAPPDATA\nomino-jdk21." }

$env:JAVA_HOME = $jdk
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:CAP_SERVER_URL = $ServerUrl

Write-Host "Syncing Capacitor Android with CAP_SERVER_URL=$ServerUrl ..."
bun x cap sync android
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Building Android debug APK ..."
$env:GRADLE_OPTS = "-Dorg.gradle.internal.http.socketTimeout=120000 -Dorg.gradle.internal.http.connectionTimeout=120000"
$localGradle = "$env:LOCALAPPDATA\nomino-gradle\gradle-9.8.2\bin\gradle.bat"
Push-Location "$repo\android"
try {
  if (Test-Path $localGradle) {
    & $localGradle assembleDebug
  } else {
    .\gradlew.bat assembleDebug
  }
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}

$apk = "$repo\android\app\build\outputs\apk\debug\app-debug.apk"
Write-Host "APK built: $apk"

if ($BuildOnly) { exit 0 }

if (-not (Test-Path $adb)) { throw "adb.exe not found at $adb" }
$devices = (& $adb devices) | Select-String -Pattern '\tdevice$'
if (-not $devices) {
  Write-Warning "No Android phone connected over USB right now."
  Write-Host "Plug in your phone with USB Debugging enabled, then run:"
  Write-Host "  `"$adb`" reverse tcp:5173 tcp:5173"
  Write-Host "  `"$adb`" install -r `"$apk`""
  Write-Host "  `"$adb`" shell am start -n io.nomino.app/.MainActivity"
  exit 0
}

if ($ServerUrl -match '^http://(localhost|127\.0\.0\.1):(\d+)') {
  $port = $Matches[2]
  Write-Host "Setting up USB port forwarding (adb reverse tcp:$port tcp:$port) ..."
  & $adb reverse "tcp:$port" "tcp:$port"
}

Write-Host "Installing APK onto connected Android device ..."
& $adb install -r $apk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Launching Nomino on Android ..."
& $adb shell am start -n io.nomino.app/.MainActivity
