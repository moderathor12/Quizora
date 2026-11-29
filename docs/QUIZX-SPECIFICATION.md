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

| Field | Type | Description |
| :--- | :--- | :--- |
| `format` | `"quizora-quizx"` | Constant format identifier |
| `formatVersion` | `"major.minor"` | Current version: `"1.0"` |
| `packageId` | UUID string | Unique quiz/package identifier |
| `title` | string | Quiz title |
| `author` | string (opt) | Author name |
| `description` | string (opt) | Quiz summary |
| `createdAt` | ISO-8601 | Creation timestamp |
| `exportedAt` | ISO-8601 | Export timestamp |
| `engineVersion` | string | Studio version |
| `minimumViewerVersion` | string | Minimum compatible Viewer version |
| `contentFile` | `"quiz.json"` | Entry point for quiz payload |
| `checksum` | hex string (opt) | SHA-256 checksum of `quiz.json` |
| `questionCount` | integer | Number of questions |
| `hasMedia` | boolean | Whether `assets/` contains media |

## 4. Compatibility Policy

- **Major version mismatch**: Rejected explicitly with `VERSION_INCOMPATIBLE`. Never silently reinterpret an unsupported major version.
- **Minor version difference**: Compatible with warning (`VERSION_WARNING`) when minor version differs.

## 5. Security Limits

- Max compressed size: 500 MB
- Max uncompressed size: 1 GB
- Max archive entries: 1,000
- Max path length: 260 characters
- Max JSON size (`manifest.json`, `quiz.json`): 10 MB each
- Allowed paths: `manifest.json`, `quiz.json`, `assets/images/*`, `assets/audio/*`, `assets/videos/*`
- Path traversal (`../`), absolute paths, drive letters (`:`), and executable/HTML payloads are strictly rejected.
