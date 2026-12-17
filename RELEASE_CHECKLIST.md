# Quizora 2.0.0 — Release Checklist

## Build & Quality Gates
- [x] `cargo check --workspace` passed
- [x] `cargo fmt --all -- --check` passed
- [x] `cargo clippy --workspace --all-targets -- -D warnings` passed
- [x] `cargo test --workspace` passed (22/22 tests across all crates and integration suites)
- [x] Release binaries built with LTO & embedded icon/version metadata (`target/release/quizora-studio.exe`, `target/release/quizora-viewer.exe`)
- [x] Third-party license inventory generated (`THIRD_PARTY_LICENSES.md`) and Slint Royalty-Free attribution included in both About dialogs

## Portable Distribution (`dist/windows/Quizora-2.0.0-Windows-x64-Portable.zip`)
- [x] Archive generated (`12,526,788` bytes)
- [x] Extracted to clean temporary directory; contains only release binaries, icon, and license notices (no source/dev files)
- [x] Both `quizora-studio.exe` and `quizora-viewer.exe fixtures/quizx/minimal-valid.quizx` launched cleanly (`PORTABLE_STUDIO=True`, `PORTABLE_VIEWER=True`)

## Windows Installer (`dist/windows/Quizora-2.0.0-Windows-x64-Setup.exe`)
- [x] Compiled with Inno Setup 6.7.3 (`ISCC.exe`) -> `11,484,062` bytes
- [x] Fresh per-user install on Windows 10 Home 22H2 (Build 19045) succeeded (`INSTALL_EXIT=0`)
- [x] Installed `quizora-studio.exe` and `quizora-viewer.exe` launched cleanly (`INSTALLED_STUDIO=True`, `INSTALLED_VIEWER=True`)
- [x] `.quizx` file association registered (`HKCU\Software\Classes\Quizora.QuizxPackage`) and verified via shell open (`QUIZX_SHELL_OPEN=True`)
- [x] Start Menu shortcuts verified (`Quizora Studio.lnk`, `Quizora Viewer.lnk`, `Uninstall Quizora 2.0.lnk`)
- [x] Per-user data directory created (`%LOCALAPPDATA%\Quizora\Quizora2`)
- [x] Uninstaller (`unins000.exe`) succeeded (`UNINSTALL_EXIT=0`) and removed install dir, Start Menu folder, and `.quizx` registry keys

## Pending / Not Yet Executed
- [ ] Windows 11 x64 clean-VM install/launch/uninstall verification
- [ ] In-place upgrade test from a previous installed version
- [ ] Interactive visual screenshot walkthrough across all screens & 150% DPI scaling
- [ ] Authenticode code signing of `.exe` and Setup binaries (if distributing publicly)
