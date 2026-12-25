# Quizora Desktop 2.0 — Final Release & Packaging Report

**Date:** 2026-12-25  
**Branch:** `quizora_master_rebuild`  
**Visual Baseline:** Approved **Direction 4 — A+C Hybrid** (Linear Precision layout & hairline dividers + Quizora Deep-Navy brand identity)  
**Final Distribution Directory:** `dist/windows/`  
**Preserved RC Backup Directory:** `dist/rc-2.0.0/` (**intact, identical SHA-256 hashes**)  
**GitHub Push / Public Release:** **NOT performed** (awaiting separate explicit approval)

---

## 1. Final Artifacts & SHA-256 Checksums

All checksums are recorded in `dist/windows/SHA256SUMS.txt` and `dist/windows/release-manifest.json`.

| Artifact | Size | SHA-256 |
|---|---|---|
| `dist/windows/Quizora-2.0.0-Windows-x64-Setup.exe` | `11,562,911` bytes | `E16D38B77D3DD6BFAA4C0D676DC0E134C3AB51D83133F8E51401B8DE7A0E8A05` |
| `dist/windows/Quizora-2.0.0-Windows-x64-Portable.zip` | `12,674,589` bytes | `407AE0A0D8772B58A1183CB5C056A96469C6F074A113856877BA71EDD2110220` |
| `dist/windows/Quizora-2.0.0-x64/quizora-studio.exe` | `12,640,768` bytes | `E04898978A16C250E9DA2C8AD20758655E16F2532BB8851C6C581F41D063D4D8` |
| `dist/windows/Quizora-2.0.0-x64/quizora-viewer.exe` | `11,398,144` bytes | `FA89FDF3CD953DE4D6F6F3E6B4D641D0058D8390C4DD21B8C561F60801E8FD9F` |
| `dist/rc-2.0.0/quizora-studio.exe` *(backup)* | `12,640,768` bytes | `E04898978A16C250E9DA2C8AD20758655E16F2532BB8851C6C581F41D063D4D8` |
| `dist/rc-2.0.0/quizora-viewer.exe` *(backup)* | `11,398,144` bytes | `FA89FDF3CD953DE4D6F6F3E6B4D641D0058D8390C4DD21B8C561F60801E8FD9F` |

---

## 2. Installer & Verification Results (Windows 10 Home 22H2, Build 19045)

| Check | Result | Details |
|---|---|---|
| **RC Backup Hash Match** | **PASS** | `dist/rc-2.0.0/*.exe` matched `target/release/*.exe` exactly before packaging. |
| **Portable ZIP Build** | **PASS** | `dist/windows/Quizora-2.0.0-Windows-x64-Portable.zip` packaged with both binaries, `quizora.ico`, `LICENSE-PROPRIETARY`, and `THIRD_PARTY_LICENSES.md`. |
| **Inno Setup 6.7.3 Compile** | **PASS** | Compiled `scripts/installer/quizora.iss` in `17.015s` → `Quizora-2.0.0-Windows-x64-Setup.exe` (`11,562,911` bytes). |
| **Per-User Silent Install** | **PASS** | Exit code `0`; installed into `%LOCALAPPDATA%\Programs\Quizora2`. |
| **Installed Hash Verification** | **PASS** | Both installed `.exe` files matched RC SHA-256 hashes identically (`True` / `True`). |
| **Start Menu Shortcuts** | **PASS** | `Quizora Studio.lnk`, `Quizora Viewer.lnk`, `Uninstall Quizora 2.0.lnk` verified. |
| **`.quizx` HKCU File Association** | **PASS** | `"C:\Users\gulnar\AppData\Local\Programs\Quizora2\quizora-viewer.exe" "%1"`. |
| **Installed App Launch Checks** | **PASS** | Studio launched cleanly (`running after 2s: True`); Viewer launched cleanly with `fixtures/quizx/minimal-valid.quizx` (`running after 2s: True`). |
| **Clean Silent Uninstall** | **PASS** | Exit code `0`; install directory removed (`False`), Start Menu directory removed (`False`). |

---

## 3. Automated Quality Gates & Functional Verification

- **`scripts/verify.ps1`:** **PASS** (`cargo check --workspace`, `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets`, `cargo test --workspace`).
- **`cargo test --workspace --quiet`:** **23/23 passed; 0 failed** (including `studio_quizx_opens_and_plays_offline_in_viewer`, `9/9` `.quizx` security & compatibility tests, `3/3` SQLite storage tests, `3/3` quiz engine tests, `2/2` schema tests).
- **Viewer `Game Mode` Dropdown (`PopupWindow`):** Visually verified in `qa/visual/rc-final-dropdown-open.png`.

---

## 4. Known Limitations (Honest Disclosure)

- **Windows 11 VM:** Not tested on this host (verified on Windows 10 Home 22H2, Build 19045).
- **DPI Scaling:** Verified at **150% DPI** (`144` dpi); **100%** and **125%** untested.
- **Code Signing:** Installer and executables are unsigned (SmartScreen prompt may appear).
- **Studio `Save As`:** Studio uses SQLite **Save** + **Export .quizx** (no separate `Save As` button).

---

## 5. Status

**FINAL RELEASE PACKAGING COMPLETE — READY TO PUBLISH (AWAITING SEPARATE APPROVAL).**  
No changes were pushed to GitHub and no GitHub Release has been published.
