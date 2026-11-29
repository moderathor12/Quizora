# Security & Privacy Specification

## Local-First Privacy

- **Zero mandatory accounts** in Studio and Viewer.
- **Zero hidden telemetry** or automatic network transmission.
- Viewer runs **100% offline** after installation.

## Untrusted Package Handling (`.quizx`)

Imported `.quizx` files are treated as untrusted input in both TypeScript (`@quizora/quizx-core`) and Rust (`apps/viewer/src-tauri/src/quizx.rs`):

1. **Path traversal prevention**: Rejects `..`, leading `/`, Windows drive letters, backslashes escaping root, and any entry outside `manifest.json`, `quiz.json`, or `assets/{images,audio,videos}/`.
2. **ZIP bomb protection**: Enforces compressed limit (500 MB), uncompressed extraction limit (1 GB), per-JSON limit (10 MB), and entry count limit (1,000).
3. **Strict schema & MIME validation**: Parses JSON strictly via Zod/Serde without evaluating HTML or scripts.
4. **No code execution**: `.quizx` packages never execute HTML, JavaScript, macros, or native binaries.
5. **Checksum verification**: SHA-256 checksum of `quiz.json` verified when present in `manifest.json`.
