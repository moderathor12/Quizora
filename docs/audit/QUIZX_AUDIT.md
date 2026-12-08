# `.quizx` Format & Interoperability Audit

**Auditor:** AGENT 07 (`quizx`)  
**Repository:** `c:\Users\gulnar\Downloads\Quizora`  
**Scope:** `docs/QUIZX-SPECIFICATION.md`, `packages/quiz-schema`, `packages/quizx-core`, `apps/viewer/src-tauri/src/quizx.rs`, Studio export (`apps/studio`), and Viewer import (`apps/viewer`).  
**Baseline Test Runs Observed:**

- `npm --prefix packages/quiz-schema test`: **11/11 tests passed** (`src/quiz.schema.test.ts`).
- `npm --prefix packages/quizx-core test`: **5/5 tests passed** (`src/package-io.test.ts`).
- `cargo test --manifest-path apps/viewer/src-tauri/Cargo.toml`: **Not run** (`cargo` not installed in environment).

---

## 1. Executive Summary

The `.quizx` v1.0 format is well-defined in [`docs/QUIZX-SPECIFICATION.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/QUIZX-SPECIFICATION.md) and consistently implemented in [`@quizora/quizx-core`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts) and Studio's export/import pipeline. However, **the Tauri Rust backend in Viewer ([`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs)) implements an incompatible legacy/divergent manifest contract** (`formatName: "quizora-package"` and `quizChecksum` instead of `format: "quizora-quizx"` and `checksum`), skips all JSON schema and media validation, and lacks path-allowlist and ZIP-bomb protections.

As a result, **every `.quizx` package exported by Quizora Studio fails to open via the Tauri Desktop Viewer's native file-open path (`openQuizxByPath` / `pickQuizxFileDialog` / recent files / startup file)**, while browser-buffer opens (`openQuizxFromBuffer` / drag-and-drop) succeed because they use `@quizora/quizx-core`.

---

## 2. Studio vs. Viewer Interoperability Matrix

| Dimension                        | Spec (`docs/QUIZX-SPECIFICATION.md`)                           | Studio / `@quizora/quizx-core` (TS)                                               | Viewer Native (`apps/viewer/src-tauri/src/quizx.rs`)  | Status       |
| :------------------------------- | :------------------------------------------------------------- | :-------------------------------------------------------------------------------- | :---------------------------------------------------- | :----------- |
| **Format key & value**           | `format`: `"quizora-quizx"`                                    | `format`: `"quizora-quizx"`                                                       | `formatName`: `"quizora-package"`                     | **BROKEN**   |
| **Checksum key**                 | `checksum` (opt hex SHA-256 of `quiz.json`)                    | `checksum` (SHA-256 of `quizText`)                                                | `quizChecksum` (SHA-256 of `quiz_data` bytes)         | **BROKEN**   |
| **Version format**               | `"major.minor"` (`"1.0"`)                                      | Regex `/^\d+\.\d+$/`, checks major & minor                                        | Defaults to `"0.0.0"`, checks major `"1"` only        | **DRIFT**    |
| **Minor version mismatch**       | Compatible with `VERSION_WARNING`                              | Emits `VERSION_WARNING`                                                           | Ignored (no warning emitted)                          | **DRIFT**    |
| **`minimumViewerVersion`**       | Required string in `manifest.json`                             | Written as `'1.0.0'`, never checked on read                                       | Ignored                                               | **GAP**      |
| **Manifest schema validation**   | All 14 fields typed in §3                                      | Validated via `ManifestSchema` (Zod)                                              | None (`serde_json::Value` untyped)                    | **GAP**      |
| **Quiz schema validation**       | Canonical `quiz.json`                                          | Validated via `validateQuiz` (Zod)                                                | None (`serde_json::Value` untyped)                    | **GAP**      |
| **Media MIME & size validation** | `assets/{images,audio,videos}/*`                               | `validateMediaAsset` checks metadata only                                         | None                                                  | **GAP**      |
| **Path allowlist**               | `manifest.json`, `quiz.json`, `assets/{images,audio,videos}/*` | Enforced in `isSafePath`                                                          | **Not enforced** (any relative path accepted)         | **SECURITY** |
| **Max path length**              | 260 chars                                                      | Enforced (`<= 260`)                                                               | **Not enforced**                                      | **GAP**      |
| **Executable / HTML rejection**  | Strictly rejected (§5)                                         | Only blocked by prefix; `.html`/`.exe` in `assets/images/` not blocked            | **Not enforced**                                      | **SECURITY** |
| **ZIP bomb / size limits**       | 500 MB zip, 1 GB raw, 1,000 entries, 10 MB JSON                | Checks `string.length` for JSON; buffers entry before checking uncompressed total | Trusts ZIP header `entry.size()` before `read_to_end` | **SECURITY** |
| **Asset path normalization**     | Forward-slash relative `assets/...`                            | `readQuizxPackage` keeps raw ZIP key; `writeQuizxPackage` prepends `assets/`      | Keeps raw ZIP key (backslashes not normalized)        | **DRIFT**    |

