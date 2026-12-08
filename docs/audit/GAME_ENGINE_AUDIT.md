# Game Engine Audit — Quizora

**Auditor:** AGENT 05 — GAME ENGINE  
**Scope:** `packages/game-core`, `apps/viewer` (gameplay), `apps/studio` (preview)  
**Test Run:** `packages/game-core` (`vitest run`) — **1 test file, 5/5 tests passed** (`15ms` test execution, `9.48s` total duration).

---

## Executive Summary

`@quizora/game-core` provides pure helper functions for state transition checking (`isValidTransition`), timer math (`createTimer`, `tickTimer`, `isTimerExpired`), answer validation & scoring (`calculatePoints`, `validateAnswer`), and result aggregation (`calculateResults`, `getLeaderboard`, `resultsToCSV`). However, the actual runtime state machine lives in `apps/viewer/src/game-engine/game-store.ts` (`useGameStore`), and Studio preview (`apps/studio/src/components/editor/QuizPreviewModal.tsx`) implements its own independent preview loop calling only `validateAnswer`.

Key systemic gaps identified:

1. **State Machine Contract Bypass:** `useGameStore` never enforces `isValidTransition` on most transitions and transitions directly from `question` to `answer_reveal` (which is illegal in `VALID_TRANSITIONS`).
2. **Validation & Scoring Edge Cases:** `validateAnswer` defaults missing `true_false` submissions to `'false'` (grading empty submissions as correct when `correctAnswer === 'false'`); `calculatePoints` lacks an upper clamp on `timeRatio` for negative `responseTimeMs`; `multiple_select` and `matching_pairs` divide by zero (`NaN`) if `correctAnswerIds`/`pairs` are empty.
3. **Shuffled Answers & Duplicate Matching Rights:** `quiz.settings.shuffleAnswers` is completely unimplemented for `multiple_choice`, `image_question`, and `multiple_select`. `MatchingInput` tracks used right-side values by string rather than pair/option identity, breaking questions with duplicate right-side values.
4. **Multiplayer / Team / Self-Paced Semantics:** Multi-participant `individual` and `team` modes rotate one participant per question (so participants answer different questions and potentially unequal counts), team mode has no team-member aggregation, `jumpToQuestionSelfPaced` is unexposed in UI and lacks duplicate-submission guards, and `LeaderboardScreen`/`ResultsScreen`/`SessionHistoryScreen` ignore tie-aware `rank` from `calculateResults`.
5. **Timer & Session Completion Gaps:** `QuizPreviewModal` does not auto-submit on timer expiration; `GameplayScreen` freezes timer progress when the browser tab is backgrounded (`requestAnimationFrame`); empty quizzes (`0` questions) render a blank screen; `finishGame` has a concurrent double-save race condition.

---

## 1. Unit Test Execution Results

Executed `npm test` (`vitest run`) in `packages/game-core`:

- **Command:** `Set-Location packages/game-core; npm test`
- **Status:** Passed (exit code 0)
- **Files:** `1 passed (1)` — `packages/game-core/src/game-core.test.ts`
- **Tests:** `5 passed (5)`
  - `game-core state transitions` > `allows valid phase transitions and blocks invalid ones`
  - `game-core timer` > `tracks countdown accurately and detects expiration`
  - `game-core scoring & validation` > `awards deterministic points and optional time bonus`
  - `game-core scoring & validation` > `validates multiple choice, true/false, multiple select, fill in blank, and matching pairs`
  - `game-core results & CSV` > `computes rankings with ties and formats CSV safely`
- **Coverage Gaps Observed in Existing Tests:**
  - No tests for `image_question` in `validateAnswer`.
  - No tests for `allowPartialCredit: false` in `multiple_select` or `caseSensitive: true` / `normalizeWhitespace: false` in `fill_in_the_blank`.
  - No tests for `getLeaderboard`, `calculatePoints` with negative/zero/over-limit inputs, `tickTimer` when `isRunning: false` or `nowMs < startedAt`, or `validateAnswer` with missing/empty submissions.

---

## 2. Audit Findings

### GE-01: State Machine Transitions Bypassed & `question -> answer_reveal` Violates `VALID_TRANSITIONS`

