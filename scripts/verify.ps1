# Quizora 2.0 — Windows Quality Gate Verification Script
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

Write-Host "=== 1. cargo check --workspace ===" -ForegroundColor Cyan
cargo check --workspace
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 2. cargo fmt --all -- --check ===" -ForegroundColor Cyan
cargo fmt --all -- --check
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 3. cargo clippy --workspace --all-targets ===" -ForegroundColor Cyan
cargo clippy --workspace --all-targets -- -D warnings
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 4. cargo test --workspace ===" -ForegroundColor Cyan
cargo test --workspace
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "All Quizora 2.0 quality gates passed!" -ForegroundColor Green