---

## 3. Detailed Findings

### QUIZX-01: Manifest `format` vs `formatName` & Value Mismatch (`quizora-quizx` vs `quizora-package`)

- **Evidence:**
  - [`docs/QUIZX-SPECIFICATION.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/QUIZX-SPECIFICATION.md#L25): `format` must be `"quizora-quizx"`.
  - [`packages/quizx-core/src/manifest.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/manifest.ts#L20-L38): `QUIZX_FORMAT_NAME = 'quizora-quizx'`, `ManifestSchema` requires `format: z.literal('quizora-quizx')`.
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts#L360): `writeQuizxPackage` writes `format: QUIZX_FORMAT_NAME`.
  - [`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs#L122-L127): `open_quizx_package` reads `manifest.get("formatName")` and errors if `format_name != "quizora-package"`.
- **Description:** Studio exports `manifest.json` with `"format": "quizora-quizx"`, while the Tauri Rust parser expects `"formatName": "quizora-package"`.
- **Impact:** 100% of `.quizx` packages exported by Studio fail to open in the Tauri Desktop Viewer when opened via native file dialog, recent quizzes, or OS file association (`Invalid format name: ""`).
- **Severity:** **Critical**
- **Recommended Solution:** Update `apps/viewer/src-tauri/src/quizx.rs` to read `manifest.get("format")` and validate against `"quizora-quizx"` per `QUIZX-SPECIFICATION.md`. (Optionally support `"quizora-package"` only via an explicit legacy migration adapter with a deprecation warning if any pre-v1.0 test fixtures exist.)
- **Dependencies:** Desktop/Tauri Viewer (`apps/viewer/src-tauri`), Conformance Test Suite.
- **Validation Approach:** Export a `.quizx` package from Studio (or `writeQuizxPackage`) and open it via `quizx::open_quizx_package` in a Rust integration test; assert `Ok(...)`.

---

### QUIZX-02: Manifest Checksum Key Mismatch (`checksum` vs `quizChecksum`) & Silent WebCrypto Skip

- **Evidence:**
  - [`docs/QUIZX-SPECIFICATION.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/QUIZX-SPECIFICATION.md#L36): `checksum` (optional hex SHA-256 of `quiz.json`).
  - [`packages/quizx-core/src/manifest.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/manifest.ts#L52): `ManifestSchema` defines `checksum: z.string().optional()`.
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts#L20-L29): `computeSha256Hex` returns `undefined` if `globalThis.crypto?.subtle?.digest` is missing; `readQuizxPackage` (lines 210–228) silently skips verification if `computed` is `undefined`.
  - [`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs#L141-L151): looks up `manifest.get("quizChecksum")`, emitting `NO_CHECKSUM` warning when absent.
- **Description:** Rust looks for `quizChecksum` instead of `checksum`, so it never verifies Studio's SHA-256 checksum and always emits `NO_CHECKSUM`. Additionally, in TS, if `crypto.subtle` is unavailable (e.g. non-secure HTTP context), checksum generation and verification silently become no-ops.
- **Impact:** Integrity verification is completely bypassed on Tauri Desktop; tampered `quiz.json` files are accepted with only a `NO_CHECKSUM` warning.
- **Severity:** **Critical**
- **Recommended Solution:**
  1. Update `quizx.rs` to read `manifest.get("checksum")` (matching `QUIZX-SPECIFICATION.md`).
  2. In `package-io.ts`, emit a `CHECKSUM_UNAVAILABLE` warning (or use a pure-JS SHA-256 fallback) if `manifest.checksum` is present but `computeSha256Hex` returns `undefined`.
  3. Enforce `checksum` format in `ManifestSchema` (`z.string().regex(/^[a-f0-9]{64}$/i).optional()`).
- **Dependencies:** `@quizora/quizx-core`, `apps/viewer/src-tauri/src/quizx.rs`.
- **Validation Approach:** Tamper with `quiz.json` inside a valid `.quizx` archive and verify both `readQuizxPackage` (TS) and `open_quizx_package` (Rust) return a checksum mismatch error.

---

### QUIZX-03: Rust Parser & Tauri Bridge Skip `manifest.json`, `quiz.json`, and Media Schema Validation

- **Evidence:**
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts#L158-L279): validates `manifest.json` (`validateManifest`), `quiz.json` (`validateQuiz`), and each `MediaAsset` (`validateMediaAsset`).
  - [`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs#L119-L166): parses `manifest` and `quiz` as untyped `serde_json::Value` with no structural validation.
  - [`apps/viewer/src/services/viewer-bridge.ts`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/services/viewer-bridge.ts#L100-L118): `openQuizxByPath` casts `RustOpenResponse` directly to `QuizxPackage` without calling `validateManifest`, `validateQuiz`, or `validateMediaAsset`.
- **Description:** When opening a `.quizx` file through Tauri, neither Rust nor the TS bridge validates the `manifest.json` or `quiz.json` schemas, question types, or media asset constraints.
- **Impact:** Malformed or corrupted `quiz.json` payloads bypass validation on desktop and cause unhandled runtime exceptions in `game-store.ts` or `GameplayScreen.tsx`.
- **Severity:** **High**
- **Recommended Solution:**
  1. Define typed `Manifest` and `Quiz` structs in Rust (`serde::Deserialize`) or validate `resp.manifest`, `resp.quiz`, and `resp.quiz.mediaAssets` in `viewer-bridge.ts` using `validateManifest`, `validateQuiz`, and `validateMediaAsset` from `@quizora/quizx-core` / `@quizora/quiz-schema` right after `invoke('open_quizx_file')`.
  2. Also verify in `openQuizxByPath` that all `quiz.mediaAssets` exist in `assets` (emitting `MISSING_ASSET` warnings just like `readQuizxPackage`).
- **Dependencies:** `@quizora/quiz-schema`, `@quizora/quizx-core`, `apps/viewer/src/services/viewer-bridge.ts`, `apps/viewer/src-tauri/src/quizx.rs`.
- **Validation Approach:** Open a `.quizx` with an invalid `question.type` or missing `settings` via `openQuizxByPath` and assert `validation.valid === false`.

---

### QUIZX-04: Version Compatibility & `minimumViewerVersion` Handling Divergences

- **Evidence:**
  - [`docs/QUIZX-SPECIFICATION.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/QUIZX-SPECIFICATION.md#L34-L43): `formatVersion` is `"major.minor"`; minor difference must emit `VERSION_WARNING`; `minimumViewerVersion` specifies minimum Viewer version.
  - [`packages/quizx-core/src/manifest.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/manifest.ts#L86-L115): `checkVersionCompatibility(packageVersion, currentVersion)` splits on `.` and compares `pkgMajor` and `pkgMinor`.
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts#L166): passes `options.viewerVersion` as `currentVersion` to `checkVersionCompatibility(manifest.formatVersion, options.viewerVersion)`!
  - [`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs#L129-L138): defaults missing `formatVersion` to `"0.0.0"`, expects `1.x.x` in error text, does not emit `VERSION_WARNING` on minor version mismatch, and ignores `minimumViewerVersion`.
- **Description:**
  1. In `package-io.ts`, `ReadOptions.viewerVersion` (documented as _"Current viewer version"_, e.g. `"0.1.0"` from `Cargo.toml`) is erroneously passed as the _format_ version to `checkVersionCompatibility`. Passing `viewerVersion: "0.1.0"` would reject valid `formatVersion: "1.0"` packages.
  2. Neither TS nor Rust actually checks `manifest.minimumViewerVersion` against the running Viewer version.
  3. Rust does not emit `VERSION_WARNING` when `formatVersion` is `"1.1"` vs `"1.0"`.
- **Impact:** Minor version warnings are silently dropped on desktop; `minimumViewerVersion` is unenforced; `options.viewerVersion` is a footgun in `@quizora/quizx-core`.
- **Severity:** **High**
- **Recommended Solution:**
  1. Separate `formatVersion` check (`QUIZX_FORMAT_VERSION`) from `minimumViewerVersion` semver comparison in `readQuizxPackage` (using `options.viewerVersion` only for `minimumViewerVersion`).
  2. Update `quizx.rs` to parse `major.minor` strictly, reject major != 1, and push `VERSION_WARNING` when `minor != 0`.
  3. Surface `validation.warnings` in [`apps/viewer/src/screens/HomeScreen.tsx`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/screens/HomeScreen.tsx) (currently warnings are ignored).
- **Dependencies:** `@quizora/quizx-core`, `apps/viewer/src-tauri/src/quizx.rs`, `apps/viewer/src/screens/HomeScreen.tsx`.
- **Validation Approach:** Unit test `readQuizxPackage(buf, { viewerVersion: '0.1.0' })` with `formatVersion: '1.0'` and `minimumViewerVersion: '1.0.0'` vs `'2.0.0'`; test `formatVersion: '1.1'` in both TS and Rust for `VERSION_WARNING`.

---

### QUIZX-05: Path Safety, Normalization, and Allowlist Gaps (TS vs Rust vs Spec)

- **Evidence:**
  - [`docs/QUIZX-SPECIFICATION.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/QUIZX-SPECIFICATION.md#L50-L53): Max path length 260; allowed paths `manifest.json`, `quiz.json`, `assets/images/*`, `assets/audio/*`, `assets/videos/*`; executable/HTML payloads strictly rejected.
  - [`packages/quizx-core/src/manifest.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/manifest.ts#L123-L145): `isSafePath` normalizes `\` to `/`, checks `<= 260`, rejects `../`, leading `/`, `:`, and checks `allowedPrefixes`. However, `isSafePath` does **not** reject `\0` null bytes, does **not** reject executable/HTML extensions (e.g. `assets/images/xss.html` or `assets/images/run.exe` passes `isSafePath`), and `readQuizxPackage` stores `assets.set(path, data)` using the **unnormalized** `path` (e.g. `assets\images\map.png` won't match `asset.path` `'assets/images/map.png'`).
  - [`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs#L21-L37): `is_safe_path` does **not** check `MAX_PATH_LENGTH` (260), does **not** check `:` (Windows drive letters on POSIX hosts), does **not** enforce the `manifest.json` / `quiz.json` / `assets/{images,audio,videos}/*` allowlist, and does **not** normalize `\` to `/`.
- **Impact:** Arbitrary files (including `.html`, `.js`, `.exe`) can be included and returned by the Rust parser; Windows-backslash ZIP entries fail asset lookup in Viewer; oversized paths (>260 chars) are accepted by Rust.
- **Severity:** **High**
- **Recommended Solution:**
  1. Align `is_safe_path` in `quizx.rs` with `isSafePath` in `manifest.ts`: enforce `<= 260` chars, reject `\0`, `:`, `..` segments, leading `/`, and enforce the exact allowlist (`manifest.json`, `quiz.json`, `assets/images/<file>`, `assets/audio/<file>`, `assets/videos/<file>`).
  2. Reject dangerous extensions (`.html`, `.htm`, `.svg`, `.js`, `.mjs`, `.exe`, `.bat`, `.cmd`, `.ps1`, `.sh`, `.dll`) in both TS and Rust.
  3. Normalize `\` to `/` when keying `assets` / `assetsBase64` in both TS and Rust.
- **Dependencies:** `@quizora/quizx-core`, `apps/viewer/src-tauri/src/quizx.rs`.
- **Validation Approach:** Add conformance fixtures with `assets\images\a.png`, `assets/images/evil.html`, `C:\test.png`, 261-char paths, and `extra/file.txt`; assert identical pass/fail behavior in TS and Rust.

---

### QUIZX-06: Media Reference Resolution, Option Media, and Asset Integrity Gaps

- **Evidence:**
  - [`apps/studio/src/services/media-service.ts`](file:///c:/Users/gulnar/Downloads/Quizora/apps/studio/src/services/media-service.ts#L78): stores `asset.path` with `assets/` prefix (`assets/images/${id}_${safeName}`).
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts#L308-L318): `readQuizxPackage` checks both `asset.path` and `assets/${asset.path}`.
  - [`apps/viewer/src/screens/GameplayScreen.tsx`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/screens/GameplayScreen.tsx#L48) & [`QuizPreviewPanel.tsx`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/screens/QuizPreviewPanel.tsx#L21): only calls `pkg.assets.get(asset.path)` with no `assets/` prefix normalization.
  - [`packages/quiz-schema/src/quiz.schema.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quiz-schema/src/quiz.schema.ts#L33): `AnswerOptionSchema` includes `mediaId?: MediaIdSchema`, but [`checkQuizReadiness`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quiz-schema/src/validation.ts#L99-L117) never checks `option.mediaId`, and `GameplayScreen.tsx` (`MCInput`, `MSInput`) never renders `option.mediaId`.
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts#L263-L305): never verifies that extracted asset byte length equals `asset.sizeBytes` or that `asset.type` matches the `assets/{images,audio,videos}/` subdirectory.
- **Impact:** Third-party or hand-crafted `.quizx` files using relative `images/foo.png` in `mediaAssets[].path` pass `readQuizxPackage` but show broken media in Viewer; answer option media is silently dropped; `sizeBytes` in `quiz.json` can lie about actual asset size.
- **Severity:** **Medium**
- **Recommended Solution:**
  1. Canonicalize `asset.path` in `readQuizxPackage` and `writeQuizxPackage` to always use `assets/{images|audio|videos}/...` and normalize lookup keys in a shared helper `resolveAssetBytes(pkg, asset.path)`.
  2. Update `checkQuizReadiness` to validate `option.mediaId` references on `multiple_choice`, `multiple_select`, and `image_question`.
  3. Verify `data.byteLength === asset.sizeBytes` (or warn/error on mismatch) during package read.
- **Dependencies:** `@quizora/quiz-schema`, `@quizora/quizx-core`, `apps/viewer`.
- **Validation Approach:** Add a test with `option.mediaId` pointing to a missing asset (should fail `checkQuizReadiness`) and a test resolving `images/foo.png` via `resolveAssetBytes`.

---

### QUIZX-07: Split-Brain Viewer Import Paths (`openQuizxByPath` vs `openQuizxFromBuffer`) & Ignored Warnings

- **Evidence:**
  - [`apps/viewer/src/services/viewer-bridge.ts`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/services/viewer-bridge.ts#L100-L155): `openQuizxByPath` invokes Rust `open_quizx_file`; `openQuizxFromBuffer` (used by [`drag-drop.ts`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/services/drag-drop.ts#L24) and browser file input) invokes TS `readQuizxPackage`.
  - [`apps/viewer/src/screens/HomeScreen.tsx`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src/screens/HomeScreen.tsx#L25-L37): checks `result.package` and `result.validation.errors[0]`, completely ignoring `result.validation.warnings` (e.g. `VERSION_WARNING`, `MISSING_ASSET`).
- **Impact:** Inside the same Tauri desktop app, dragging a Studio-exported `.quizx` onto the window succeeds, while clicking "Open Quiz File" or "Recent -> Open" fails. Validation warnings are invisible to users.
- **Severity:** **High**
- **Recommended Solution:** Unify validation in `viewer-bridge.ts` (see QUIZX-01/02/03) so both paths produce identical `OpenQuizxResult`, and display non-fatal `validation.warnings` in `HomeScreen` / `QuizPreviewPanel`.
- **Dependencies:** `apps/viewer/src/services/viewer-bridge.ts`, `apps/viewer/src/screens/HomeScreen.tsx`.
- **Validation Approach:** Test both `openQuizxByPath` (mocked Tauri `invoke`) and `openQuizxFromBuffer` with the same `.quizx` buffer and assert identical `OpenQuizxResult`.

---

### QUIZX-08: Manifest–Quiz Cross-Field Consistency & UTF-8 vs UTF-16 Size Limits

- **Evidence:**
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts#L130-L197): `manifestText.length > QUIZX_LIMITS.MAX_JSON_SIZE_BYTES` measures UTF-16 code units, whereas Rust (`quizx.rs` lines 99, 105) measures UTF-8 `data.len()`.
  - `readQuizxPackage` does not cross-check `manifest.questionCount === quiz.questions.length`, `manifest.packageId === quiz.id`, or `manifest.hasMedia === (quiz.mediaAssets.length > 0)`.
- **Impact:** Minor divergence in JSON size limit enforcement for non-ASCII quizzes; inconsistent metadata between `manifest.json` and `quiz.json` goes undetected.
- **Severity:** **Medium**
- **Recommended Solution:** Measure UTF-8 byte length in TS (`new TextEncoder().encode(text).byteLength`) and add cross-field consistency warnings (`METADATA_MISMATCH`) in `readQuizxPackage`.
- **Dependencies:** `@quizora/quizx-core`.
- **Validation Approach:** Unit test a package where `manifest.questionCount !== quiz.questions.length` and assert a warning is emitted.

---

### QUIZX-09: MIME Type & Magic-Byte Verification Gaps

- **Evidence:**
  - [`packages/quiz-schema/src/validation.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quiz-schema/src/validation.ts#L124-L162): `validateMediaAsset` checks `asset.mimeType` string against `SUPPORTED_*_TYPES`, but never inspects binary magic bytes.
  - [`apps/studio/src/components/editor/MediaUploader.tsx`](file:///c:/Users/gulnar/Downloads/Quizora/apps/studio/src/components/editor/MediaUploader.tsx#L23): uses `accept="image/*,audio/*,video/*"`, which allows selecting unsupported formats (e.g. `.svg`, `.mov`) or files where the OS/browser sets `file.type === ""`.
  - [`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs): performs zero MIME or magic-byte checks.
- **Impact:** Disguised payloads (e.g. HTML/JS with `mimeType: "image/png"`) pass package validation; valid media files with empty `file.type` are rejected in Studio.
- **Severity:** **Medium**
- **Recommended Solution:** Add magic-byte sniffing for `png`/`jpeg`/`gif`/`webp`/`mp3`/`ogg`/`wav`/`mp4`/`webm` in `quizx-core` and `quizx.rs`, and add extension-to-MIME fallback in `MediaUploader` / `media-service.ts`.
- **Dependencies:** `@quizora/quiz-schema`, `@quizora/quizx-core`, `apps/studio`, `apps/viewer/src-tauri`.
- **Validation Approach:** Test an HTML file disguised as `assets/images/evil.png` with `mimeType: "image/png"` and assert rejection.

---

### QUIZX-10: ZIP Bomb / Unbounded Memory Allocation in TS & Rust

- **Evidence:**
  - [`packages/quizx-core/src/package-io.ts`](file:///c:/Users/gulnar/Downloads/Quizora/packages/quizx-core/src/package-io.ts#L284-L305): `totalUncompressed` excludes `manifest.json` and `quiz.json`, is skipped when `skipAssets: true`, and checks `totalUncompressed` **after** `await zipEntry.async('uint8array')` has already allocated the full entry in memory.
  - [`apps/viewer/src-tauri/src/quizx.rs`](file:///c:/Users/gulnar/Downloads/Quizora/apps/viewer/src-tauri/src/quizx.rs#L88-L95): trusts `entry.size()` (spoofable ZIP header) before `entry.read_to_end(&mut data)` into an unbounded `Vec<u8>`.
- **Impact:** A crafted `.quizx` ZIP bomb can exhaust RAM and crash either Studio or Viewer.
- **Severity:** **Medium**
- **Recommended Solution:** In Rust, wrap `entry` in `entry.take(MAX_UNCOMPRESSED_BYTES - total_uncompressed + 1)` and track actual bytes read. In TS, enforce `MAX_UNCOMPRESSED_SIZE_BYTES` across all entries (including JSON files) and check `_data.uncompressedSize` before decompression where available, plus stream-limit if moving off JSZip.
- **Dependencies:** `apps/viewer/src-tauri/src/quizx.rs`, `@quizora/quizx-core`.
- **Validation Approach:** Construct a ZIP with a spoofed `uncompressedSize` header (or high compression ratio zeros) exceeding 1 GB and verify bounded memory rejection.

---

## 4. Shared Package Conformance Test Suite Design

To prevent TS (`@quizora/quizx-core`) and Rust (`apps/viewer/src-tauri/src/quizx.rs`) from ever drifting again, create a shared fixture-driven conformance suite under `packages/quizx-conformance/` (or `tests/quizx-conformance/`):

1. **Deterministic Fixture Generator (TS script):** Generates `.quizx` binary fixtures into `fixtures/`:
   - `valid-v1.0-minimal.quizx` (no media, valid `format: "quizora-quizx"`, `formatVersion: "1.0"`, valid `checksum`)
   - `valid-v1.0-with-media.quizx` (image + audio + video, `coverMediaId`, `option.mediaId`)
   - `valid-v1.1-minor-bump.quizx` (`formatVersion: "1.1"` -> must succeed with `VERSION_WARNING`)
   - `invalid-v2.0-major-bump.quizx` (`formatVersion: "2.0"` -> must fail with `VERSION_INCOMPATIBLE`)
   - `invalid-checksum-tampered.quizx` (`quiz.json` modified after `checksum` -> must fail with `CHECKSUM_MISMATCH`)
   - `invalid-path-traversal.quizx` (`../../etc/passwd` -> must fail with `UNSAFE_PATH`)
   - `invalid-disallowed-ext.quizx` (`assets/images/payload.html` -> must fail)
   - `invalid-backslash-path.quizx` (`assets\images\map.png` -> must either normalize consistently or reject consistently)
   - `invalid-quiz-schema.quizx` (missing `settings` / unknown `question.type` -> must fail)
   - `invalid-missing-manifest.quizx` / `invalid-missing-quiz.quizx` / `invalid-not-a-zip.quizx`
2. **Dual Runner Execution:**
   - **Vitest runner** in `packages/quizx-core` iterates over all fixtures and asserts expected `valid`, `error.code`, and `warning.code`.
   - **Cargo test** in `apps/viewer/src-tauri/src/quizx.rs` reads the exact same `fixtures/*.quizx` files and asserts identical accept/reject and warning outcomes.
3. **CI Gate:** Run both Vitest and `cargo test` on any PR touching `packages/quiz-schema`, `packages/quizx-core`, or `apps/viewer/src-tauri`.

---

## 5. Migration Strategy

1. **Phase 1 — Immediate Spec Alignment (v1.0 Fix):**
   - Update `apps/viewer/src-tauri/src/quizx.rs` to use `format` (`"quizora-quizx"`) and `checksum`, matching `QUIZX-SPECIFICATION.md` and `@quizora/quizx-core`.
   - Add `validateManifest`, `validateQuiz`, and `validateMediaAsset` checks to `viewer-bridge.ts`'s `openQuizxByPath` as an immediate defense-in-depth layer.
2. **Phase 2 — Legacy Package Compatibility (if needed):**
   - If any internal/alpha `.quizx` files were generated with `formatName: "quizora-package"` and `quizChecksum`, implement a one-way **read-only normalization shim** in `quizx.rs` and `readQuizxPackage` that maps `formatName -> format` (`"quizora-package"` -> `"quizora-quizx"`) and `quizChecksum -> checksum`, emitting a `LEGACY_FORMAT_MIGRATED` warning. Remove this shim in v2.0.
3. **Phase 3 — `formatVersion` & `schemaVersion` Evolution:**
   - **Minor bumps (`1.0 -> 1.1`):** Additive optional fields only; older Viewers accept with `VERSION_WARNING` and ignore unknown fields.
   - **Major bumps (`1.x -> 2.0`):** Breaking structural changes require an explicit `migrateV1ToV2(quiz)` pipeline in `@quizora/quiz-schema` before `QuizSchema.parse`, and `1.x` Viewers must reject `2.0` with `VERSION_INCOMPATIBLE`.