- **Evidence:**
  - `packages/game-core/src/game-state.ts`: `GamePhase`, `VALID_TRANSITIONS` (lines 19–27), `isValidTransition` (lines 29–31)
  - `apps/viewer/src/game-engine/game-store.ts`: `loadPackage`, `unloadPackage`, `startSession`, `beginAnswering`, `submitAnswer`, `nextQuestion`, `jumpToQuestionSelfPaced`, `finishGame`, `resetToIdle`
  - `apps/viewer/src/screens/GameplayScreen.tsx`: `beginAnswering` is never invoked
- **Description:**
  `VALID_TRANSITIONS` defines `question: ['answering']` and `answering: ['answer_reveal']`. However, `GameplayScreen` never calls `beginAnswering()`, so `phase` remains `'question'`. `submitAnswer` checks `if (!pkg || (phase !== 'question' && phase !== 'answering')) return;` and transitions directly from `'question'` to `'answer_reveal'`, violating `isValidTransition('question', 'answer_reveal') === false`. Furthermore, `loadPackage`, `unloadPackage`, `startSession`, `nextQuestion`, `jumpToQuestionSelfPaced`, `finishGame`, and `resetToIdle` do not call `isValidTransition` at all.
- **Impact:**
  Illegal state transitions (e.g., jumping to a question from `'results'`, starting a session from `'question'`, or finishing from `'ready'`) are not prevented. `game-core`'s state machine definition is out of sync with actual viewer runtime behavior.
- **Severity:** High
- **Recommended Solution:**
  Either introduce an explicit `transitionPhase(current, next)` / reducer in `packages/game-core` that enforces `VALID_TRANSITIONS`, and either allow `question -> answer_reveal` in `VALID_TRANSITIONS` (or remove the unused `'answering'` phase if question display and answering are simultaneous). Guard all `useGameStore` phase mutations through `isValidTransition`.
- **Dependencies:** `packages/game-core/src/game-state.ts`, `apps/viewer/src/game-engine/game-store.ts`, `packages/game-core/src/game-core.test.ts`.
- **Validation Approach:**
  Unit test every legal and illegal `(from, to)` pair in `game-core`, and add store tests verifying that out-of-phase actions (`submitAnswer` in `'ready'`, `jumpToQuestionSelfPaced` in `'results'`, etc.) are rejected.

---

### GE-02: Missing `true_false` Submission Defaults to `'false'` and Can Score as Correct

- **Evidence:**
  - `packages/game-core/src/scoring.ts`: `validateAnswer` (lines 178–183), `validateTrueFalseAnswer` (lines 62–72)
- **Description:**
  In `validateAnswer`:
  ```ts
  case 'true_false':
    return validateTrueFalseAnswer(
      question,
      (submission.selectedIds?.[0] ?? 'false') as 'true' | 'false',
      scoringContext
    );
  ```
  If `submission.selectedIds` is `undefined` or `[]`, or contains an invalid string (e.g., `'invalid'`), it either defaults to `'false'` or casts an arbitrary string to `'true' | 'false'`. When `question.correctAnswer === 'false'`, an empty submission (`{}` or `{ selectedIds: [] }`) is graded `isCorrect: true` with full points!
- **Impact:**
  Empty or malformed submissions for True/False questions where the answer is `'false'` erroneously award full points.
- **Severity:** High
- **Recommended Solution:**
  Do not default `selectedIds?.[0]` to `'false'`. Pass `submission.selectedIds?.[0] ?? ''` and validate strictly in `validateTrueFalseAnswer` (`selectedAnswer === 'true' || selectedAnswer === 'false'`, returning `{ isCorrect: false, pointsEarned: 0, creditFraction: 0 }` otherwise).
- **Dependencies:** `packages/game-core/src/scoring.ts`.
- **Validation Approach:**
  Add unit tests calling `validateAnswer(tfQuestionWithFalseAnswer, {})`, `{ selectedIds: [] }`, and `{ selectedIds: ['yes'] }` and asserting `isCorrect === false` and `pointsEarned === 0`.

---

### GE-03: Unclamped Negative `responseTimeMs` and Unchecked `basePoints` in `calculatePoints`

- **Evidence:**
  - `packages/game-core/src/scoring.ts`: `calculatePoints` (lines 27–38)
