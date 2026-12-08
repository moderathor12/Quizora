# Quizora Viewer Native IPC & API Specification

There is no remote backend in MVP. Communication between the Viewer React frontend and the Tauri 2 Rust core uses typed Tauri commands:

| Command                | Arguments                              | Returns                 | Purpose                                                                             |
| :--------------------- | :------------------------------------- | :---------------------- | :---------------------------------------------------------------------------------- |
| `open_quizx_file`      | `path: string`                         | `QuizxOpenResponse`     | Validates ZIP bounds/paths/JSON and extracts manifest, quiz, and base64/byte assets |
| `get_startup_file`     | none                                   | `string \| null`        | Returns CLI `.quizx` file path passed on launch / file double-click                 |
| `save_game_session`    | `session: SaveSessionPayload`          | `void`                  | Persists completed session, participants, and question results to SQLite            |
| `list_session_history` | `limit?: number`                       | `SessionSummary[]`      | Retrieves saved offline game sessions                                               |
| `get_session_detail`   | `sessionId: string`                    | `SessionDetail \| null` | Retrieves participant rankings and question breakdown                               |
| `delete_session`       | `sessionId: string`                    | `void`                  | Removes a local session record                                                      |
| `export_csv_file`      | `defaultName: string, content: string` | `boolean`               | Opens native save dialog or writes CSV report                                       |
