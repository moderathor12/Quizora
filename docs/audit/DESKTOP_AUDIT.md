# Quizora Desktop & Rust Engineering Audit (`apps/viewer`)

**Auditor:** AGENT 06 — Desktop & Rust Engineering  
**Scope:** `apps/viewer`, Tauri 2 configuration (`tauri.conf.json`, `Cargo.toml`, capabilities), Rust backend (`src-tauri/src/*`), `.quizx` file opening & association, drag-and-drop, CLI/startup arguments, SQLite integration, Windows NSIS/WiX/WebView2 installer configuration, offline behavior, and Windows 10/11 64-bit school PC compatibility.  
**Audit Date:** 2026-12-08

---

## 1. Executive Summary

Quizora Viewer is designed as an offline-first Windows desktop quiz player built on **Tauri 2**, **React 18 + TypeScript + Vite**, **Rust**, and **bundled SQLite (`rusqlite`)**. The core offline architecture is sound in intent: `rusqlite` uses the `bundled` feature (zero external DLLs), CSS avoids external font CDNs (falling back cleanly to Windows `Segoe UI`), and the frontend TypeScript suite typechecks and passes its unit tests.

However, **the desktop/Tauri 2 layer currently has release-blocking gaps** that prevent a working production Windows build and break key classroom workflows:

1. **No Tauri 2 `capabilities` configuration** exists in `apps/viewer/src-tauri`, which blocks plugin IPC (`dialog`, `fs`) under Tauri 2's ACL model.
2. **`Cargo.toml` declares a `[lib]` target (`quizora_viewer_lib`) without `src/lib.rs`**, which causes Cargo/Tauri builds to fail.
3. **`tauri.conf.json` `devUrl` (`5173`) mismatches Vite's `strictPort` (`1420`)**, breaking `tauri dev`.
4. **Windows installer configuration lacks offline WebView2 bundling and non-admin (`currentUser`) NSIS options**, creating high failure risk on air-gapped or locked-down school PCs.
5. **Drag-and-drop uses DOM `DataTransfer` instead of Tauri's native drag-drop event**, and **`.quizx` loading uses full-file Base64 JSON IPC**, causing memory amplification (3x–4x) on media-heavy quizzes.
6. **SQLite `get_session_detail` returns stubbed zeros** (`accuracyPercent: 0`, `answers: []`) and **`save_game_session` lacks transactions**, causing data loss/corruption risks and broken Session History accuracy displays.

---

## 2. Verification Status: Verified vs. Theoretical Compatibility

Per audit rules, all compatibility claims are strictly separated into what was **directly verified** in this environment versus what is **theoretical** (inspected in code/config only, because `rustc`, `cargo`, and `pnpm` were not installed in the audit environment).

### 2.1 Directly Verified in Environment

| Check                       | Command / Evidence                                  | Result                                                                              |
| :-------------------------- | :-------------------------------------------------- | :---------------------------------------------------------------------------------- |
| Viewer TypeScript typecheck | `cd apps\viewer; npx tsc --noEmit`                  | **Passed** (exit code 0, no errors)                                                 |
| Viewer unit/roundtrip tests | `cd apps\viewer; npx vitest run --reporter=verbose` | **Passed** (`src/viewer.test.tsx`: 2/2 tests passed in jsdom browser fallback mode) |
| Tauri asset presence        | `Get-Item "apps\viewer\src-tauri\icons\*"`          | **Present** (`32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.icns`, `icon.ico`) |
| Offline CSS/HTML check      | `apps/viewer/index.html`, `src/styles/tokens.css`   | **Verified offline-safe** (no external `<script>`, `<link>`, or `@import` CDN URLs) |
| Rust toolchain availability | `rustc --version; cargo --version`                  | **Not installed** in audit environment (`CommandNotFoundException`)                 |

### 2.2 Theoretical Compatibility (Code & Config Inspection Only — Unverified by Local Build/Runtime)

