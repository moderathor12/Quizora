# Quizora Desktop 2.0 — User Acceptance Test (UAT)

**Release Candidate Builds (Use These for Testing):**
- Studio: `dist/rc-2.0.0/quizora-studio.exe`
- Viewer: `dist/rc-2.0.0/quizora-viewer.exe`

*(Do not overwrite `dist/windows/`. These RC builds are staged separately for acceptance testing.)*

---

## Manual Test Checklist

### 1. Launching Studio and Viewer
- [ ] Run `dist/rc-2.0.0/quizora-studio.exe`.
  - **Expected:** Opens cleanly with no console window, displays the **Quizora Studio** logo, `v2.0.0` badge, crisp sidebar icons, and Dashboard cards.
- [ ] Run `dist/rc-2.0.0/quizora-viewer.exe`.
  - **Expected:** Opens cleanly with no console window, displays the **Quizora Viewer** logo, `Offline Ready` badge, Welcome screen, and any previous Recent Quizzes / Recent Sessions (without exposing raw Windows paths).
- [ ] Toggle Dark / Light theme in both applications (sun/moon icon in the top-right toolbar).
  - **Expected:** Colors, text contrast, borders, buttons, and icons remain clean and legible in both themes.

---

### 2. Creating and Saving a Quiz in Studio
- [ ] On the **Dashboard**, enter a quiz title (e.g., `UAT Sample Quiz`) and click **+ Create Quiz**.
  - **Expected:** Opens directly in the **Quiz Editor** with all 3 panels visible (Questions list, Editor canvas, Inspector) and both toolbars accessible.
- [ ] Edit Question 1 prompt and options (e.g., Multiple Choice with 2+ options and mark one **Correct**), then click **Apply Question Changes**.
- [ ] Select a second question type from the dropdown (e.g., **True / False**), click **+ Add Question**, edit its prompt and correct answer, and click **Apply Question Changes**.
- [ ] Click **Save** in the Editor sub-toolbar (or press `Ctrl+S`).
  - **Expected:** Top status badge reads **Saved**. No error dialogs or clipped controls.

---

### 3. Exporting a `.quizx` File
- [ ] With `UAT Sample Quiz` open in the **Quiz Editor**, click **Export**.
  - **Expected:** Native Windows Save File dialog opens.
- [ ] Choose a location (e.g., Desktop or a test folder) and save as `uat-sample.quizx`.
  - **Expected:** File is created at the chosen path with `.quizx` extension and no error toast appears.

---

### 4. Importing a `.quizx` File
- [ ] In **Quizora Studio**, go to **Dashboard** or **Quiz Library** and click **Import .quizx** (or **Import**).
  - **Expected:** Native Windows Open File dialog opens.
- [ ] Select `uat-sample.quizx` (or `fixtures/quizx/all-question-types.quizx`).
  - **Expected:** Quiz imports without error, appears in **Quiz Library** / **Recent Quizzes**, and opens in the **Quiz Editor** with all question text, options, and settings preserved.
- [ ] *(Optional)* Import `uat-sample.quizx` a second time.
  - **Expected:** Duplicate import succeeds cleanly without ID conflicts or overwriting the original quiz.

---

### 5. Opening the Exported File in Viewer
- [ ] In **Quizora Viewer**, click **Open Quiz File**.
  - **Expected:** Native Windows Open File dialog opens.
- [ ] Select `uat-sample.quizx`.
  - **Expected:** Transitions to **Quiz Info** showing the quiz title, question count badge, estimated duration badge, Participant/Team Name field, Game Mode selector, and visible **Back** / **Start Presentation** buttons.

---

### 6. Completing a Multi-Question Quiz
- [ ] Click **Start Presentation**.
  - **Expected:** Question 1 appears with progress label (`Question 1 / N`), score (`Score: 0 pts`), progress bar, countdown timer ticking down, and all answer options fully visible.
- [ ] Select an answer (click option or press number key `1`, `2`, etc.).
  - **Expected:** Selected answer is evaluated immediately, feedback banner shows correctness + points earned + explanation (if set), and **Next Question** button is visible.
- [ ] Click **Next Question** (or press `Enter`) and answer all remaining questions.
  - **Expected:** Timer resets for each question, progress bar advances, score accumulates deterministically, and no options or controls are clipped.

---

### 7. Checking Results and Leaderboard
- [ ] Complete the last question and advance to the final screen.
  - **Expected:** **Presentation Results** displays Final Score, Accuracy (`%`), Correct / Incorrect counts, Avg Response time, **Leaderboard** with your participant/team name and score, **Open Another Quiz**, and **Restart Quiz**.
- [ ] Click **Home** in the top toolbar to return to the Welcome screen.
  - **Expected:** Welcome screen shows your newly completed session under **Recent Sessions**.

---

### 8. Restarting the Applications & Verifying Persistence
- [ ] Close **Quizora Studio** completely and relaunch `dist/rc-2.0.0/quizora-studio.exe`.
  - **Expected:** `UAT Sample Quiz` (and any imported quizzes) still appear in **Dashboard** and **Quiz Library** with all questions, options, and settings intact.
- [ ] Close **Quizora Viewer** completely and relaunch `dist/rc-2.0.0/quizora-viewer.exe`.
  - **Expected:** `uat-sample.quizx` remains in **Recent Quizzes** (filename only, no raw Windows path) and the completed session remains in **Recent Sessions** with its score.

---

## Known Limitations

- **Native file picker interaction not yet manually verified:** Studio and Viewer native Windows Open/Save file dialogs (`rfd::FileDialog`) were not interactively clicked through during automated QA and should be verified in Steps 3, 4, and 5 above.
- **DPI scaling coverage:** Automated visual QA was performed on **Windows 10 Home 22H2 at 150% DPI** (`144` dpi). **100%** and **125%** DPI scaling are **untested**. *(Windows 11 is also untested on this host.)*
- **Unsigned executables:** Both RC executables are unsigned (no Authenticode certificate configured). Windows SmartScreen warnings may appear on launch.
- **No separate `Save As` button in Studio:** Studio uses SQLite **Save** for the active workspace quiz and **Export .quizx** to save a portable copy to another location.

---

## Test Sign-Off

- **Tester:** ______________________
- **Date:** ______________________
- **OS / Display Scaling:** ______________________
- **Result:** [ ] Approved for release  [ ] Changes requested
- **Notes / Issues Found:**