- **Description:**
  `calculatePoints` computes:
  ```ts
  const timeRatio = Math.max(0, 1 - context.responseTimeMs / context.timeLimitMs);
  ```
  There is no upper bound (`Math.min(1, ...)`) on `timeRatio`. If `responseTimeMs < 0` (due to clock skew, negative input, or `nowMs < startedAt`), `timeRatio > 1`, awarding more than the 50% maximum time bonus. Additionally, negative, `NaN`, or `Infinity` values for `basePoints`, `responseTimeMs`, or `timeLimitMs` are not sanitized, and there is no maximum score cap.
- **Impact:**
  Negative `responseTimeMs` inflates scores beyond `1.5 * basePoints`, breaking deterministic scoring bounds. Invalid/NaN inputs propagate `NaN` into participant scores and leaderboards.
- **Severity:** Medium
- **Recommended Solution:**
  Clamp `timeRatio` to `[0, 1]` (`Math.min(1, Math.max(0, 1 - safeResponseTimeMs / safeTimeLimitMs))`), guard `basePoints` with `Math.max(0, Number.isFinite(basePoints) ? basePoints : 0)`, and sanitize `responseTimeMs >= 0`.
- **Dependencies:** `packages/game-core/src/scoring.ts`.
- **Validation Approach:**
  Unit test `calculatePoints` with `responseTimeMs: -5000`, `responseTimeMs: 999999`, `basePoints: -100`, `basePoints: NaN`, and `timeLimitMs: 0`.

---

### GE-04: Division by Zero (`NaN`) in `validateMultipleSelectAnswer` and `validateMatchingPairsAnswer`

- **Evidence:**
  - `packages/game-core/src/scoring.ts`: `validateMultipleSelectAnswer` (lines 84–98), `validateMatchingPairsAnswer` (lines 136–150)
- **Description:**
  Although `packages/quiz-schema` enforces `min(1)` on `correctAnswerIds` and `min(2)` on `pairs`, `game-core` functions accept TypeScript types directly without runtime schema validation:
  - If `question.correctAnswerIds` is `[]`, `totalCorrect` is `0`. With `allowPartialCredit: true`, `(correctlySelected - incorrectlySelected) / 0` produces `NaN` (or `-Infinity`/`Infinity`), and `Math.min(1, Math.max(0, NaN))` returns `NaN`, resulting in `pointsEarned: NaN`. With `allowPartialCredit: false`, `0 === 0 && 0 === 0` returns `isCorrect: true` for an empty selection.
  - If `question.pairs` is `[]`, `correctPairs / totalPairs` is `0 / 0 = NaN`, returning `pointsEarned: NaN`.
- **Impact:**
  Malformed or unvalidated question objects corrupt session scores with `NaN`, breaking sorting and CSV export.
- **Severity:** Medium
- **Recommended Solution:**
  Add early-return guards when `totalCorrect === 0` or `totalPairs === 0`, returning `{ isCorrect: false, pointsEarned: 0, creditFraction: 0 }`.
- **Dependencies:** `packages/game-core/src/scoring.ts`.
- **Validation Approach:**
  Add unit tests with empty `correctAnswerIds: []` and `pairs: []` asserting `pointsEarned === 0` and `isCorrect === false`.

---

### GE-05: Partial Credit Displayed as "❌ Incorrect" and Counted as Incorrect in Results

- **Evidence:**
  - `packages/game-core/src/scoring.ts`: `validateMultipleSelectAnswer` (lines 86–98), `validateMatchingPairsAnswer` (lines 130–151)
  - `packages/game-core/src/results.ts`: `calculateResults` (lines 33–39)
  - `apps/viewer/src/screens/GameplayScreen.tsx`: feedback banner (lines 170–182)
  - `apps/studio/src/components/editor/QuizPreviewModal.tsx`: reveal feedback (lines 485–500)
- **Description:**
  When `multiple_select` (`allowPartialCredit: true`) or `matching_pairs` awards partial credit (`0 < creditFraction < 1`, `pointsEarned > 0`), `isCorrect` is `false`. Both `GameplayScreen` and `QuizPreviewModal` branch solely on `isCorrect`, displaying `❌ Incorrect` without showing the `+pointsEarned pts` awarded. In `calculateResults`, partial-credit answers increment `incorrectAnswers` and contribute `0%` to `accuracyPercent`.
- **Impact:**
  Confusing UX: players see their score increase while the UI tells them "Incorrect" with no indication of partial points earned.
