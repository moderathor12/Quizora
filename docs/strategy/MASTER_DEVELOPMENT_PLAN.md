# Quizora — Master Development Plan

**Owner:** Agent 00 — Chief Architect  
**Date:** 2026-12-08  
**Status:** Gate 3 Signed Off by Security & QA — Ready for Gate 4 (Product Owner Approval)

---

## 1. Strategic Objective

Evolve Quizora from its current audited baseline into a **reliable, secure, classroom-ready v1.0.1 / v1.1 educational ecosystem** without abandoning its core _"Create. Export. Play."_ local-first architecture or rewriting functioning systems.

---

## 2. Implementation Gates

| Gate       | Description                                                        | Owner             | Status                  |
| :--------- | :----------------------------------------------------------------- | :---------------- | :---------------------- |
| **GATE 0** | Repository inspection complete (`main` baseline verified clean)    | Agent 00          | **Passed**              |
| **GATE 1** | All 10 department audits completed in `docs/audit/`                | Agents 01–10      | **Passed**              |
| **GATE 2** | Chief Architect consolidates executive audit & strategy docs       | Agent 00          | **Passed**              |
| **GATE 3** | Security (`security-2`) & QA (`qa-2`) review Master Plan & Backlog | Agents 08, 09     | **Passed (Signed Off)** |
| **GATE 4** | Product Owner reviews & explicitly approves Roadmap & ADRs         | Product Owner     | **Pending**             |
| **GATE 5** | Implementation begins in dedicated feature/fix branches            | Engineering Teams | **Blocked on Gate 4**   |

---

## 3. Implementation Milestones & Dependency Map

```
[M1: P0 Release Blockers & CI Gate]
  ├── P0-01 (Rust .quizx format/checksum parity) ──▶ P0-04 (Schema/media validation across IPC) ──▶ P1-10 (Golden interop & QA suite)
  ├── P0-02 (Tauri 2 src/lib.rs, capabilities, devUrl) ──▶ P0-06 (SQLite get_session_detail + tx) ──▶ P1-06 (Fullscreen) & P1-07 (Drag-drop/Single-instance)
  ├── P0-03 (Streaming ZIP-bomb & path safety) ──▶ P1-10 (Hostile .quizx test matrix)
  ├── P0-05 (.quizx re-import mediaId collision & copy)
  └── P0-07 (CI failure masking fix + Cargo.lock + version 1.0.1)

[M2: P1 Studio-Viewer Parity & Classroom Polish (v1.0.1 / v1.1)]
  ├── P1-02 (@quizora/ui tokens & WCAG AA contrast) ──▶ P1-01 (Viewer themes + quiz settings)
  ├── P1-03 (Full EN/AZ i18n wiring)
  ├── P1-04 (Autosave race fix + Draft/Ready lifecycle)
  ├── P1-05 (Game Engine state machine + scoring edge cases)
  ├── P1-06 (Fullscreen Presentation Mode + projector typography/hotkeys)
  ├── P1-07 (Native drag-drop, single-instance, startup error UI)
  ├── P1-08 (Self-paced nav UI + CSV formula protection)
  └── P1-09 (Local Inter font + CSP + MediaLibrary leak/ref integrity)

[M3: P2 Resilience, Installer & Ergonomics (v1.1 / v1.2)]
  ├── P2-01 (Offline WebView2 embedBootstrapper + currentUser NSIS)
  ├── P2-02 (Streaming Tauri asset protocol replacing Base64 IPC)
  ├── P2-03 (ErrorBoundaries, Studio mobile drawer, modal a11y)
  ├── P2-04 (QuotaExceeded handling, workspace backup/restore, bulk PII purge)
  └── P2-05 (Prettier format, packages/* lint, rust-cache, Dependabot, PWA)
```

---

## 4. Release Acceptance Criteria (Gate for v1.0.1 Tag)

1. **Interoperability:** A `.quizx` package exported from Studio (containing all 6 question types, media assets, Azerbaijani UTF-8 text, and SHA-256 checksum) opens cleanly in both Studio import and Tauri Desktop Viewer (`open_quizx_file`), with 100% schema and asset verification.
2. **Security:** Both `@quizora/quizx-core` and `quizx.rs` reject ZIP bombs, spoofed entry sizes, null-byte/traversal paths, and `.html`/`.exe` payloads _before_ exceeding memory budgets; Tauri `capabilities/default.json` enforces least-privilege (no `fs.scope: "**"`); Studio makes zero external network requests.
3. **Desktop & Data Integrity:** `tauri build` produces a working Windows NSIS/MSI installer; `get_session_detail` returns accurate percentages and answer rows; re-importing `.quizx` in Studio never overwrites existing quiz media.
4. **Product Parity:** Viewer applies all 5 `getQuizTheme` themes, honors `shuffleAnswers` / `showCorrectAnswer` / `showExplanation`, supports Fullscreen Presentation Mode (`F11`), and renders full `en`/`az` UI.
5. **CI & QA Gates:** `corepack pnpm -r typecheck`, `lint`, `format:check`, `test`, `cargo test --locked`, and `playwright test` (covering all 6 question types and Game Modes) all pass without `||` fallback masking.

---

## 5. Resource & Effort Estimates (with Explicit Assumptions)

### Explicit Assumptions

- **Team Structure:** 2–3 full-stack/desktop engineers (1 TypeScript/React, 1 Rust/Tauri, 1 QA/DevOps shared) or equivalent AI-assisted engineering velocity.
- **Environment:** Windows 10/11 build & test machine (or GitHub `windows-latest` runner) with Rust toolchain (`rustup`, `cargo`), WebView2, Node 20+, and `pnpm`.
- **Scope:** Estimates cover implementation, unit/integration/E2E tests, and Windows installer verification for Milestones M1–M3. Cloud backend and LAN multiplayer are excluded from M1–M3 (scoped to v1.2+ / v2.0).

| Milestone                          | Scope                   | Estimated Effort           | Calendar Duration (2–3 Engineers) | Infrastructure / Tooling Cost                                                                    |
| :--------------------------------- | :---------------------- | :------------------------- | :-------------------------------- | :----------------------------------------------------------------------------------------------- |
| **M1 (P0 Blockers)**               | `P0-01` through `P0-07` | **6–9 engineering-days**   | **1–1.5 weeks**                   | \$0 (existing GitHub Actions free/standard runners)                                              |
| **M2 (P1 Parity & Polish)**        | `P1-01` through `P1-10` | **12–16 engineering-days** | **2–2.5 weeks**                   | \$0 (existing tooling; optional \$0 self-hosted fonts)                                           |
| **M3 (P2 Resilience & Installer)** | `P2-01` through `P2-05` | **8–12 engineering-days**  | **1.5–2 weeks**                   | \$0 (optional Windows EV/OV Code Signing cert ~\$200–\$400/yr if SmartScreen removal is desired) |
| **Total (v1.0.1 -> v1.1)**         | **All P0 + P1 + P2**    | **26–37 engineering-days** | **4.5–6 weeks**                   | **\$0 mandatory** (optional \$200–\$400/yr signing cert)                                         |
