# Quizora 2.0.0 — Code Signing Assessment (Authenticode)

## 1. Requirements & Options

- **Why Sign:** Unsigned Windows `.exe` binaries and Inno Setup installers trigger Windows Defender SmartScreen warnings on first download/execution.
- **Certificate Options:**
  - **OV (Organization Validation) Code Signing Certificate** (~$200–$450/year from DigiCert, Sectigo, SSL.com, or GlobalSign; requires hardware token / Azure Trusted Signing / HSM per CA/B Forum rules).
  - **EV (Extended Validation) Code Signing Certificate** (~$350–$600/year; immediate SmartScreen reputation).
  - **Microsoft Azure Trusted Signing** (~$9.99/month for US/EU/CA/UK organizations).

## 2. CI / Release Pipeline Integration

When a certificate is provisioned in CI/local release environment:
1. Build release binaries via `cargo build --release -p quizora-studio -p quizora-viewer`.
2. Sign `target\release\quizora-studio.exe` and `target\release\quizora-viewer.exe` using `signtool.exe sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 ...` before packaging.
3. Compile `scripts/installer/quizora.iss` (`ISCC.exe` with `SignTool` configured) and sign `dist\windows\Quizora-2.0.0-Windows-x64-Setup.exe`.
4. Verify signatures with `signtool.exe verify /pa`.
