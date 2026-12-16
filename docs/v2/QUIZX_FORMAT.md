# Quizora 2.0 — `.quizx` Format Specification

## 1. Container & Layout

A `.quizx` file is a standard ZIP archive (UTF-8 filenames and JSON payloads):

```text
package.quizx
├── manifest.json
├── quiz.json
└── assets/
    ├── images/
    ├── audio/
    └── videos/
```

## 2. Manifest (`manifest.json`)

| Field | Type | Description |
|---|---|---|
| `format` | `"quizora-quizx"` | Constant format identifier |
| `formatVersion` | `"major.minor"` | Current version `"1.0"` |
| `packageId` | UUID | Unique package identifier |
| `title` | string | Quiz title |
| `author` / `description` | string (optional) | Author and summary |
| `createdAt` / `exportedAt` | ISO-8601 | Creation and export timestamps |
| `engineVersion` | string | Exporting engine version |
| `minimumViewerVersion` | string | Minimum compatible Viewer version |
| `contentFile` | `"quiz.json"` | Entry point for quiz payload |
| `checksum` | 64-hex SHA-256 (optional) | SHA-256 digest of `quiz.json` |
| `questionCount` | integer | Question count |
| `hasMedia` | boolean | Whether `assets/` contains media |

## 3. Compatibility Policy

- **Major version mismatch (`pkgMajor != 1`):** Hard-rejected with `QuizxError::UnsupportedVersion`. Never silently reinterpreted.
- **Minor version difference (`1.x` where `x != 0`):** Loaded with a `VERSION_WARNING` diagnostic.
- **Schema versions:** Both Quizora 1.x (`schemaVersion: "1.0.0"`, 6 question types including `image_question`) and Quizora 2.0 (`schemaVersion: "2.0.0"`, 9+1 question types) are supported.

## 4. Resource Limits (`QuizxLimits`)

- `max_compressed_bytes`: 500 MB
- `max_uncompressed_bytes`: 1 GB
- `max_entry_count`: 1,000
- `max_json_bytes`: 10 MB per JSON file (`manifest.json`, `quiz.json`)
- `max_asset_bytes`: 250 MB per media asset
- `max_path_length`: 260 characters
- `max_compression_ratio`: 100:1 (enforced for entries > 1 MB)

## 5. Deterministic Export

`write_quizx_atomic` writes to a temporary file in the destination directory, syncs to disk, and atomically replaces the target. Asset entries are sorted lexicographically by archive path, and `manifest.checksum` records the exact SHA-256 of `quiz.json`.