- **Severity:** Medium
- **Recommended Solution:**
  Include `creditFraction` in `lastAnswerFeedback` (and `QuizPreviewModal`'s `lastResult`), and display a distinct partial-credit state (e.g., `Partial Credit! +500 pts`) when `!isCorrect && pointsEarned > 0`. Document whether `accuracyPercent` in `results.ts` should count full-correct only or average `creditFraction`.
- **Dependencies:** `apps/viewer/src/game-engine/game-store.ts`, `apps/viewer/src/screens/GameplayScreen.tsx`, `apps/studio/src/components/editor/QuizPreviewModal.tsx`, `packages/game-core/src/results.ts`.
- **Validation Approach:**
  Verify UI feedback rendering for `creditFraction === 0.5` in both `GameplayScreen` and `QuizPreviewModal`.

---

### GE-06: `quiz.settings.shuffleAnswers` Is Ignored; `MatchingInput` Breaks on Duplicate Right-Side Values

- **Evidence:**
  - `packages/quiz-schema/src/quiz.schema.ts`: `QuizSettingsSchema.shuffleAnswers` (line 184)
  - `apps/viewer/src/game-engine/game-store.ts`: `startSession` (lines 119–121, only handles `shuffleQuestions`)
  - `apps/viewer/src/screens/GameplayScreen.tsx`: `MCInput` (line 241), `MSInput` (line 286), `MatchingInput` (lines 341–351)
  - `apps/studio/src/components/editor/QuizPreviewModal.tsx`: lines 325, 387
- **Description:**
  1. `quiz.settings.shuffleAnswers` (default `true` in `QuizSettingsSchema`) is never read anywhere in `game-core`, `apps/viewer`, or `apps/studio`. Options for `multiple_choice`, `image_question`, and `multiple_select` are always rendered in authored order.
  2. In `MatchingInput`, right-side options are shuffled by raw string (`question.pairs.map((p) => p.right)`), and `usedRights` is tracked as `new Set(Object.values(pairs))` with `unmatched = shuffledRights.filter((r) => !usedRights.has(r))`. If two pairs share the same `right` text, selecting it once removes **all** copies from `unmatched`, making it impossible to match the remaining pair and blocking the `Submit Pairs` button (`disabled={!allMatched}`).
- **Impact:**
  `shuffleAnswers` setting has no effect during gameplay. Matching-pairs questions with duplicate right-side values become unsolvable in Viewer gameplay.
- **Severity:** High
- **Recommended Solution:**
  1. Shuffle `options` per question when `quiz.settings.shuffleAnswers` is `true` (preserving each option's `id` so `validateAnswer` remains identity-safe).
  2. In `MatchingInput`, track shuffled right-side items by `{ id: pair.id, right: pair.right }` (or count occurrences) instead of filtering by string value in a `Set`, while still submitting `{ [leftPairId]: selectedRightText }` to match `validateMatchingPairsAnswer`.
- **Dependencies:** `apps/viewer/src/screens/GameplayScreen.tsx`, `apps/viewer/src/game-engine/game-store.ts`, `apps/studio/src/components/editor/QuizPreviewModal.tsx`.
- **Validation Approach:**
  Test `MCInput`/`MSInput` with `shuffleAnswers: true` (verifying `opt.id` still validates against `correctAnswerId`), and test `MatchingInput` with duplicate `right` strings.

---

### GE-07: Multi-Player / Team Modes Rotate Per Question Instead of Per Participant; No Team Score Aggregation

- **Evidence:**
  - `apps/viewer/src/game-engine/game-store.ts`: `nextQuestion` (lines 258–286), `submitAnswer` (lines 164, 197–199)
  - `packages/game-core/src/game-state.ts`: `Participant` (lines 35–42)
  - `packages/game-core/src/results.ts`: `calculateResults` (lines 23–69)
  - `apps/viewer/src/screens/ModeSelectionScreen.tsx`: lines 50–67
- **Description:**
  1. In `individual` (with >1 player) and `team` modes, `nextQuestion()` increments `currentQuestionIndex` AND rotates `activeParticipantIndex` (`(activeParticipantIndex + 1) % participants.length`). Each participant only answers `1 / N` of the quiz questions, and when `questionOrder.length % participants.length !== 0`, some participants get more questions (and more potential points) than others.
  2. `calculateResults` computes `accuracyPercent` using `participantAnswers.length` as the denominator instead of `totalQuestions` (leaving the `totalQuestions` parameter unused in all calculations).
  3. `team` mode has no team-member aggregation: a team is modeled as a single `Participant` (`type: 'team'`) with no roster of individual players or sub-score aggregation.
- **Impact:**
  Multi-player and team games are unfair when question count is not divisible by participant count, and participants never see or answer the same questions.
- **Severity:** Medium
- **Recommended Solution:**
  Clarify and document the intended classroom turn model (either all participants answer each question before advancing `currentQuestionIndex`, or round-robin with explicit per-participant question counts). If `totalQuestions` is intended as the accuracy denominator, update `calculateResults` or expose both `answeredCount` and `totalQuestions`.
- **Dependencies:** `apps/viewer/src/game-engine/game-store.ts`, `packages/game-core/src/results.ts`.
- **Validation Approach:**
  Add unit/integration tests for 2+ participants across odd and even question counts verifying fair question distribution and expected `accuracyPercent`.

---

### GE-08: Self-Paced Navigation Unexposed in UI & Allows Duplicate Submissions

- **Evidence:**
  - `apps/viewer/src/game-engine/game-store.ts`: `jumpToQuestionSelfPaced` (lines 288–303), `submitAnswer` (lines 158–213)
  - `apps/viewer/src/screens/GameplayScreen.tsx`: no UI controls call `jumpToQuestionSelfPaced`
  - `packages/game-core/src/results.ts`: `calculateResults` (line 35)
  - `apps/viewer/src/screens/ResultsScreen.tsx`: line 80 (`pr.answers.find((a) => a.questionId === q.id)`)
- **Description:**
  1. `jumpToQuestionSelfPaced(index)` is implemented in `useGameStore` but never wired to any UI element in `GameplayScreen`, making `self_paced` mode behave identically to single-player `individual` mode (except skipping `LeaderboardScreen`).
  2. Neither `submitAnswer` nor `jumpToQuestionSelfPaced` checks whether `answers` already contains a record for `(participant.id, question.id)`. If `jumpToQuestionSelfPaced` is invoked for an already-answered question, `submitAnswer` appends a duplicate `AnswerRecord` and adds `pointsEarned` to `participant.score` again. `calculateResults` sums all duplicate records into `totalScore`, while `ResultsScreen` uses `.find()` and only displays the first answer.
- **Impact:**
  Self-paced non-linear navigation is unavailable in the UI, and invoking `jumpToQuestionSelfPaced` enables infinite score farming via duplicate submissions.
- **Severity:** Medium
- **Recommended Solution:**
  Guard `submitAnswer` against duplicate `(participantId, questionId)` entries (either rejecting re-submission or replacing the previous answer and adjusting `participant.score`), and add a question-navigator strip in `GameplayScreen` when `gameMode === 'self_paced'`.
- **Dependencies:** `apps/viewer/src/game-engine/game-store.ts`, `apps/viewer/src/screens/GameplayScreen.tsx`, `packages/game-core/src/results.ts`.
- **Validation Approach:**
  Test calling `jumpToQuestionSelfPaced` on an already-answered index and asserting duplicate `submitAnswer` does not double-count points.

---

### GE-09: Leaderboard & Results Screens Ignore Tie-Aware `rank` from `calculateResults`

- **Evidence:**
  - `packages/game-core/src/results.ts`: `calculateResults` (lines 53–60), `getLeaderboard` (lines 71–73)
  - `apps/viewer/src/screens/LeaderboardScreen.tsx`: lines 6, 17–21
  - `apps/viewer/src/screens/ResultsScreen.tsx`: lines 19–21, 33–58
  - `apps/viewer/src/screens/SessionHistoryScreen.tsx`: lines 93–100
- **Description:**
  `calculateResults` correctly computes tie-aware `rank` (e.g., two tied top scorers both get `rank: 1`, next gets `rank: 3`). However:
  1. `getLeaderboard` in `game-core` is unused, does not compute ranks, and does not handle ties.
  2. `ResultsScreen`, `LeaderboardScreen`, and `SessionHistoryScreen` all render ranks/medals using array index (`i === 0 ? '🥇' : i === 1 ? '🥈' : ...` or `i + 1`), ignoring `pr.rank`. Two tied players are shown as 1st and 2nd instead of tied 1st.
- **Impact:**
  Tied participants are displayed with incorrect ordinal ranks/medals on podiums, leaderboards, and session history.
- **Severity:** Low
- **Recommended Solution:**
  Update `getLeaderboard` in `game-core` to return ranked entries with tie handling (and optional tie-breaker by lower total `responseTimeMs`), and render `pr.rank` in `ResultsScreen`, `LeaderboardScreen`, and `SessionHistoryScreen`.
- **Dependencies:** `packages/game-core/src/results.ts`, `apps/viewer/src/screens/LeaderboardScreen.tsx`, `apps/viewer/src/screens/ResultsScreen.tsx`, `apps/viewer/src/screens/SessionHistoryScreen.tsx`.
- **Validation Approach:**
  Test tied scores in `getLeaderboard` and verify UI renders matching medals/ranks for tied participants.

---

### GE-10: Timer Expiration & Background Drift Discrepancies (Studio Preview vs Viewer)

- **Evidence:**
  - `packages/game-core/src/game-state.ts`: `createTimer`, `tickTimer`, `isTimerExpired` (lines 87–104)
  - `apps/viewer/src/game-engine/game-store.ts`: `tick` (lines 215–232), `togglePause` (lines 234–249)
  - `apps/viewer/src/screens/GameplayScreen.tsx`: RAF loop (lines 62–72)
  - `apps/studio/src/components/editor/QuizPreviewModal.tsx`: timer effect (lines 48–66), `handleSubmit` (lines 90–93)
- **Description:**
  1. **Studio Preview does not auto-submit on timeout:** In `QuizPreviewModal`, when `remainingSeconds` reaches `0`, the interval stops (`clearInterval(timer)`), but `handleSubmit` is not called. The user can still submit an answer after timeout and earn full `basePoints`.
  2. **Tab backgrounding freezes Viewer timer:** `GameplayScreen` ticks only inside `requestAnimationFrame` (`tick(performance.now())`), which browsers throttle/pause when the tab is hidden. `togglePause()` also resets `startedAt: performance.now()` on resume without accounting for any un-ticked time before pause.
  3. **`tickTimer` negative elapsed guard:** `tickTimer` does not clamp `elapsed >= 0`, so if `nowMs < timer.startedAt`, `remainingMs` increases.
  4. **Zero-second timer (`timeLimitSeconds === 0`):** `createTimer(0)` sets `remainingMs: 0`, so `isTimerExpired(createTimer(0))` returns `true` even though `0` means "no timer" per `quiz.schema.ts` (`/** Timer in seconds. 0 means no timer. */`).
- **Impact:**
  Studio preview does not accurately simulate Viewer timeout behavior; Viewer timer can be paused indefinitely by switching browser tabs; `isTimerExpired` misreports `0`-second (untimed) timers as expired.
- **Severity:** Medium
- **Recommended Solution:**
  1. In `QuizPreviewModal`, auto-reveal as timed-out (0 points) when `remainingSeconds` hits `0`.
  2. In `game-core`, have `isTimerExpired` return `false` when `timer.durationSeconds <= 0`, and clamp `elapsed = Math.max(0, nowMs - timer.startedAt)` in `tickTimer`.
  3. In `GameplayScreen`, use a fallback `setInterval` or `visibilitychange` listener to call `tick(performance.now())` when the tab regains focus, and flush `tick(performance.now())` inside `togglePause` before pausing.
- **Dependencies:** `packages/game-core/src/game-state.ts`, `apps/viewer/src/game-engine/game-store.ts`, `apps/viewer/src/screens/GameplayScreen.tsx`, `apps/studio/src/components/editor/QuizPreviewModal.tsx`.
- **Validation Approach:**
  Unit test `isTimerExpired(createTimer(0)) === false` and `tickTimer` with `nowMs < startedAt`. Manually test tab switching in Viewer and timer expiration in Studio Preview.

---

### GE-11: Empty Quiz (`0` Questions) & `finishGame` Double-Save Race Condition

- **Evidence:**
  - `apps/viewer/src/game-engine/game-store.ts`: `startSession` (lines 114–149), `finishGame` (lines 305–327)
  - `apps/viewer/src/screens/GameplayScreen.tsx`: line 93 (`if (!question) return null;`)
- **Description:**
  1. If a loaded quiz has `questions.length === 0`, `startSession` transitions `phase` to `'question'` with `questionOrder: []`. `App.tsx` renders `<GameplayScreen />`, which returns `null`, leaving the user on a blank screen with no exit or finish action.
  2. In `finishGame`, `resultsSaved` is checked before `await saveSessionResults(...)` and only set to `true` after the `await` resolves. Two rapid calls to `finishGame` (e.g., double-clicking Finish) can both pass `!state.resultsSaved` and persist duplicate session records.
- **Impact:**
  Empty quizzes soft-lock the Viewer UI; rapid clicks on Finish can duplicate saved session history entries.
- **Severity:** Medium
- **Recommended Solution:**
  1. Guard `startSession` against `orderedQuestions.length === 0` (either refuse to start or immediately transition to `'results'` / show an error).
  2. Set a synchronous lock or set `resultsSaved: true` optimistically before `await saveSessionResults(...)` (reverting only on error).
- **Dependencies:** `apps/viewer/src/game-engine/game-store.ts`.
- **Validation Approach:**
  Add store tests for `startSession` with 0 questions and concurrent `finishGame()` calls verifying `saveSessionResults` is invoked at most once.

---

### GE-12: `FIBInput` Trims Input Regardless of `normalizeWhitespace: false`

- **Evidence:**
  - `apps/viewer/src/screens/GameplayScreen.tsx`: `FIBInput` (lines 319, 325)
  - `packages/game-core/src/scoring.ts`: `validateFillInTheBlankAnswer` (lines 108–128)
- **Description:**
  `FIBInput` calls `onSubmit({ selectedText: text.trim() })`, stripping leading/trailing whitespace before passing the answer to `validateAnswer`. If a question sets `normalizeWhitespace: false`, leading/trailing spaces are still stripped by the UI. (By contrast, `QuizPreviewModal.tsx` line 97 passes raw `textAnswer`.)
- **Impact:**
  Minor inconsistency between Viewer gameplay, Studio preview, and the `normalizeWhitespace: false` setting.
- **Severity:** Low
- **Recommended Solution:**
  Pass raw `text` to `onSubmit({ selectedText: text })` (keeping `!text.trim()` only for disabling the empty-submit button) so `validateFillInTheBlankAnswer` is the single source of truth for whitespace normalization.
- **Dependencies:** `apps/viewer/src/screens/GameplayScreen.tsx`.
- **Validation Approach:**
  Unit/component test `FIBInput` submitting text with `normalizeWhitespace: false`.

---

## 3. Summary Checklist by Audit Area

| Area                                 | Status           | Notes                                                                                         |
| ------------------------------------ | ---------------- | --------------------------------------------------------------------------------------------- |
| State machine transitions            | **Issues Found** | `GE-01` (`VALID_TRANSITIONS` bypassed; `question -> answer_reveal` illegal)                   |
| Deterministic scoring & time bonuses | **Issues Found** | `GE-03` (unclamped negative `responseTimeMs`; no `basePoints` sanitization)                   |
| Multiple Choice & Image Question     | **Issues Found** | `GE-06` (`shuffleAnswers` ignored); no `image_question` unit test                             |
| True / False                         | **Issues Found** | `GE-02` (missing submission defaults to `'false'`)                                            |
| Multiple Select                      | **Issues Found** | `GE-04` (`0/0` NaN), `GE-05` (partial credit UI), `GE-06` (`shuffleAnswers`)                  |
| Fill in the Blank                    | **Minor Issue**  | `GE-12` (`FIBInput` pre-trims regardless of `normalizeWhitespace`)                            |
| Matching Pairs                       | **Issues Found** | `GE-04` (`0/0` NaN), `GE-05` (partial credit UI), `GE-06` (duplicate `right` values break UI) |
| Individual / Team / Self-paced modes | **Issues Found** | `GE-07` (round-robin per question; no team aggregation), `GE-08` (self-paced nav unexposed)   |
| Timer expiration & 0s timers         | **Issues Found** | `GE-10` (Preview no auto-timeout; RAF background freeze; `isTimerExpired(0) === true`)        |
| Duplicate answer submissions         | **Issues Found** | `GE-08` (no `(participantId, questionId)` dedup in `submitAnswer`/`calculateResults`)         |
| Leaderboard calculations             | **Issues Found** | `GE-09` (`getLeaderboard` unused/unranked; UI ignores `pr.rank` on ties)                      |
| Session completion                   | **Issues Found** | `GE-11` (0-question blank screen; `finishGame` double-save race)                              |