- **Rust compilation & `cargo test`:** Cannot be verified locally without `rustc`/`cargo`; inspection indicates `Cargo.toml` `[lib]` without `src/lib.rs` will fail compilation.
- **Tauri 2 desktop runtime & IPC:** `vitest` runs in `jsdom` where `isTauriEnvironment()` (`'__TAURI_INTERNALS__' in window`) is `false`, so **none** of the Rust commands (`open_quizx_file`, `get_startup_file`, `save_game_session`, `list_session_history`, `get_session_detail`, `delete_session`, `export_csv_file`) or Tauri plugins (`dialog`, `fs`, `shell`) have been executed or tested at runtime.
- **Windows 10/11 64-bit NSIS/MSI installer & WebView2:** Only configured via `.github/workflows/build-viewer.yml` (`--bundles nsis,msi`) and `tauri.conf.json`; no actual `.exe`/`.msi` artifact was built or tested on Windows 10/11 school hardware.

---

## 3. Detailed Audit Findings

### [DESK-01] Missing Tauri 2 Capabilities Configuration (ACL)

- **Severity:** Critical
- **Evidence:**
  - `apps/viewer/src-tauri/` directory listing (no `capabilities/` folder exists).
  - `apps/viewer/src-tauri/tauri.conf.json:29-38` (`plugins` config for `dialog`, `shell`, `fs`, with no `app.security.capabilities`).
  - `apps/viewer/src/services/viewer-bridge.ts:2,159` (`openDialog` from `@tauri-apps/plugin-dialog`).
- **Description:** Tauri 2 enforces capability-based Access Control Lists (ACLs). Unlike Tauri 1's `allowlist`, Tauri 2 denies all plugin commands and core permissions unless explicitly granted to a window label (e.g., `main`) via a capability file such as `src-tauri/capabilities/default.json` (or inline in `tauri.conf.json`).
- **Impact:** In a compiled Tauri 2 desktop build, calling `openDialog()` ("Open Quiz File") and other plugin APIs will fail with a Tauri ACL permission error, rendering the primary file-opening flow unusable.
- **Recommended Solution:** Create `apps/viewer/src-tauri/capabilities/default.json` targeting `windows: ["main"]` with minimal required permissions: `core:default`, `dialog:allow-open`, `dialog:allow-save` (if using native save dialog for CSV), and `core:webview:allow-internal-toggle-devtools` (dev only). Remove unused `fs:allow-**` and `shell` permissions.
- **Dependencies:** None.
- **Validation Approach:** Build and run `tauri dev` / `tauri build` on Windows; click "Open Quiz File" and verify the native Windows file picker opens without ACL errors in DevTools console.

---

### [DESK-02] `Cargo.toml` Declares `[lib]` Target Without `src/lib.rs`

- **Severity:** Critical
- **Evidence:**
  - `apps/viewer/src-tauri/Cargo.toml:8-10` (`[lib] name = "quizora_viewer_lib"`, `crate-type = ["staticlib", "cdylib", "rlib"]`).
  - `apps/viewer/src-tauri/src/` (contains only `commands.rs`, `db.rs`, `main.rs`, `quizx.rs`; `src/lib.rs` does not exist).
  - `apps/viewer/src-tauri/src/commands.rs:3` (unused import `tauri::Manager`).
- **Description:** `Cargo.toml` specifies a `[lib]` target whose default source path is `src/lib.rs`, but `src/lib.rs` is missing and all application setup lives in `src/main.rs`. Additionally, `.github/workflows/ci.yml:37` runs `cargo test --no-default-features || cargo check`, which masks errors if `cargo test` fails on the missing lib target or feature flags.
- **Impact:** `cargo build`, `cargo test`, and `tauri build` (in `.github/workflows/build-viewer.yml:25`) will fail to compile `quizora-viewer`.
- **Recommended Solution:** Either remove the `[lib]` section from `Cargo.toml` (if mobile/cdylib targets are not needed for Windows desktop) or move `run()` into `src/lib.rs` and call `quizora_viewer_lib::run()` from `src/main.rs` (standard Tauri 2 template). Remove the unused `Manager` import in `commands.rs:3` and remove `|| cargo check` from `ci.yml` so Rust build failures fail CI.
- **Dependencies:** Rust toolchain (`rustc`/`cargo`) on Windows.
- **Validation Approach:** Run `cargo check` and `cargo test` in `apps/viewer/src-tauri` and confirm exit code 0 with zero warnings.

---

