# Quizora 2.0 — SQLite Database Schema (`v1`)

Managed by `crates/quizora-storage` with `PRAGMA journal_mode=WAL;`, `PRAGMA foreign_keys=ON;`, and `PRAGMA user_version = 1`.

## Tables

- **`categories`**: `id` (PK), `name` (UNIQUE), `created_at`
- **`quizzes`**: `id` (PK), `title`, `description`, `author`, `category_id` (FK -> `categories` ON DELETE SET NULL), `cover_media_id`, `status`, `language`, `settings_json`, `schema_version`, `is_favorite`, `is_archived`, `created_at`, `updated_at`
- **`questions`**: `id` (PK), `quiz_id` (FK -> `quizzes` ON DELETE CASCADE), `question_type`, `text`, `media_id`, `points`, `time_limit_seconds`, `explanation`, `sort_order`, `difficulty`, `randomize_options`, `payload_json`
- **`answers`**: `id` (PK), `question_id` (FK -> `questions` ON DELETE CASCADE), `answer_text`, `is_correct`, `sort_order`, `media_id`
- **`tags`** & **`quiz_tags`**: Normalized many-to-many quiz tags (`ON DELETE CASCADE`)
- **`media_assets`**: `id` (PK), `quiz_id` (FK -> `quizzes` ON DELETE CASCADE), `media_type`, `archive_path`, `mime_type`, `size_bytes`, `original_filename`, `sha256`, `data` (BLOB), `created_at`
- **`templates`**: `id` (PK), `title`, `category`, `description`, `quiz_json`, `created_at`
- **`recent_activity`**: `id` (PK), `target_id`, `target_kind`, `title`, `file_path`, `accessed_at`
- **`app_settings`**: `key` (PK), `value_json`, `updated_at`
- **`sessions`**, **`session_participants`**, **`question_results`**: Viewer playback history (`ON DELETE CASCADE`)

## Backup & Restore

- `backup_database`: Uses SQLite's online `Backup` API to a temporary file followed by atomic rename.
- `restore_database`: Verifies `PRAGMA integrity_check` on the backup before restoring into the active connection.
