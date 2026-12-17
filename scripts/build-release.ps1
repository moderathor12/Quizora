# Quizora 2.0 — Windows Release Build & Packaging Script
$ErrorActionPreference = "Stop"

$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$winlibsRoot = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages\BrechtSanders.WinLibs.POSIX.UCRT*") -ErrorAction SilentlyContinue | Select-Object -First 1
if ($winlibsRoot) {
    $gcc = Get-ChildItem $winlibsRoot.FullName -Filter "gcc.exe" -Recurse | Select-Object -First 1
    if ($gcc) {
        $env:PATH = "$cargoBin;$($gcc.DirectoryName);$env:PATH"
    } else {
        $env:PATH = "$cargoBin;$env:PATH"
    }
} else {
    $env:PATH = "$cargoBin;$env:PATH"
}

Write-Host "=== 1. Running Quality Gates ===" -ForegroundColor Cyan
powershell -ExecutionPolicy Bypass -File scripts\verify.ps1
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 2. Building Windows x64 Release Binaries ===" -ForegroundColor Cyan
cargo build --release -p quizora-studio -p quizora-viewer
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 3. Staging Portable Release Artifacts ===" -ForegroundColor Cyan
$stageDir = "dist\windows\Quizora-2.0.0-x64"
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null
Copy-Item "target\release\quizora-studio.exe" $stageDir -Force
Copy-Item "target\release\quizora-viewer.exe" $stageDir -Force
Copy-Item "assets\icons\quizora.ico" $stageDir -Force
Copy-Item "LICENSE-PROPRIETARY" $stageDir -Force
Copy-Item "THIRD_PARTY_LICENSES.md" $stageDir -Force

$zipPath = "dist\windows\Quizora-2.0.0-Windows-x64-Portable.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Compress-Archive -Path "$stageDir\*" -DestinationPath $zipPath

Write-Host "=== 4. Building Windows Installer (if Inno Setup 6 is installed) ===" -ForegroundColor Cyan
$iscc = Get-Command iscc -ErrorAction SilentlyContinue
if (-not $iscc -and (Test-Path "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe")) {
    $iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
}
if ($iscc) {
    & $iscc "scripts\installer\quizora.iss"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} else {
    Write-Warning "Inno Setup 6 (ISCC.exe) not found. Portable ZIP staged at $zipPath; installer script ready at scripts\installer\quizora.iss."
}

Write-Host "Release build complete!" -ForegroundColor Green