### [DESK-03] `tauri.conf.json` `devUrl` Port Mismatch (`5173` vs `1420`)

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src-tauri/tauri.conf.json:7-8` (`"devUrl": "http://localhost:5173"`, `"beforeDevCommand": "pnpm dev"`).
  - `apps/viewer/package.json:8` (`"dev": "vite --port 1420"`).
  - `apps/viewer/vite.config.ts:7-10` (`server: { port: 1420, strictPort: true }`).
- **Description:** Tauri's `devUrl` points to port `5173` (Vite's default), while `package.json` and `vite.config.ts` force Vite onto port `1420` with `strictPort: true`.
- **Impact:** Running `pnpm --filter @quizora/viewer tauri dev` starts Vite on `1420` while Tauri waits for `5173`, causing local desktop development to hang or display a connection error in WebView2.
- **Recommended Solution:** Update `apps/viewer/src-tauri/tauri.conf.json:7` to `"devUrl": "http://localhost:1420"`.
- **Dependencies:** None.
- **Validation Approach:** Run `pnpm --filter @quizora/viewer tauri dev` and verify the Tauri window loads the Vite dev server immediately.

---

### [DESK-04] Drag-and-Drop Uses DOM `DataTransfer` Instead of Tauri Native Drag-Drop

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src/services/drag-drop.ts:19-30` (`window.addEventListener('drop', onDropEvt)` reading `e.dataTransfer?.files[0]` and `file.arrayBuffer()`).
  - `apps/viewer/src/app/App.tsx:20-35` (passes `handleDrop` calling `openQuizxFromBuffer(buf, fileName)`).
  - `apps/viewer/src/services/viewer-bridge.ts:142-155` (`recordRecentQuiz(result.package.quiz, fileName)`).
  - `apps/viewer/src/screens/HomeScreen.tsx:106-115` (Recent list "Open" button calls `openQuizxByPath(entry.filePath)`).
- **Description:**
  1. In Tauri 2 on Windows (WebView2), native window drag-and-drop is enabled by default (`dragDropEnabled: true`), which intercepts OS file drops via Tauri's `DragDropEvent` (`getCurrentWebview().onDragDropEvent(...)`) and prevents or empties DOM `DataTransfer.files`.
  2. Even if DOM drop fires, `drag-drop.ts` reads the file into JS via `file.arrayBuffer()` and only receives `file.name` (no full filesystem path). `recordRecentQuiz` then stores `file.name` as `filePath`, so clicking "Open" in Recent Quizzes later fails because `openQuizxByPath("quiz.quizx")` cannot locate the file on disk.
- **Impact:** Drag-and-drop `.quizx` opening is broken or unreliable in the desktop app, and Recent Quizzes entries created via drag-and-drop cannot be reopened.
- **Recommended Solution:** When `isTauriEnvironment()` is true, subscribe to `@tauri-apps/api/webview` `getCurrentWebview().onDragDropEvent(...)` (`enter`, `over`, `drop`, `leave`) and pass the dropped `paths[0]` (filtering `.quizx` case-insensitively) to `openQuizxByPath(path)`. Keep DOM `DataTransfer` only as the browser fallback.
- **Dependencies:** [DESK-01] (capabilities).
- **Validation Approach:** Drag a `.quizx` file from Windows Explorer onto the Viewer window; verify it opens via Rust `open_quizx_file`, records the full path in Recent Quizzes, and reopens cleanly from Recent Quizzes.

---

