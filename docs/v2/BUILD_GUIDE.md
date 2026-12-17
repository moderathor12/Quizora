# Quizora 2.0 — Windows Build & Release Guide

## 1. Prerequisites (Windows 10 22H2+ / Windows 11 x64)

- Rust `stable-x86_64-pc-windows-gnu` (with WinLibs MinGW-w64 UCRT) or `stable-x86_64-pc-windows-msvc` (with VS 2022 C++ Build Tools + Windows SDK).
- Optional for `.exe` installer generation: Inno Setup 6 (`ISCC.exe`).

## 2. Verification Quality Gates

```powershell
powershell -ExecutionPolicy Bypass -File scripts\verify.ps1
```

Runs `cargo check --workspace`, `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`, and `cargo test --workspace`.

## 3. Release Build & Packaging

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-release.ps1
```

Outputs:
- `target\release\quizora-studio.exe` (with embedded `quizora.ico` & `VS_VERSION_INFO`)
- `target\release\quizora-viewer.exe` (with embedded `quizora.ico` & `VS_VERSION_INFO`)
- `dist\windows\Quizora-2.0.0-Windows-x64-Portable.zip`
- `dist\installer\Quizora-2.0.0-Windows-x64-Setup.exe` (when Inno Setup 6 is installed)

## 4. Software Rendering Fallback (Older Integrated Graphics)

Slint is configured with both `renderer-femtovg` (GPU) and `renderer-software` (CPU fallback). If an older Windows 10 GPU driver fails hardware acceleration, launch with:

```powershell
$env:SLINT_BACKEND = "winit-software"
.\quizora-viewer.exe
```
