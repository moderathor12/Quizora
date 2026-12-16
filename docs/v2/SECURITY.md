# Quizora 2.0 — Security & Threat Model

## 1. Untrusted Input Handling (`.quizx`)

All `.quizx` archives are treated as untrusted input in `crates/quizora-quizx`:

1. **Raw Central Directory Pre-Validation:** Before `zip::ZipArchive` opens an archive, `validate_zip_central_directory` parses the EOCD and Central Directory headers directly with checked arithmetic, rejecting:
   - Multi-disk archives, truncated headers, offset/size overflows, and non-UTF-8 entry names
   - Unsupported compression methods (only Stored `0` and Deflated `8` are permitted)
   - Duplicate exact entry names and duplicate case/separator-normalized paths
   - Declared uncompressed sizes or compression ratios exceeding `QuizxLimits`
2. **Path & Extension Allowlist:** Rejects `..`, `\`, `:`, `\0`, leading `/`, paths > 260 chars, any entry outside `manifest.json`, `quiz.json`, or `assets/{images,audio,videos}/*`, and forbidden executable/script/HTML extensions (`.html`, `.htm`, `.js`, `.mjs`, `.exe`, `.bat`, `.cmd`, `.ps1`, `.sh`, `.vbs`).
3. **Bounded Streaming Decompression:** Uses `Read::take(entry_limit + 1)` so decompression stops immediately if an entry exceeds `max_json_bytes`, `max_asset_bytes`, or the remaining `max_uncompressed_bytes` budget.
4. **Integrity & Schema Verification:** Verifies `manifest.checksum` (SHA-256 of `quiz.json`) and runs `quizora_schema::validate_quiz` on the deserialized `Quiz`.
5. **User-Facing Errors:** `QuizxError::user_message()` categorizes failures without exposing internal stack traces.

## 2. Known Limitations

- Media asset contents are bounded by size and extension/MIME checks, not decoded/re-encoded through image/video codecs at import time.
- Quizora 2.0 is offline-first with no network listeners or cloud authentication.
