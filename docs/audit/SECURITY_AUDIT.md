# Security & Privacy Audit — Quizora

**Auditor:** AGENT 08 — Security & Privacy (`security-2`)  
**Scope:** `docs/SECURITY.md`, `packages/quizx-core`, `packages/quiz-schema`, `packages/game-core`, `apps/studio`, `apps/viewer`, and `apps/viewer/src-tauri` (Rust/Tauri IPC)  
**Method:** Static source-level security review (no source files modified)

---

## 1. Executive Summary

Quizora’s architecture is well-aligned with local-first privacy principles: there are no user accounts, no analytics/telemetry SDKs, and React’s JSX escaping prevents classic HTML/XSS injection across Studio and Viewer. However, the source-level review identified **2 Critical**, **4 High**, **4 Medium**, and **2 Low** findings that undermine the guarantees in [`docs/SECURITY.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/SECURITY.md):

| Severity     | Count | Key Themes                                                                                                                                                                                                      |
| :----------- | :---: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Critical** |   2   | Pre-check decompression/allocation (ZIP bomb DoS) in TS & Rust; Tauri `fs` scope `"**"` with missing v2 `capabilities/*.json`                                                                                   |
| **High**     |   4   | Rust/TS `.quizx` format & validation divergence; MIME spoofing & unverified extracted asset sizes; optional/skippable checksums & duplicate ZIP entries; external Google Fonts requests & missing CSP in Studio |
| **Medium**   |   4   | CSV formula injection in session export; unprompted overwrite in `export_csv_file`; plaintext student PII without bulk-purge controls; `'unsafe-inline'` in Tauri CSP                                           |
| **Low**      |   2   | Unbounded string/question counts in `QuizSchema`; XSS posture verified safe (with hardening notes)                                                                                                              |

### Compliance Against `docs/SECURITY.md`

| Security/Privacy Claim (`docs/SECURITY.md`)                 |      Status      | Notes                                                                                                          |
| :---------------------------------------------------------- | :--------------: | :------------------------------------------------------------------------------------------------------------- |
| Zero mandatory accounts                                     |     **Pass**     | No authentication or cloud account flows exist.                                                                |
| Zero hidden telemetry / automatic network transmission      | **Partial Fail** | Studio `index.html` loads Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) automatically.            |
| Viewer runs 100% offline after installation                 |     **Pass**     | No external network calls in Viewer source; `tauri.conf.json` `devUrl` is dev-only.                            |
| Path traversal prevention                                   | **Partial Fail** | TS `isSafePath` is strict; Rust `is_safe_path` allows arbitrary root/nested paths and drive-letter edge cases. |
| ZIP bomb protection (500 MB / 1 GB / 10 MB / 1,000 entries) |     **Fail**     | Limits are checked _after_ full file read or full entry decompression in both TS and Rust.                     |
| Strict schema & MIME validation                             | **Partial Fail** | Rust `open_quizx_package` skips `QuizSchema` and `validateMediaAsset`; no magic-byte checks anywhere.          |
| No code execution                                           |     **Pass**     | No `eval`, `Function`, `innerHTML`, or `dangerouslySetInnerHTML` found.                                        |
| SHA-256 checksum verification                               | **Partial Fail** | Optional in both runtimes; silently skipped in TS when `crypto.subtle` is unavailable.                         |

---

## 2. Threat Model

### 2.1 Assets

1. **Educator & Student Local Data:** Quiz drafts and media in Studio IndexedDB (`QuizoraStudio`); student/participant names, scores, response times, and answers in Viewer SQLite (`quizora.db`) and `localStorage`.
2. **Host Filesystem & OS Integrity:** User files outside Quizora’s app data directory (exposed via Tauri `fs` plugin and IPC commands).
3. **Application Availability & Memory:** Browser tab / Tauri WebView and Rust process RAM/CPU.
4. **Exported Reports:** CSV session reports opened in desktop spreadsheet software (Excel, LibreOffice Calc).

### 2.2 Trust Boundaries

- **TB-1: Untrusted `.quizx` Package → Parser (`quizx-core` / `quizx.rs`):** Any `.quizx` file opened via drag-and-drop, file picker, or OS file association is untrusted input.
- **TB-2: Tauri WebView (Frontend) ↔ Rust Backend (IPC):** Commands (`open_quizx_file`, `save_game_session`, `export_csv_file`, etc.) and Tauri plugins (`fs`, `dialog`, `shell`).
- **TB-3: Quiz/Participant Text → UI & CSV Export:** Quiz content from `.quizx` and participant names entered during gameplay.
- **TB-4: Studio/Viewer Web Context → External Network:** Browser origins serving Studio/Viewer.

### 2.3 Threat Actors & Mitigations

| Threat Actor                           | Primary Vectors                                                                                                 | Current Controls                                                   | Required Mitigations                                                                                                                  |
| :------------------------------------- | :-------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------ |
| **Malicious `.quizx` Author**          | ZIP bombs, spoofed ZIP headers, path traversal, duplicate entries, MIME spoofing, malformed JSON, schema bypass | `QUIZX_LIMITS`, `isSafePath` (TS), Zod schemas, React JSX escaping | Streaming bounded decompression, header-independent byte counting, unified Rust/TS validation, magic-byte checks, mandatory checksums |
| **Compromised WebView / XSS**          | Abusing Tauri `fs` plugin (`"**"`) or `open_quizx_file` to read arbitrary host files                            | `script-src 'self'` in Tauri CSP                                   | Tauri v2 `capabilities/*.json` least-privilege scopes, remove `"**"`, canonicalize/restrict paths in Rust                             |
| **Malicious Participant (Classroom)**  | Entering spreadsheet formulas (`=CMD                                                                            | ...`) as player name                                               | Double-quote CSV escaping only                                                                                                        | Prefix-escape formula triggers (`=`, `+`, `-`, `@`, `\t`, `\r`) in `resultsToCSV` |
| **Network Observer / Third-Party CDN** | Passive IP/header collection via Studio Google Fonts requests                                                   | None in Studio                                                     | Self-host `Inter` font locally; add strict CSP to `apps/studio/index.html`                                                            |

---

## 3. Detailed Findings

### SEC-01: Unbounded Decompression & Memory Exhaustion Before Size Checks (ZIP Bomb Exposure)

- **Severity:** **Critical**
- **Evidence:**
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts) — `readQuizxPackage` (lines 61, 74, 129–132, 194–197, 290–305)
  - [`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs) — `open_quizx_package` (lines 46–55, 88–95, 99–108, 156–160)
  - [`apps/viewer/src/services/viewer-bridge.ts`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/services/viewer-bridge.ts) — `openQuizxByPath` (lines 91–107), `pickQuizxFileDialog` (line 178)
- **Description:**
  1. **TypeScript (`readQuizxPackage`):** `manifestFile.async('text')` (line 129), `quizFile.async('text')` (line 194), and `zipEntry.async('uint8array')` (line 290) fully decompress each ZIP entry into memory _before_ checking `manifestText.length > MAX_JSON_SIZE_BYTES`, `quizText.length > MAX_JSON_SIZE_BYTES`, or `totalUncompressed > MAX_UNCOMPRESSED_SIZE_BYTES`. Additionally, `manifest.json` and `quiz.json` sizes are not included in `totalUncompressed`.
  2. **Rust (`open_quizx_package`):** `std::fs::read(path)` (line 46) reads the entire file into RAM _before_ checking `file_data.len() > MAX_COMPRESSED_BYTES` (line 53). Inside the loop, `total_uncompressed += entry.size()` (line 88) trusts the attacker-controlled ZIP header's declared uncompressed size, then calls `entry.read_to_end(&mut data)` (line 94) with no streaming byte limit. `MAX_JSON_BYTES` (lines 99, 105) is also checked _after_ `read_to_end`.
  3. **IPC Memory Amplification:** Rust holds all assets in `asset_map`, Base64-encodes them (+33%) into `assets_base64`, serializes them into JSON over IPC, and `viewer-bridge.ts` decodes them via `atob` + `Uint8Array`, multiplying peak RAM by 3x–4x.
- **Impact:** A crafted small `.quizx` file (ZIP bomb or spoofed `entry.size()`) or an oversized file can exhaust browser/WebView/Rust memory, crashing the application (Denial of Service).
- **Recommended Solution:**
  - **Rust:** Check `std::fs::metadata(path)?.len() <= MAX_COMPRESSED_BYTES` _before_ opening; open via `BufReader<File>` instead of `std::fs::read`. Wrap each `entry` in `entry.take(remaining_budget + 1)` and enforce `MAX_JSON_BYTES` / `MAX_UNCOMPRESSED_SIZE_BYTES` _during_ streaming read, aborting immediately if `bytes_read > limit`. Stream or serve assets via a custom Tauri protocol or temp-file/asset-handle instead of Base64 JSON IPC.
  - **TypeScript:** Check `file.size <= MAX_COMPRESSED_SIZE_BYTES` _before_ calling `file.arrayBuffer()`. Replace `JSZip` full-entry `async()` calls with streaming decompression (e.g., `fflate` `Unzip` with per-chunk byte accounting) that aborts as soon as `MAX_JSON_SIZE_BYTES` or `MAX_UNCOMPRESSED_SIZE_BYTES` is exceeded. Count `manifest.json` and `quiz.json` toward `totalUncompressed`.
- **Dependencies:** `fflate` (or streaming ZIP reader) for `quizx-core`; custom Tauri asset protocol or chunked binary IPC for Viewer.
- **Validation Approach:** Unit tests with a synthetic high-ratio deflate stream and a ZIP with spoofed `uncompressed_size` header; assert parser aborts before allocating beyond the configured budget.

---

### SEC-02: Overly Permissive Tauri Filesystem Scope (`"**"`) and Missing Tauri v2 Capabilities

- **Severity:** **Critical**
- **Evidence:**
  - [`apps/viewer/src-tauri/tauri.conf.json`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/tauri.conf.json) (lines 29–38: `"fs": { "scope": { "allow": ["**"] } }`)
  - [`apps/viewer/src-tauri/src/commands.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/commands.rs) — `open_quizx_file(path: String)` (lines 6–9)
  - Missing `apps/viewer/src-tauri/capabilities/` directory (Tauri v2 ACLs)
- **Description:**
  `tauri.conf.json` grants `tauri-plugin-fs` recursive access to `"**"` (the entire host filesystem) using Tauri v1-style plugin config, while no Tauri v2 `capabilities/*.json` files exist. Furthermore, `open_quizx_file` accepts an arbitrary `path: String` from the frontend without canonicalization, extension verification (`.quizx`), or directory/dialog-grant checks.
- **Impact:** Any frontend compromise or WebView script injection gains unrestricted read/write access to the user’s filesystem via `tauri-plugin-fs` and arbitrary file-existence/ZIP-parsing probing via `open_quizx_file`.
- **Recommended Solution:**
  1. Remove `"allow": ["**"]` from `tauri.conf.json`.
  2. Create `apps/viewer/src-tauri/capabilities/default.json` following Tauri v2 ACLs, granting only `core:default`, `dialog:allow-open`, and minimal `fs` permissions scoped to `$APPDATA/**` (and `$DOWNLOAD/**` if needed, or remove `fs` plugin entirely since Rust handles file I/O).
  3. In `open_quizx_file`, canonicalize the path, require `.quizx` extension, and prefer returning an opaque handle or restricting paths to user-selected dialog paths / CLI startup file.
- **Dependencies:** Tauri v2 `capabilities` schema.
- **Validation Approach:** Inspect `tauri build` capability resolution; verify via integration test that `fs` access outside `$APPDATA` and non-`.quizx` paths in `open_quizx_file` are rejected.

---

### SEC-03: Rust vs. TypeScript `.quizx` Validation & Format Divergence (Schema, Path Traversal, Version Bypass)

- **Severity:** **High**
- **Evidence:**
  - [`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs) — `is_safe_path` (lines 21–37), `open_quizx_package` (lines 78–86, 122–138, 153–154)
  - [`packages/quizx-core/src/manifest.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/manifest.ts) — `QUIZX_FORMAT_NAME` (line 20), `ManifestSchema` (lines 37–55), `isSafePath` (lines 123–145)
  - [`apps/viewer/src/services/viewer-bridge.ts`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/services/viewer-bridge.ts) — `openQuizxByPath` (lines 100–118)
- **Description:**
  The Rust and TypeScript `.quizx` readers implement incompatible and asymmetric security checks:
  1. **Format & Field Mismatch:** `quizx.rs` checks `manifest.get("formatName") == "quizora-package"` and `manifest.get("quizChecksum")`, whereas `manifest.ts` writes `format: "quizora-quizx"` and `checksum`.
  2. **Missing Schema Validation in Rust Path:** `quizx.rs:153` only parses `quiz.json` as untyped `serde_json::Value`, and `viewer-bridge.ts:103–112` does not run `validateManifest`, `validateQuiz`, or `validateMediaAsset` on the response.
  3. **Weak Path Traversal Check in Rust:** `quizx.rs:21–37` does not reject Windows drive letters (`C:file`), backslashes (`\`), paths > 260 chars, or entries outside `manifest.json`, `quiz.json`, and `assets/{images,audio,videos}/`. Arbitrary files inside the ZIP are extracted into `assets_base64`.
  4. **Loose Version Check in Rust:** `quizx.rs:132` only checks `major != "1"` without validating `major.minor` format or `minimumViewerVersion`.
- **Impact:** Opening a `.quizx` file via Tauri desktop bypasses Zod schema validation, MIME/asset rules, and strict directory allowlisting; legitimate Studio-exported `.quizx` packages are rejected by Rust due to `formatName` mismatch.
- **Recommended Solution:**
  1. Align `quizx.rs` with [`manifest.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/manifest.ts) (`format: "quizora-quizx"`, `checksum`, `major.minor` regex).
  2. Harden Rust `is_safe_path` to match TS `isSafePath`: reject `\`, `:`, length > 260, and require exact match on `manifest.json`, `quiz.json`, or `assets/{images,audio,videos}/` prefix.
  3. Run `validateManifest`, `validateQuiz`, and `validateMediaAsset` in `viewer-bridge.ts` on `open_quizx_file` responses (or implement strict typed Rust `Deserialize` structs).
- **Dependencies:** Shared `.quizx` contract tests between TS and Rust.
- **Validation Approach:** Cross-runtime test suite opening Studio-exported `.quizx` files and malformed/traversal test archives in both `readQuizxPackage` and `open_quizx_package`.

---

### SEC-04: Missing Magic-Byte Inspection & Actual-vs-Declared Asset Size Verification

- **Severity:** **High**
- **Evidence:**
  - [`packages/quiz-schema/src/validation.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quiz-schema/src/validation.ts) — `validateMediaAsset` (lines 132–162)
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts) — lines 263–318
  - [`apps/studio/src/services/media-service.ts`](file:///c:/Users/gulnar/Downloads/Quizora/apps/studio/src/services/media-service.ts) — `validateMediaFile` (lines 49–68)
  - [`apps/viewer/src/screens/GameplayScreen.tsx`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/screens/GameplayScreen.tsx) (line 53), [`QuizPreviewPanel.tsx`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/screens/QuizPreviewPanel.tsx) (line 26)
- **Description:**
  1. Media validation trusts the declared `mimeType` / `file.type` string without inspecting file magic bytes (e.g., PNG `89 50 4E 47`, JPEG `FF D8 FF`, MP4 `ftyp`, etc.).
  2. `readQuizxPackage` checks `asset.sizeBytes` from `quiz.json` metadata (line 264) but never checks whether the extracted `Uint8Array.byteLength` matches `asset.sizeBytes` or respects per-type limits (`10 MB` image, `50 MB` audio, `200 MB` video).
  3. Unreferenced files under `assets/` are still extracted into `pkg.assets` in memory, while missing referenced assets (`MISSING_ASSET`, line 313) only produce a warning.
- **Impact:** A malicious `.quizx` can disguise arbitrary binary/HTML/SVG payloads under an allowed `mimeType` or bypass per-type size limits by falsifying `sizeBytes` in `quiz.json`.
- **Recommended Solution:**
  - Add a magic-byte signature verifier in `@quizora/quiz-schema` (or `quizx-core`) and `media-service.ts` matching `mimeType` to actual header bytes.
  - Verify `data.byteLength === asset.sizeBytes` and `data.byteLength <= maxSizeForType(asset.type)` during extraction.
  - Skip/reject archive entries under `assets/` that are not declared in `quiz.mediaAssets`.
- **Dependencies:** None (pure TS/Rust header checks).
- **Validation Approach:** Unit tests with mismatched MIME/magic-byte payloads (e.g., HTML bytes labeled `image/png`) and falsified `sizeBytes`.

---

### SEC-05: Optional/Skippable Integrity Checksums and Duplicate ZIP Entry Handling

- **Severity:** **High**
- **Evidence:**
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts) — `computeSha256Hex` (lines 20–29), checksum check (lines 210–228)
  - [`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs) — checksum check (lines 141–151), `asset_map.insert` (line 111)
- **Description:**
  1. `manifest.checksum` is optional in both `ManifestSchema` and `quizx.rs`. In `package-io.ts:210`, omitting `checksum` passes silently without even a warning.
  2. In `package-io.ts:21–22`, if `globalThis.crypto?.subtle?.digest` is unavailable (e.g., Studio/Viewer served over plain HTTP in a non-localhost browser context), `computeSha256Hex` returns `undefined`, and line 213 (`if (computed && computed !== manifest.checksum)`) **silently skips integrity verification**.
  3. Neither TS nor Rust checks for duplicate entry paths in the ZIP central directory; `JSZip` and `HashMap::insert` silently overwrite earlier entries, and media assets have no integrity checksums.
- **Impact:** Tampered packages can strip `checksum` (or exploit non-secure browser contexts) to bypass integrity checks; duplicate ZIP entries can cause validation-vs-extraction discrepancies.
- **Recommended Solution:**
  - Reject duplicate entry names during ZIP directory scanning in both TS and Rust.
  - Fail closed if `manifest.checksum` is present and `crypto.subtle` is unavailable (or use a pure-JS SHA-256 fallback). Emit a clear warning or require `checksum` for v1.x packages, and consider per-asset SHA-256 hashes in `MediaAssetSchema`.
- **Dependencies:** Optional pure-JS SHA-256 fallback (e.g., `@noble/hashes`) if non-HTTPS browser deployment is supported.
- **Validation Approach:** Test `readQuizxPackage` with `crypto.subtle` undefined and with duplicate ZIP entry names; verify both fail closed.

---

### SEC-06: External Network Requests (Google Fonts) & Missing CSP in Studio

- **Severity:** **High**
- **Evidence:**
  - [`apps/studio/index.html`](file:///c:/Users/gulnar/Downloads/Quizora/apps/studio/index.html) (lines 10–15: `https://fonts.googleapis.com`, `https://fonts.gstatic.com`)
  - [`apps/viewer/index.html`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/index.html) (no `<meta http-equiv="Content-Security-Policy">`)
- **Description:**
  `apps/studio/index.html` automatically connects to `fonts.googleapis.com` and `fonts.gstatic.com` on startup, contradicting [`docs/SECURITY.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/SECURITY.md) ("Zero hidden telemetry or automatic network transmission") and leaking educator IP addresses and browser metadata to Google. Neither `apps/studio/index.html` nor `apps/viewer/index.html` defines a Content Security Policy `<meta>` tag for browser deployments.
- **Impact:** Privacy violation (unconsented third-party network transmission), offline breakage in Studio, and lack of browser-layer CSP defense-in-depth.
- **Recommended Solution:**
  - Bundle `Inter` font files locally (e.g., `@fontsource/inter` or `public/fonts/`) and remove all external `<link>` tags from `apps/studio/index.html`.
  - Add a strict `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self'; connect-src 'self';">` to both `apps/studio/index.html` and `apps/viewer/index.html` (or configure equivalent HTTP response headers).
- **Dependencies:** Local font assets (`@fontsource/inter`).
- **Validation Approach:** Run Playwright E2E with network request interception asserting zero external requests (`!url.startsWith('http://localhost')`).

---

### SEC-07: CSV Formula Injection in Session Results Export

- **Severity:** **Medium**
- **Evidence:**
  - [`packages/game-core/src/results.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/game-core/src/results.ts) — `resultsToCSV` (lines 78–90)
- **Description:**
  `resultsToCSV` quotes participant names (`"${r.participant.name.replace(/"/g, '""')}"`) but does not neutralize leading spreadsheet formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`).
- **Impact:** A student entering a formula-prefixed name during a classroom session can trigger formula/DDE execution when the educator opens the exported CSV in Excel or LibreOffice Calc.
- **Recommended Solution:**
  Sanitize string cells in `resultsToCSV` by prefixing a single quote (`'`) whenever the trimmed/raw value starts with `=`, `+`, `-`, `@`, `\t`, or `\r` before CSV quoting.
- **Dependencies:** None.
- **Validation Approach:** Unit test `resultsToCSV` with participant names starting with `=`, `+`, `-`, `@`, `\t`, `\r` and verify neutralization.

---

### SEC-08: Unsanitized Auto-Write to Downloads in `export_csv_file`

- **Severity:** **Medium**
- **Evidence:**
  - [`apps/viewer/src-tauri/src/commands.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/commands.rs) — `export_csv_file` (lines 258–277)
- **Description:**
  `export_csv_file` sanitizes `defaultName` character-by-character (allowing `.`, `-`, `_`) and writes directly to `downloads_dir.join(&safe_name)` via `std::fs::write` without a save-file dialog, `.csv` extension enforcement, or collision check. A `defaultName` of `".."` or `".config"` is not blocked by character filtering, and repeated exports silently overwrite existing files in `Downloads`.
- **Impact:** Silent file overwrite in the user's `Downloads` folder or unexpected dotfile creation.
- **Recommended Solution:**
  Use `tauri_plugin_dialog` `save` dialog so the user explicitly chooses the destination, or strip leading dots, enforce `.csv` extension, reject `.` / `..`, and append a numeric suffix if the file already exists.
- **Dependencies:** `tauri-plugin-dialog` (already installed).
- **Validation Approach:** Rust unit test for `export_csv_file` filename sanitization and non-overwrite behavior.

---

### SEC-09: Plaintext Student PII Storage & Missing Bulk Data Purge Controls

- **Severity:** **Medium**
- **Evidence:**
  - [`apps/viewer/src-tauri/src/db.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/db.rs) — `sessions`, `session_participants`, `question_results`
  - [`apps/viewer/src/services/viewer-bridge.ts`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/services/viewer-bridge.ts) — `RECENT_KEY`, `SESSIONS_KEY` (lines 35–36, 73, 255)
  - [`apps/studio/src/services/database.ts`](file:///c:/Users/gulnar/Downloads/Quizora/apps/studio/src/services/database.ts) — `QuizoraStudio` IndexedDB
- **Description:**
  Participant names, scores, response times, and answers are stored unencrypted in SQLite (`quizora.db`) and browser `localStorage` (`quizora_viewer_sessions`), and full local file paths (`filePath`) are persisted in `localStorage` (`quizora_viewer_recent_quizzes`). Neither Studio (`SettingsPage.tsx`) nor Viewer (`SessionHistoryScreen.tsx`) provides a "Clear All Local Data" / retention control for shared classroom devices.
- **Impact:** On shared school computers, subsequent users can view prior students' names, performance, and filesystem paths.
- **Recommended Solution:**
  Add a "Clear All History & Recent Files" action in Viewer (wiping SQLite tables and `localStorage` keys) and a "Clear Local Workspace" option in Studio Settings. Avoid persisting full `filePath` in browser `localStorage` when running outside Tauri.
- **Dependencies:** UI controls in `SettingsPage.tsx` and `SessionHistoryScreen.tsx`.
- **Validation Approach:** UI/E2E test verifying all SQLite rows, `localStorage` keys, and IndexedDB stores are cleared upon user action.

---

### SEC-10: Tauri CSP Permits `'unsafe-inline'` Styles

- **Severity:** **Medium**
- **Evidence:**
  - [`apps/viewer/src-tauri/tauri.conf.json`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/tauri.conf.json) (line 26: `style-src 'self' 'unsafe-inline'`)
- **Description:**
  While `script-src 'self'` blocks inline JavaScript execution, `style-src 'self' 'unsafe-inline'` weakens defense-in-depth against CSS injection.
- **Impact:** Reduced CSP hardening in the desktop WebView.
- **Recommended Solution:**
  Audit inline `style={{ ... }}` attributes in Viewer (e.g., `QuizPreviewPanel.tsx:51`) or use CSS classes/nonces so `'unsafe-inline'` can be removed from `style-src` in production builds.
- **Dependencies:** Refactoring dynamic inline styles in Viewer components to CSS modules/variables.
- **Validation Approach:** Build Viewer with `style-src 'self'` and verify zero CSP violations in WebView devtools.

---

### SEC-11: Unbounded String & Question Array Sizes in `QuizSchema` (DOM/UI DoS)

- **Severity:** **Low**
- **Evidence:**
  - [`packages/quiz-schema/src/quiz.schema.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quiz-schema/src/quiz.schema.ts) (lines 32, 55, 61, 111)
- **Description:**
  `QuizSchema` enforces `.min(1)` on text fields and `questions` array length, but sets no `.max()` bounds. A valid 10 MB `quiz.json` could contain tens of thousands of questions or multi-megabyte strings.
- **Impact:** Browser/WebView UI freeze or memory spike when rendering or indexing an oversized quiz.
- **Recommended Solution:**
  Add reasonable `.max()` bounds in `QuizSchema` (e.g., `title` max 300 chars, `text` max 5,000 chars, `questions` max 500 items).
- **Dependencies:** None.
- **Validation Approach:** Schema unit test verifying oversized strings/arrays are rejected.

---

### SEC-12: XSS / HTML Injection Posture in Quiz Content (Verified Safe)

- **Severity:** **Low (Informational / Verified)**
- **Evidence:**
  - Repository-wide search across `apps/studio/src`, `apps/viewer/src`, and `packages/` found **0** uses of `dangerouslySetInnerHTML`, `innerHTML`, `eval()`, `new Function()`, or `document.write()`.
  - [`apps/viewer/src/screens/GameplayScreen.tsx`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/screens/GameplayScreen.tsx), [`QuizPreviewPanel.tsx`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/screens/QuizPreviewPanel.tsx), [`ImportPreviewModal.tsx`](file:///c:/Users/gulnar/Downloads/Quizora/apps/studio/src/components/quiz/ImportPreviewModal.tsx)
- **Description:**
  All untrusted quiz strings (`title`, `description`, `author`, `question.text`, `explanation`, `options[].text`) are rendered through React JSX text nodes, which escape HTML characters by default.
- **Impact:** No XSS vector via quiz JSON content currently exists.
- **Recommended Solution:**
  Maintain this invariant via an ESLint rule (`react/no-danger`) so future contributors cannot introduce `dangerouslySetInnerHTML` without explicit review.
- **Dependencies:** `eslint-plugin-react` rule configuration.
- **Validation Approach:** CI lint check failing on any `dangerouslySetInnerHTML` or `innerHTML` usage.

---

## 4. Prioritized Remediation Roadmap

1. **P0 (Immediate — Before Release):**
   - **SEC-01:** Implement streaming bounded decompression in `quizx.rs` and `quizx-core`; check file size before reading.
   - **SEC-02:** Remove `"allow": ["**"]` in `tauri.conf.json`, add Tauri v2 `capabilities/default.json`, and restrict `open_quizx_file`.
   - **SEC-03:** Unify `format` / `checksum` field names and enforce Zod schema + strict path allowlisting on Tauri-opened packages.
2. **P1 (High Priority):**
   - **SEC-04:** Add magic-byte MIME verification and actual-vs-declared byte size checks.
   - **SEC-05:** Reject duplicate ZIP entries and fail closed on checksum verification.
   - **SEC-06:** Self-host `Inter` font in Studio and add CSP `<meta>` tags to both `index.html` files.
3. **P2 (Medium / Hardening):**
   - **SEC-07 & SEC-08:** Neutralize CSV formula prefixes and use a save dialog / safe unique naming in `export_csv_file`.
   - **SEC-09, SEC-10, SEC-11, SEC-12:** Add bulk data purge controls, tighten Tauri `style-src`, add `QuizSchema` `.max()` bounds, and enforce `react/no-danger` in ESLint.