### [DESK-05] Startup CLI Argument & File Association Limitations

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src-tauri/src/main.rs:27-33` (`std::env::args().nth(1)` with `arg.ends_with(".quizx") && std::path::Path::new(&arg).exists()`).
  - `apps/viewer/src/app/App.tsx:38-44` (`checkStartupQuizxFile()`).
  - `apps/viewer/src-tauri/src/commands.rs:12-14` (`state.startup_file.lock().unwrap().clone()`).
  - `apps/viewer/src-tauri/tauri.conf.json:50-57` (`fileAssociations`).
- **Description:**
  1. `arg.ends_with(".quizx")` is case-sensitive and rejects `.QUIZX` or `.Quizx` files.
  2. No `tauri-plugin-single-instance` is registered: if a teacher double-clicks a second `.quizx` file while Viewer is already open, Windows spawns a second Viewer process, opening a second SQLite connection to `quizora.db` and creating competing windows.
  3. `App.tsx:39-43` does not set `isLoading(true)` or `setLoadError(...)` if `openQuizxByPath(path)` fails on a corrupted startup file—errors fail silently.
  4. `commands.rs:13` uses `.unwrap()` on the mutex lock instead of `.map_err(...)` / `.ok()`.
- **Impact:** Double-clicking `.quizx` files with uppercase extensions fails silently; double-clicking while Viewer is open spawns duplicate processes; corrupted startup files show no error message.
- **Recommended Solution:**
  - Use case-insensitive extension check (`Path::new(&arg).extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("quizx")) == Some(true)`).
  - Add `tauri-plugin-single-instance` to `Cargo.toml` and `main.rs`, emitting a `open-quizx-path` Tauri event to the existing window when a second instance is launched with a file arg.
  - Handle loading/error state in `App.tsx` for startup files.
- **Dependencies:** [DESK-01], [DESK-02].
- **Validation Approach:** Double-click `.quizx` and `.QUIZX` files in Windows Explorer both cold and while Viewer is already running; verify single window reuse and error banner on corrupted files.

---

### [DESK-06] Windows Installer Not Configured for Offline & Non-Admin School PCs

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src-tauri/tauri.conf.json:40-57` (`bundle` has `"targets": "all"` and `fileAssociations`, but **no** `bundle.windows` configuration).
  - `.github/workflows/build-viewer.yml:31` (`args: '--bundles nsis,msi'`).
- **Description:**
  1. **WebView2 offline risk:** Without `bundle.windows.webviewInstallMode`, Tauri 2 defaults to `downloadBootstrapper`, which requires an internet connection during installation if Microsoft Edge WebView2 Runtime is missing (common on older Windows 10 builds or freshly imaged school lab PCs).
  2. **Admin privilege risk:** MSI (`wix`) and default per-machine NSIS (`installMode: "perMachine"`) require UAC Administrator elevation. Teachers on locked-down school PCs often lack admin rights.
  3. **Portable option:** No portable `.exe` or `offlineInstaller` / `embedBootstrapper` mode is configured.
  4. **Target scope:** `"targets": "all"` in `tauri.conf.json:42` is overridden in CI by `--bundles nsis,msi`, but local `tauri build` on Windows would attempt all configured bundlers.
- **Impact:** Installers may fail completely on offline Windows 10 school PCs lacking WebView2, or be blocked by UAC on non-admin teacher accounts.
- **Recommended Solution:** Add `bundle.windows` in `tauri.conf.json`:
  - Set `"webviewInstallMode": { "type": "embedBootstrapper" }` (or `"offlineInstaller"` / `"fixedRuntime"` if fully air-gapped Windows 10 support is required, trading ~130–180 MB installer size for zero-internet guarantee).
  - Set `"nsis": { "installMode": "both" }` (or `"currentUser"`) so teachers without admin rights can install per-user while IT admins can still deploy machine-wide.
  - Set `"targets": ["nsis", "msi"]` explicitly if Windows-only.
- **Dependencies:** Windows CI runner (`build-viewer.yml`).
- **Validation Approach:** Test installer on a clean Windows 10 64-bit VM with network disabled and a non-admin standard user account.

---

