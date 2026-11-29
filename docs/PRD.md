# Quizora — Product Requirements Document (PRD)

**Version:** 1.0  
**Tagline:** Create. Export. Play.

## 1. Purpose

Quizora enables teachers and individual creators to author interactive educational quizzes online (or locally in a browser) via **Quizora Studio**, export them into portable `.quizx` packages, and play them completely offline on Windows classroom computers using **Quizora Viewer**.

## 2. Core User Journey

1. Create a quiz in **Quizora Studio** (no account or login required).
2. Add questions across 6 types: Multiple Choice, True/False, Multiple Select, Image Question, Fill in the Blank, and Matching Pairs.
3. Attach media assets (images, audio, video) stored locally in IndexedDB.
4. Select a data-driven theme (`classic_blue`, `midnight`, `minimal_light`, `neon`, `classroom`) and configure gameplay settings.
5. Preview the quiz interactively.
6. Export as a single `.quizx` archive.
7. Transfer via USB drive or local file share to a Windows computer.
8. Open `.quizx` in **Quizora Viewer** without internet access or authentication.
9. Play in **Individual**, **Team**, or **Self-paced** mode with deterministic/time-bonus scoring and fullscreen Presentation Mode.
10. Save results locally in SQLite and optionally export to CSV.

## 3. Non-Goals (MVP)

- Cloud accounts, login, or server databases.
- Simultaneous multi-device student mobile participation over local network or internet.
- Public online quiz marketplace/library.
