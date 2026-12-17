# Quizora 2.0.0 — Final Distribution Readiness Checklist

**Verdict:** **Ready for Controlled Beta** (Windows 10 x64). *Not yet ready for unrestricted public distribution* until Windows 11 x64 VM verification, multi-DPI visual inspection, assistive-technology testing, and Authenticode code signing are completed.

---

## 1. Passed

- **Build & Workspace Quality Gates (`scripts/verify.ps1`):**
  - `cargo check --workspace`
  - `cargo fmt --all -- --check`
  - `cargo clippy --workspace --all-targets -- -D warnings`
  - `cargo test --workspace` (22/22 tests passed)
- **Release Binaries (`target/release/`):**
  - `quizora-studio.exe` (`12,226,560` bytes) and `quizora-viewer.exe` (`11,261,952` bytes) built with LTO, embedded `quizora.ico`, and `VS_VERSION_INFO`.
  - Third-party license inventory (`THIRD_PARTY_LICENSES.md`) and Slint Royalty-Free attribution in both About dialogs.
- **Portable Distribution (`dist/windows/Quizora-2.0.0-Windows-x64-Portable.zip`, `12,526,788` bytes):**
  - Extracted to clean temporary directory; contains only release binaries, icon, and license notices (zero source/dev files).
  - Both `quizora-studio.exe` and `quizora-viewer.exe fixtures/quizx/minimal-valid.quizx` launched cleanly (`PORTABLE_STUDIO=True`, `PORTABLE_VIEWER=True`).
- **Windows 10 Home 22H2 (Build `19045`) Fresh Install & Uninstall (`dist/windows/Quizora-2.0.0-Windows-x64-Setup.exe`, `11,484,062` bytes):**
  - Compiled with Inno Setup 6.7.3 (`ISCC.exe`).
  - Fresh per-user install succeeded (`INSTALL_EXIT=0`).
  - Installed `quizora-studio.exe` and `quizora-viewer.exe` launched cleanly (`INSTALLED_STUDIO=True`, `INSTALLED_VIEWER=True`).
  - `.quizx` file association registered (`HKCU\Software\Classes\Quizora.QuizxPackage`) and verified via shell open (`QUIZX_SHELL_OPEN=True`).
  - Start Menu shortcuts verified (`Quizora Studio.lnk`, `Quizora Viewer.lnk`, `Uninstall Quizora 2.0.lnk`).
  - Per-user data directory created (`%LOCALAPPDATA%\Quizora\Quizora2`).
  - Clean uninstall (`unins000.exe`) succeeded (`UNINSTALL_EXIT=0`) and removed install dir, Start Menu folder, and `.quizx` registry keys.
- **In-Place Upgrade (`v1.9.0` fixture -> `v2.0.0`):**
  - Upgraded cleanly (`UPGRADE_EXIT=0`, `NEW_VERSION=2.0.0`), preserved user data sentinel (`SENTINEL_PRESERVED=True`), `.quizx` association (`ASSOC_PRESERVED=True`), Start Menu shortcuts (`SHORTCUTS_PRESERVED=True`), and launched both apps (`POST_UPGRADE_STUDIO=True`, `POST_UPGRADE_VIEWER=True`).
  - *Note:* When upgrading over a fixture with a different `AppPublisher`, Inno Setup generated `unins001.exe` alongside `unins000.exe`.
- **Keyboard Shortcuts (Code-Verified in `studio.slint` / `viewer.slint`):**
  - Studio: `Ctrl+S`, `Ctrl+Z`, `Ctrl+Y`, `Ctrl+K`, `F5`, `Esc`.
  - Viewer: `F11`, `Esc`, `1`–`8`, `Enter`/`Space`.

## 2. Failed

- None of the executed functional or installation checks failed.

## 3. Not Tested (Pending Before Public Release)

- **Windows 11 x64:** No Windows 11 VM (`VBoxManage` / `vmware` / `qemu`) is available on this host; Windows 11 install/launch/uninstall is **untested**.
- **Multi-DPI Display Matrix:** Host is 1920×1080; interactive visual screenshot checks at **100%, 125%, 150%, and 200%** scaling are **not tested**.
- **Assistive Technology / Accessibility:** Interactive **NVDA / Windows Narrator** screen-reader verification and full keyboard-only focus-order walkthrough are **not tested** (Slint 1.9 `accesskit` tree completeness on Windows `winit` is unverified).
- **Authenticode Code Signing:** `signtool.exe` and a code-signing certificate are not configured (`docs/v2/CODE_SIGNING.md` documents requirements and pipeline integration).

## 4. Not Applicable

- **macOS / Linux Installers:** Out of scope for Quizora 2.0 Windows x64 initial release.
- **Online / Multiplayer Server:** Quizora 2.0 is offline-first with no server component.