### [DESK-07] SQLite Persistence: Non-Atomic Saves, PK Collision Risk, and Stubbed `get_session_detail`

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src-tauri/src/db.rs:24-44` (`session_participants.id TEXT PRIMARY KEY NOT NULL`).
  - `apps/viewer/src-tauri/src/commands.rs:65-97` (`save_game_session` runs separate `db.execute` statements without a transaction).
  - `apps/viewer/src-tauri/src/commands.rs:158-244` (`get_session_detail` hardcodes `rank: 0`, `correctAnswers: 0`, `incorrectAnswers: 0`, `accuracyPercent: 0`, `answers: []`, `totalQuestions: 0`).
  - `apps/viewer/src/services/viewer-bridge.ts:258-274` (`listStoredSessions` loops over summaries calling `get_session_detail` per session).
  - `apps/viewer/src/screens/SessionHistoryScreen.tsx:98` (displays `{pr.accuracyPercent}% accuracy`).
- **Description:**
  1. `save_game_session` executes multiple `INSERT`s outside a SQLite `Transaction`. A partial failure leaves orphaned/incomplete rows.
  2. `session_participants` uses `id` alone as `PRIMARY KEY` instead of `(session_id, id)` or a unique per-session row ID. Reusing participant IDs across sessions causes `INSERT OR REPLACE` to overwrite/delete rows from other sessions.
  3. `get_session_detail` returns hardcoded `0` for `accuracyPercent`, `correctAnswers`, `incorrectAnswers`, `rank`, `totalQuestions`, and `[]` for `answers`. Consequently, Session History always shows `0% accuracy` in the desktop app, and CSV exports from Session History (`SessionHistoryScreen.tsx:32`) lack per-question answer data.
  4. `listStoredSessions` performs an N+1 IPC round-trip (up to 51 `invoke` calls on screen open).
- **Impact:** Session History accuracy metrics and CSV exports from history are broken on desktop; partial saves or participant ID reuse can corrupt local history.
- **Recommended Solution:**
  - Wrap `save_game_session` in `db.unchecked_transaction()` / `conn.transaction()`.
  - Compute `correctAnswers`, `incorrectAnswers`, `accuracyPercent`, `rank`, `totalQuestions`, and populate `answers` per participant inside `get_session_detail` (or store `total_questions` on `sessions`).
  - Fetch session summaries without eagerly loading all 50 `get_session_detail` payloads until a user expands or exports a session.
- **Dependencies:** [DESK-02].
- **Validation Approach:** Add Rust integration tests in `db.rs` / `commands.rs` verifying transactional rollback, `save_game_session` -> `get_session_detail` roundtrip accuracy, and multi-session participant isolation.

---

### [DESK-08] High Memory Amplification in `.quizx` IPC & Untrusted ZIP `entry.size()` Allocation

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src-tauri/src/quizx.rs:46,88-95,156-159` (`std::fs::read`, `entry.size()`, `read_to_end`, `assets_base64`).
  - `apps/viewer/src/services/viewer-bridge.ts:91-107` (`base64ToUint8Array` via `atob`).
  - `apps/viewer/src/screens/GameplayScreen.tsx:53` (`new Blob([bytes.slice().buffer])`).
- **Description:**
  1. Opening a `.quizx` file in Rust reads the entire ZIP into `Vec<u8>`, decompresses all entries into `HashMap<String, Vec<u8>>`, Base64-encodes every asset (+33% size), serializes a massive JSON IPC payload to WebView2, decodes Base64 via `atob` into `Uint8Array`, and copies into `Blob`s. A 300 MB `.quizx` video/image quiz can spike RAM usage past 1.2–1.5 GB.
  2. `quizx.rs:88-95` checks `entry.size()` (an untrusted ZIP header field that can be forged as `0`) before calling `entry.read_to_end(&mut data)` without `io::Read::take()`. A crafted ZIP bomb with a spoofed header can bypass the 1 GB limit and trigger an OOM abort (`panic = "abort"` in `Cargo.toml:42`).
- **Impact:** Risk of OOM crashes on 4 GB / 8 GB Windows 10 school PCs when opening large media quizzes or malformed archives.
- **Recommended Solution:**
  - Enforce decompression limits using `entry.take(remaining_bytes + 1)` rather than trusting `entry.size()`.
  - Stream/serve `.quizx` assets via a **Tauri custom URI scheme protocol** (e.g., `quizx-asset://localhost/<session>/<path>`) or extract media to a scoped temp cache directory and use `convertFileSrc()`, avoiding Base64 JSON IPC completely.
- **Dependencies:** [DESK-01], [DESK-02], CSP update in `tauri.conf.json` if using custom protocol.
- **Validation Approach:** Test opening a 200 MB+ `.quizx` package with video/images on a memory-constrained Windows VM and monitor WebView2 + Rust RSS; add a Rust unit test for a spoofed-size ZIP entry.

---

### [DESK-09] `quizx.rs` Path Normalization & Validation Diverges from Security Spec

- **Severity:** Medium
- **Evidence:**
  - `apps/viewer/src-tauri/src/quizx.rs:21-37, 97-113` (`is_safe_path`, `match raw_name.as_str()`).
  - `docs/SECURITY.md:13` ("rejects `..`, leading `/`, Windows drive letters, backslashes escaping root, and any entry outside `manifest.json`, `quiz.json`, or `assets/{images,audio,videos}/`").
