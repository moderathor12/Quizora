# `.quizx` Package Format Specification (v1.0)

## 1. Container

- Standard ZIP archive with `.quizx` file extension.
- UTF-8 encoded JSON metadata and quiz definition.
- Relative forward-slash asset paths inside `assets/`.

## 2. Directory Layout

```text
example.quizx
├── manifest.json
├── quiz.json
└── assets/
    ├── images/
    ├── audio/
    └── videos/
```

## 3. `manifest.json` Schema

| Field                  | Type              | Description                       |
| :--------------------- | :---------------- | :-------------------------------- |
| `format`               | `"quizora-quizx"` | Constant format identifier        |
| `formatVersion`        | `"major.minor"`   | Current version: `"1.0"`          |
| `packageId`            | UUID string       | Unique quiz/package identifier    |
| `title`                | string            | Quiz title                        |
| `author`               | string (opt)      | Author name                       |
| `description`          | string (opt)      | Quiz summary                      |
| `createdAt`            | ISO-8601          | Creation timestamp                |
| `exportedAt`           | ISO-8601          | Export timestamp                  |
| `engineVersion`        | string            | Studio version                    |
| `minimumViewerVersion` | string            | Minimum compatible Viewer version |
| `contentFile`          | `"quiz.json"`     | Entry point for quiz payload      |
| `checksum`             | hex string (opt)  | SHA-256 checksum of `quiz.json`   |
| `questionCount`        | integer           | Number of questions               |
| `hasMedia`             | boolean           | Whether `assets/` contains media  |

## 4. Compatibility Policy

- **Major version mismatch**: Rejected explicitly with `VERSION_INCOMPATIBLE`. Never silently reinterpret an unsupported major version.
- **Minor version difference**: Compatible with warning (`VERSION_WARNING`) when minor version differs.

## 5. Security Limits

- Max compressed size: 500 MB (checked prior to archive decompression)
- Max uncompressed size: 1 GB (including `manifest.json`, `quiz.json`, and all `assets/*`, counted from actual decompressed bytes during streaming)
- Max archive entries: 1,000
- Max compression ratio: 100:1 (enforced when an entry's uncompressed size exceeds 1 MB)
- Max path length: 260 characters
- Max JSON size (`manifest.json`, `quiz.json`): 10 MB each (enforced during streaming decompression)
- Allowed paths: `manifest.json`, `quiz.json`, `assets/images/*`, `assets/audio/*`, `assets/videos/*`
- Duplicate archive entry paths are rejected.
- Path traversal (`../`), null bytes (`\0`), absolute paths, drive letters (`:`), and executable/HTML/script payloads (`.html`, `.htm`, `.js`, `.mjs`, `.exe`, `.bat`, `.cmd`, `.ps1`, `.sh`, `.vbs`) are strictly rejected.
- When `manifest.checksum` (64-hex SHA-256 of `quiz.json`) is present, verification fails closed if cryptographic hashing is unavailable.
