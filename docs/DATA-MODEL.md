# Data Model & Storage Design

## 1. Canonical Quiz Model (`@quizora/quiz-schema`)

Studio and Viewer share one canonical `Quiz` aggregate document with stable UUIDs for `quiz.id`, every `question.id`, every `option.id`, every `pair.id`, and every `mediaAsset.id`.

**Decision:** For MVP, storing a complete quiz document with stable nested IDs simplifies atomic export/import into `quiz.json` and avoids cross-table join drift during autosave.

## 2. Studio IndexedDB (Dexie — `QuizoraStudio` v1)

| Store            | Primary Key / Indexes    | Purpose                                                     |
| :--------------- | :----------------------- | :---------------------------------------------------------- |
| `quizzes`        | `id, updatedAt, isDraft` | Complete quiz documents & draft flag                        |
| `mediaAssets`    | `id, quizId, type`       | Binary media blobs (`ArrayBuffer`) + MIME/size metadata     |
| `preferences`    | `key`                    | Interface language (`en` / `az`), UI preferences            |
| `recentProjects` | `id, quizId, openedAt`   | Recently opened quizzes                                     |
| `localProfile`   | `id`                     | Optional local profile (`displayName`, `language`, `theme`) |

## 3. Viewer SQLite (`quizora_viewer.db`)

Schema managed with explicit versioned migrations and `PRAGMA foreign_keys = ON`:

- **`sessions`**: `id` (PK), `package_id`, `quiz_title`, `game_mode`, `started_at`, `completed_at`, `total_score`, `status`
- **`participants`**: `id` (PK), `session_id` (FK -> `sessions.id` ON DELETE CASCADE), `name`, `participant_type` (`individual` | `team`), `color`, `total_score`
- **`question_results`**: `id` (PK), `session_id` (FK), `participant_id` (FK), `question_id`, `selected_answers` (JSON), `is_correct` (0/1), `points_earned`, `response_time_ms`