- **Description:**
  - `quizx.rs` does not reject or normalize `\` (backslashes) in ZIP entry names, nor does it reject entries outside `manifest.json`, `quiz.json`, `assets/{images,audio,videos}/`.
  - `quizx.rs` parses `quiz.json` only as untyped `serde_json::Value`, skipping structural validation (unlike `@quizora/quiz-schema` in TS), and silently overwrites duplicate ZIP entry names in `asset_map.insert(...)`.
- **Impact:** Inconsistent behavior between Studio/browser (`@quizora/quizx-core`) and Viewer Rust backend; malformed `quiz.json` can crash React components later instead of failing cleanly at package open.
- **Recommended Solution:** Align `quizx.rs` path checks with `docs/SECURITY.md` (reject `\`, duplicate entries, and unexpected paths) and validate `quiz.json` either via a typed Rust `Serde` struct or by running `QuizSchema.safeParse` in `viewer-bridge.ts` after `open_quizx_file` returns.
- **Dependencies:** None.
- **Validation Approach:** Add Rust unit tests for backslash paths, unexpected root files, and duplicate ZIP entries.

---

### [DESK-10] `export_csv_file` Silently Overwrites Files and Falls Back to `.` (Program Files)

- **Severity:** Medium
- **Evidence:**
  - `apps/viewer/src-tauri/src/commands.rs:259-277` (`app.path().download_dir().unwrap_or_else(|_| std::path::PathBuf::from("."))`, `std::fs::write(&file_path, ...)`).
  - `apps/viewer/src/screens/ResultsScreen.tsx:10-15` and `SessionHistoryScreen.tsx:31-35` (no success toast/path feedback or error handling).
- **Description:** `export_csv_file` writes directly to `Downloads/<safe_name>` without a Save As dialog, collision suffix (`(1)`), or UI notification. If `download_dir()` fails (common with redirected folders in school Active Directory environments), it falls back to `.` (the install directory, e.g., `C:\Program Files\Quizora Viewer`), which fails with Access Denied.
- **Impact:** Teachers receive no confirmation of where the CSV was saved, repeated exports on the same day overwrite earlier class results, and redirected Downloads folders fail.
- **Recommended Solution:** Use `@tauri-apps/plugin-dialog` `save()` so the teacher chooses/confirms the save location, or fall back to `document_dir()` / `home_dir()` instead of `.`, add collision-safe naming, and return/display the saved path in the UI.
- **Dependencies:** [DESK-01].
- **Validation Approach:** Export CSV twice in a row on Windows; verify no silent overwrite and confirm UI displays saved path or native Save dialog.

---

### [DESK-11] Overly Permissive `fs` Scope & Unused `shell` Plugin

- **Severity:** Medium
- **Evidence:**
  - `apps/viewer/src-tauri/tauri.conf.json:31-38` (`"shell": { "open": false }`, `"fs": { "scope": { "allow": ["**"] } }`).
  - `apps/viewer/src-tauri/Cargo.toml:22-23`, `src/main.rs:19-20`.
- **Description:** `tauri-plugin-shell` and `tauri-plugin-fs` are compiled and initialized, with `fs` configured to allow `**` (entire filesystem), even though the frontend never imports `@tauri-apps/plugin-fs` or `@tauri-apps/plugin-shell`.
- **Impact:** Unnecessary binary bloat and an overly broad filesystem scope if capabilities are added carelessly.
- **Recommended Solution:** Remove `tauri-plugin-shell` and `tauri-plugin-fs` from `Cargo.toml`, `main.rs`, and `tauri.conf.json` unless a concrete feature requires them.
- **Dependencies:** [DESK-01], [DESK-02].
- **Validation Approach:** Remove plugins, run `cargo check` and `tsc --noEmit`, and verify all Viewer features work.

---

### [DESK-12] Offline Behavior & School PC Resource Profile (Positive Baseline + Caveats)

- **Severity:** Low (Informational / Verified Baseline)
- **Evidence:**
  - `apps/viewer/src-tauri/Cargo.toml:26,38-43` (`rusqlite` `bundled`; release profile `lto = true`, `opt-level = "s"`, `strip = true`, `panic = "abort"`).
  - `apps/viewer/src/styles/tokens.css:41` (`'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`).
  - `apps/viewer/src-tauri/tauri.conf.json:26` (strict CSP `default-src 'self'`).
- **Description:**
  - **Offline:** Zero external network calls, zero telemetry, bundled SQLite, and system font fallback (`Segoe UI` on Windows 10/11) mean the app operates 100% offline once installed and WebView2 is present.
  - **Resource footprint:** Release Cargo profile optimizes for binary size (`opt-level = "s"`, `lto = true`, `strip = true`). WebView2 typically consumes ~80–150 MB RAM at idle on Windows 10/11, well within 4 GB school PCs—provided [DESK-08] (Base64 IPC memory amplification) is fixed.
- **Recommended Solution:** Keep current release profile and offline font/CSP setup; pair with [DESK-06] (offline WebView2) and [DESK-08] (streaming/custom protocol assets) for full school-lab readiness.

---

## 4. Windows 10/11 64-bit School PC Compatibility Matrix

| Dimension                                    | Status                                      | Classification                      | Notes                                                                                                                  |
| :------------------------------------------- | :------------------------------------------ | :---------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| **Offline Runtime (Post-Install)**           | Ready                                       | **Verified (Config/CSS)**           | No external CDNs/fonts; strict CSP; bundled SQLite.                                                                    |
| **Native Windows Build (`cargo`/`tauri`)**   | **Blocked**                                 | **Theoretical (Code Inspection)**   | Missing `src/lib.rs` for `[lib]` target ([DESK-02]); `rustc`/`cargo` not installed locally.                            |
| **Tauri 2 Plugin IPC (`dialog`)**            | **Blocked**                                 | **Theoretical (Config Inspection)** | Missing `capabilities/*.json` ([DESK-01]).                                                                             |
| **Local Dev (`tauri dev`)**                  | **Broken**                                  | **Verified (Config Inspection)**    | `devUrl` port `5173` vs Vite `1420` ([DESK-03]).                                                                       |
| **Offline School PC Installation**           | **At Risk**                                 | **Theoretical (Config Inspection)** | Missing `bundle.windows.webviewInstallMode` & `nsis.installMode: "currentUser"/"both"` ([DESK-06]).                    |
| **`.quizx` File Association / Double-Click** | **Partial**                                 | **Theoretical (Code Inspection)**   | Configured in `tauri.conf.json`, but case-sensitive `.quizx` check & no single-instance handler ([DESK-05]).           |
| **`.quizx` Drag-and-Drop**                   | **Broken in Tauri**                         | **Theoretical (Code Inspection)**   | Uses DOM `DataTransfer` instead of Tauri `onDragDropEvent` ([DESK-04]).                                                |
| **SQLite Session History**                   | **Partial / Buggy**                         | **Theoretical (Code Inspection)**   | Schema & bundled `rusqlite` are good, but `get_session_detail` returns `0%` accuracy & lacks transactions ([DESK-07]). |
| **RAM Usage (4–8 GB School PCs)**            | **Good for small quizzes; Risky for media** | **Theoretical (Code Inspection)**   | Good release profile, but Base64 IPC causes 3x–4x RAM spikes on large `.quizx` files ([DESK-08]).                      |

---

## 5. Prioritized Remediation Roadmap

1. **Immediate Build & Runtime Blockers (P0):**
   - Fix `Cargo.toml` / `src/lib.rs` and remove unused `Manager` import ([DESK-02]).
   - Add `src-tauri/capabilities/default.json` and remove unused `fs`/`shell` plugins ([DESK-01], [DESK-11]).
   - Fix `devUrl` to `http://localhost:1420` in `tauri.conf.json` ([DESK-03]).
2. **Core Desktop & School PC Readiness (P1):**
   - Configure `bundle.windows` (`webviewInstallMode` + `nsis.installMode: "both"`) ([DESK-06]).
   - Switch drag-and-drop in Tauri to `onDragDropEvent` + `openQuizxByPath` ([DESK-04]).
   - Add `tauri-plugin-single-instance` and case-insensitive `.quizx` startup arg handling ([DESK-05]).
   - Fix SQLite transactions and `get_session_detail` accuracy/answer hydration ([DESK-07]).
3. **Hardening & Large-Media Performance (P2):**
   - Replace Base64 IPC with a custom Tauri protocol or temp-dir asset serving, and enforce `entry.take()` limits in `quizx.rs` ([DESK-08], [DESK-09]).
   - Use native Save dialog or collision-safe Downloads export for CSV ([DESK-10]).
