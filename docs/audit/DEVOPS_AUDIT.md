# Quizora — DevOps & Release Engineering Audit

**Auditor:** Agent 10 (DevOps & Release Engineering)  
**Date:** 2026-12-08  
**Scope:** `.github/workflows/*`, root `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint/Prettier configs, app/package manifests (`apps/*`, `packages/*`), Tauri build/release configs (`apps/viewer/src-tauri/*`), Playwright config, CI reliability, GitHub Pages deployment, Windows builds, release versioning, build artifacts, dependency update strategy, and repository hygiene.

---

## Executive Summary

Quizora has a solid monorepo foundation (`pnpm-workspace.yaml`, TypeScript strict mode, `HashRouter` for GitHub Pages, separate `ci.yml`, `deploy-studio.yml`, and `build-viewer.yml` workflows). However, **CI gates currently mask failures**, **Tauri's dev configuration has a port mismatch (`5173` vs `1420`)**, **release versions diverge (`1.0.0` in JS vs `0.1.0` in Tauri/Rust)**, and **reproducibility/hygiene gaps** (`Cargo.lock` missing, unfrozen installs in release/deploy workflows, Prettier failing on 62 files, no E2E/lint/format checks in CI) create high risk for releases.

### Findings Summary

| ID        | Severity     | Area                     | Summary                                                                                                                                     |
| :-------- | :----------- | :----------------------- | :------------------------------------------------------------------------------------------------------------------------------------------ |
| DEVOPS-01 | **Critical** | CI Reliability           | `ci.yml` masks Rust test failures (`\|\| cargo check`) and lockfile drift (`\|\| pnpm install`)                                             |
| DEVOPS-02 | **Critical** | Tauri Dev/Build          | `tauri.conf.json` `devUrl` (`5173`) mismatches Vite dev port (`1420`)                                                                       |
| DEVOPS-03 | **High**     | Release Versioning       | JS manifests at `1.0.0` vs Tauri/Cargo at `0.1.0`; `viewer-v*` tag not validated                                                            |
| DEVOPS-04 | **High**     | Release & Deploy CI      | `build-viewer.yml` & `deploy-studio.yml` use unfrozen `pnpm install`, skip tests, and lack `permissions` scoping in `build-viewer.yml`      |
| DEVOPS-05 | **High**     | Reproducibility          | Missing `apps/viewer/src-tauri/Cargo.lock` prevents deterministic Rust/Tauri builds                                                         |
| DEVOPS-06 | **High**     | CI Coverage & Formatting | CI skips `lint`, `format:check`, and `test:e2e`; 62 files fail Prettier; `packages/*` lack `lint` scripts                                   |
| DEVOPS-07 | **Medium**   | GitHub Pages             | `deploy-studio.yml` lacks `actions/configure-pages@v5`, `apps/studio/index.html` uses `/favicon.svg`, and deployment is not gated on CI     |
| DEVOPS-08 | **Medium**   | Windows DX & Tooling     | Root `package.json` scripts fail when `pnpm` is only available via `corepack pnpm`; `pnpm/action-setup@v3` `version: 8` vs `packageManager` |
| DEVOPS-09 | **Medium**   | Dependencies & Caching   | No Dependabot/Renovate or vulnerability audits; no `rust-cache` in Windows CI                                                               |
| DEVOPS-10 | **Medium**   | Windows Packaging        | `tauri.conf.json` has `fs.scope.allow: ["**"]`, unsigned Windows installers, and no offline WebView2 / non-admin NSIS settings              |
| DEVOPS-11 | **Low**      | TypeScript Config        | `tsconfig.base.json` embeds lib defaults (`noEmit: false`), requiring apps to override                                                      |
| DEVOPS-12 | **Low**      | Repo Hygiene             | Missing `.gitattributes` for LF enforcement on Windows; `test-results/` is gitignored (verified clean in git)                               |

### Local Verification Snapshot

Commands executed during this audit (Windows PowerShell):

- `corepack pnpm -r typecheck`: **Passed** (exit `0` across all 7 TypeScript workspace projects).
- `corepack pnpm -r lint`: **Passed** (exit `0`, but only `apps/studio` and `apps/viewer` define a `lint` script; all 5 `packages/*` have none).
- `corepack pnpm -r test`: **Passed** (exit `0`: `quiz-schema` 11, `game-core` 5, `shared-types` 2, `quizx-core` 5, `studio` 3, `viewer` 2).
- `corepack pnpm format:check`: **Failed** (exit `1`: Prettier reported style issues in 62 files).
- `corepack pnpm typecheck` (root script): **Failed** (exit `1`: `'pnpm' is not recognized` when `pnpm` is not shimmed globally outside `corepack`).
- `git ls-files test-results` / `git ls-files "*dist*"`: **Empty** (neither `test-results/` nor `dist/` is tracked in Git; `.gitignore` excludes them).
- `Test-Path apps/viewer/src-tauri/Cargo.lock`: **`False`** (no Cargo lockfile exists).

---

## Detailed Findings

### DEVOPS-01: CI Silently Masks Rust Test Failures and Lockfile Drift

- **Severity:** Critical
- **Evidence:**
  - `.github/workflows/ci.yml` line 22: `run: pnpm install --frozen-lockfile || pnpm install`
  - `.github/workflows/ci.yml` line 37: `run: cargo test --no-default-features || cargo check`
- **Description:** Both commands use shell `||` fallbacks that convert hard failures into passing steps. If `pnpm-lock.yaml` is out of sync with `package.json`, CI silently falls back to an unfrozen install. More dangerously, if `cargo test --no-default-features` fails due to a broken unit test or test compilation error, CI falls back to `cargo check` and reports `verify-rust` as green.
- **Impact:** Broken Rust unit tests and out-of-date lockfiles pass pull-request and `main`/`develop` CI undetected, eroding confidence in CI signals.
- **Recommended solution:**
  1. Replace line 22 with `run: pnpm install --frozen-lockfile`.
  2. Replace line 37 with `run: cargo test --no-default-features --locked` (once `Cargo.lock` is committed; `cargo test --no-default-features` immediately).
- **Dependencies:** `pnpm-lock.yaml` must be kept in sync; `apps/viewer/src-tauri/Cargo.lock` should be committed before adding `--locked`.
- **Validation approach:** Intentionally introduce a failing assertion in a Rust unit test or desync `pnpm-lock.yaml` on a test branch and verify both CI jobs fail.

---

### DEVOPS-02: Tauri `devUrl` Port Mismatch (`5173` vs `1420`)

- **Severity:** Critical
- **Evidence:**
  - `apps/viewer/src-tauri/tauri.conf.json` line 7: `"devUrl": "http://localhost:5173"`
  - `apps/viewer/package.json` line 8: `"dev": "vite --port 1420"`
  - `apps/viewer/vite.config.ts` lines 8–9: `server: { port: 1420, strictPort: true }`
- **Description:** Tauri's `beforeDevCommand` (`pnpm dev`) launches Vite on port `1420` with `strictPort: true`, while `tauri.conf.json` instructs Tauri to load `http://localhost:5173`.
- **Impact:** Running `tauri dev` for Quizora Viewer fails to load the frontend (blank window / connection refused on `5173`).
- **Recommended solution:** Update `apps/viewer/src-tauri/tauri.conf.json` `build.devUrl` to `"http://localhost:1420"`.
- **Dependencies:** None.
- **Validation approach:** Run `corepack pnpm --filter @quizora/viewer tauri dev` on Windows and verify the Tauri desktop window loads the Viewer UI from `http://localhost:1420`.

---

### DEVOPS-03: Release Version Mismatch (`1.0.0` vs `0.1.0`) and Unchecked Release Tags

- **Severity:** High
- **Evidence:**
  - Root `package.json`, `apps/studio/package.json`, `apps/viewer/package.json`, and `packages/*/package.json` all declare `"version": "1.0.0"`.
  - `apps/viewer/src-tauri/tauri.conf.json` line 3 declares `"version": "0.1.0"`.
  - `apps/viewer/src-tauri/Cargo.toml` line 3 declares `version = "0.1.0"`.
  - `.github/workflows/build-viewer.yml` triggers on `viewer-v*` tags and sets `releaseName: 'Quizora Viewer ${{ github.ref_name }}'` without checking or syncing `tauri.conf.json` or `Cargo.toml`.
- **Description:** The desktop installer and Rust binary report version `0.1.0` while the npm workspace packages report `1.0.0`, and tag-based releases do not validate version alignment.
- **Impact:** Windows MSI/NSIS installers display `0.1.0` in Add/Remove Programs regardless of the Git tag (e.g., `viewer-v1.0.0`), and future MSI upgrades can fail if `tauri.conf.json` `version` is not incremented.
- **Recommended solution:** Align `tauri.conf.json` and `Cargo.toml` versions with `apps/viewer/package.json`, add a release-bump script (or Changesets), and add a pre-build validation step in `build-viewer.yml` that verifies `${GITHUB_REF_NAME#viewer-v}` matches `tauri.conf.json` `version` and `Cargo.toml` `version` when triggered by a tag.
- **Dependencies:** Team decision on whether Studio and Viewer share a single monorepo version or version independently.
- **Validation approach:** Run `build-viewer.yml` via `workflow_dispatch` or tag push and inspect the MSI/NSIS installer properties and GitHub Release draft title.

---

### DEVOPS-04: Release & Deploy Workflows Skip Frozen Lockfiles, Tests, and Explicit Permissions

- **Severity:** High
- **Evidence:**
  - `.github/workflows/build-viewer.yml`: line 22 runs `pnpm install` (unfrozen); no `pnpm typecheck`, `pnpm lint`, `pnpm test`, or `cargo test` steps; no `permissions:` block (relies on repo default `GITHUB_TOKEN` permissions while `tauri-apps/tauri-action@v0` requires `contents: write`).
  - `.github/workflows/deploy-studio.yml`: line 33 runs `pnpm install` (unfrozen); runs `build:packages` and `build:studio` without running `typecheck` or `test`.
- **Description:** Production deployment and Windows release workflows do not enforce lockfile integrity or run verification checks before publishing artifacts.
- **Impact:** Unpinned transitive dependency drift between CI and release builds, risk of releasing broken builds via `workflow_dispatch` or direct `main` pushes, and overly broad default `GITHUB_TOKEN` permissions in `build-viewer.yml`.
- **Recommended solution:**
  1. Use `pnpm install --frozen-lockfile` in both `build-viewer.yml` and `deploy-studio.yml`.
  2. Add `permissions: { contents: write }` at the top of `build-viewer.yml`.
  3. Run `pnpm typecheck`, `pnpm test`, and `cargo test --no-default-features --locked` in `build-viewer.yml` before `tauri-action`, and run `pnpm typecheck && pnpm test` (or gate on `CI` workflow completion) in `deploy-studio.yml`.
- **Dependencies:** `pnpm-lock.yaml` and `Cargo.lock` up to date.
- **Validation approach:** Trigger both workflows via `workflow_dispatch` and confirm frozen install, test steps, and token permissions in GitHub Actions logs.

---

### DEVOPS-05: Missing `Cargo.lock` for Quizora Viewer

- **Severity:** High
- **Evidence:**
  - `Test-Path apps/viewer/src-tauri/Cargo.lock` returned `False`.
  - `git ls-files apps/viewer/src-tauri/` lists `Cargo.toml`, `build.rs`, `tauri.conf.json`, `icons/*`, and `src/*`, with no `Cargo.lock`.
  - `apps/viewer/src-tauri/Cargo.toml` uses SemVer ranges (`tauri = "2"`, `rusqlite = "0.31"`, `zip = "2"`, `base64 = "0.22"`).
- **Description:** Without a committed `Cargo.lock` for the binary crate (`quizora-viewer`), Cargo resolves fresh crate versions on every CI and release build.
- **Impact:** Non-reproducible Windows desktop builds; upstream crate releases can break `verify-rust` or `build-viewer.yml` without any repository change.
- **Recommended solution:** Generate `apps/viewer/src-tauri/Cargo.lock` (`cargo generate-lockfile` or `cargo check`), commit it to Git, and pass `--locked` to `cargo test` and Tauri release builds.
- **Dependencies:** Rust toolchain.
- **Validation approach:** Run `cargo test --no-default-features --locked` in `apps/viewer/src-tauri` and confirm it passes without modifying `Cargo.lock`.

---

### DEVOPS-06: CI Omits Lint, Formatting, and E2E Tests; 62 Files Fail Prettier

- **Severity:** High
- **Evidence:**
  - `.github/workflows/ci.yml` `verify-ts` runs `build:packages`, `typecheck`, `test`, `build:studio`, `build:viewer`, but omits `pnpm lint`, `pnpm format:check`, and `pnpm test:e2e`.
  - `corepack pnpm format:check` failed locally with exit code `1` (`Code style issues found in 62 files`, including 53 source/config/doc files and 9 `docs/audit/*.md` files).
  - `packages/{quiz-schema,quizx-core,game-core,shared-types,ui}/package.json` have no `lint` script, so `corepack pnpm -r lint` only checks `apps/studio` and `apps/viewer`.
- **Description:** Formatting, package-level ESLint checks, and cross-app Playwright E2E tests (`tests/e2e/`) are not gated in CI.
- **Impact:** Style regressions accumulate across the codebase, shared packages are never linted, and end-to-end Studio-to-Viewer regressions can reach `main`.
- **Recommended solution:**
  1. Add `lint` scripts to all `packages/*/package.json`.
  2. Run `corepack pnpm format` to normalize existing files, then add `pnpm lint` and `pnpm format:check` to `ci.yml`.
  3. Add an `e2e` job in `ci.yml` that builds packages/apps, installs Playwright Chromium (`pnpm exec playwright install --with-deps chromium`), runs `pnpm test:e2e`, and uploads `playwright-report/` / `test-results/` on failure.
- **Dependencies:** Dedicated formatting cleanup commit before enabling `format:check` as a required check.
- **Validation approach:** Run `corepack pnpm lint`, `corepack pnpm format:check`, and `corepack pnpm test:e2e` locally and in CI.

---

### DEVOPS-07: GitHub Pages Deployment Lacks `configure-pages`, Subpath-Safe Favicon, and CI Gating

- **Severity:** Medium
- **Evidence:**
  - `.github/workflows/deploy-studio.yml` lines 35–38 sets `VITE_BASE_URL: /${{ github.event.repository.name }}/` manually without `actions/configure-pages@v5`.
  - `apps/studio/index.html` line 5 uses `<link rel="icon" type="image/svg+xml" href="/favicon.svg" />`.
  - `apps/studio/src/app/App.tsx` uses `HashRouter` (verified suitable for GitHub Pages SPA routing).
- **Description:** Hardcoding `/${{ github.event.repository.name }}/` breaks if a custom domain is configured on GitHub Pages, whereas `actions/configure-pages@v5` dynamically provides `base_path`. Additionally, `/favicon.svg` in `apps/studio/index.html` points to the domain root rather than `%BASE_URL%favicon.svg` (or `./favicon.svg`).
- **Impact:** Missing favicon on GitHub Pages project subpaths and brittle base-path handling if repository name or custom domain changes.
- **Recommended solution:** Add `actions/configure-pages@v5` in `deploy-studio.yml`, derive `VITE_BASE_URL` from `steps.pages.outputs.base_path`, update `apps/studio/index.html` line 5 to `href="%BASE_URL%favicon.svg"`, and run `pnpm typecheck && pnpm test` before `pnpm build:studio`.
- **Dependencies:** GitHub Pages enabled in repository settings.
- **Validation approach:** Run `VITE_BASE_URL=/Quizora/ corepack pnpm build:studio` and inspect `apps/studio/dist/index.html` to confirm all asset and favicon links resolve under `/Quizora/`.

---

### DEVOPS-08: Windows Developer Experience & `pnpm` Invocation Inconsistency

- **Severity:** Medium
- **Evidence:**
  - Root `package.json` scripts (lines 7–20) call bare `pnpm` (e.g., `"typecheck": "pnpm -r typecheck"`, `"build": "pnpm build:packages && pnpm build:studio"`).
  - `playwright.config.ts` lines 18, 24 and `README.md` lines 26–39 use `corepack pnpm`.
  - Locally on Windows, `corepack pnpm typecheck` failed with `'pnpm' is not recognized as an internal or external command`, whereas `corepack pnpm -r typecheck` succeeded.
  - Root `package.json` specifies `"packageManager": "pnpm@8.15.1"` and `"engines": { "node": ">=18.0.0", "pnpm": ">=8.0.0" }`, while workflows use `pnpm/action-setup@v3` with `version: 8` and `node-version: 20` (and `README.md` says `tested on Node 24`).
- **Description:** When `pnpm` is invoked via `corepack pnpm` without `corepack enable`, root `package.json` scripts that shell out to `pnpm` fail on Windows. Meanwhile, CI `pnpm/action-setup@v3` specifies `version: 8` instead of deferring to `packageManager: "pnpm@8.15.1"`.
- **Impact:** Broken root scripts on fresh Windows setups and minor toolchain version drift between local, README, and CI environments.
- **Recommended solution:** Document `corepack enable` as a prerequisite in `README.md` (and align Node version guidance to `20.x` LTS), and upgrade `pnpm/action-setup` to `v4` without a redundant `version: 8` input so `packageManager` is the single source of truth.
- **Dependencies:** None.
- **Validation approach:** Run `corepack enable` on Windows and execute `pnpm typecheck`, `pnpm build`, and `pnpm test:e2e`.

---

### DEVOPS-09: No Dependency Update Strategy, Vulnerability Audits, or Rust CI Caching

- **Severity:** Medium
- **Evidence:**
  - `.github/` contains only `workflows/{ci.yml, build-viewer.yml, deploy-studio.yml}`; no `dependabot.yml` or `renovate.json` exists.
  - No workflow runs `pnpm audit` or `cargo audit`.
  - `verify-rust` (`ci.yml`) and `build-windows` (`build-viewer.yml`) do not cache Rust `target/` or Cargo registries (`Swatinem/rust-cache@v2`).
- **Description:** npm, Cargo, and GitHub Actions dependencies have no automated update cadence or CVE checks, and Windows Rust jobs recompile heavy native crates (including `rusqlite` with `bundled` SQLite and `tauri`) from scratch every run.
- **Impact:** Slow Windows CI/release builds and unmonitored security advisories in dependencies.
- **Recommended solution:** Add `.github/dependabot.yml` for `npm`, `cargo` (`/apps/viewer/src-tauri`), and `github-actions`; add `Swatinem/rust-cache@v2` to `verify-rust` and `build-viewer.yml`; add `pnpm audit --audit-level=high` (or scheduled security workflow).
- **Dependencies:** `Cargo.lock` committed for `cargo` Dependabot and cache key stability.
- **Validation approach:** Confirm cache hits on a second `verify-rust` CI run and verify Dependabot configuration in GitHub repository settings.

---

### DEVOPS-10: Tauri Windows Packaging, `fs` Scope, and Installer Configuration Gaps

- **Severity:** Medium
- **Evidence:**
  - `apps/viewer/src-tauri/tauri.conf.json` lines 34–38: `"fs": { "scope": { "allow": ["**"] } }`.
  - `apps/viewer/src-tauri/tauri.conf.json` lines 40–57: `"targets": "all"` (overridden in `build-viewer.yml` via `--bundles nsis,msi`).
  - No `bundle.windows` configuration (no `webviewInstallMode`, no `nsis.installMode`, no code-signing configuration in `build-viewer.yml`).
- **Description:**
  1. `fs.scope.allow: ["**"]` is overly permissive.
  2. Default Tauri Windows installers require internet access if WebView2 is missing (default `downloadBootstrapper`) and may prompt for UAC elevation, which is problematic on offline/locked-down classroom Windows PCs.
  3. Installers are unsigned, triggering Windows SmartScreen warnings.
- **Impact:** Installation friction on target classroom Windows machines and broader-than-necessary filesystem scope.
- **Recommended solution:**
  1. Restrict `fs` scope in `tauri.conf.json` and Tauri 2 capabilities to `$APPDATA/**` and user-chosen files.
  2. Configure `bundle.windows.webviewInstallMode` (`offlineInstaller` or `embedBootstrapper` for offline classrooms) and `bundle.windows.nsis.installMode: "currentUser"` for non-admin installs.
  3. Add Windows Authenticode signing secrets in `build-viewer.yml` when a code-signing certificate is provisioned.
- **Dependencies:** Coordination with Desktop/Security audits on Tauri 2 `capabilities/*.json`.
- **Validation approach:** Build `--bundles nsis,msi` on `windows-latest` and test installation on a clean, offline, non-admin Windows 10/11 VM.

---

### DEVOPS-11: `tsconfig.base.json` Embeds Library Defaults Overridden by Apps

- **Severity:** Low
- **Evidence:**
  - `tsconfig.base.json` lines 9, 12–15: `"allowImportingTsExtensions": false`, `"noEmit": false`, `"declaration": true`, `"declarationMap": true`, `"sourceMap": true`.
  - `apps/studio/tsconfig.json` and `apps/viewer/tsconfig.json` override `"noEmit": true` and `"allowImportingTsExtensions": true` while duplicating `target`, `lib`, `module`, `strict`, etc.
- **Description:** Apps must explicitly override `noEmit: false` in `tsconfig.base.json` so `tsc && vite build` does not emit `.js`/`.d.ts` files into `apps/*/src`.
- **Impact:** Minor configuration duplication and risk of accidental build output in `src/` if a new app forgets to override `noEmit`.
- **Recommended solution:** Set `"noEmit": true` in `tsconfig.base.json` and put `"noEmit": false`, `"declaration": true`, `"declarationMap": true`, `"sourceMap": true` in a shared `tsconfig.lib.json` extended by `packages/*/tsconfig.json`.
- **Dependencies:** None.
- **Validation approach:** Run `corepack pnpm build:packages && corepack pnpm typecheck` and verify `packages/*/dist` is generated while `apps/*/src` stays clean.

---

### DEVOPS-12: Repository Hygiene — Missing `.gitattributes` for Windows LF Enforcement

- **Severity:** Low
- **Evidence:**
  - `.prettierrc.json` line 9 enforces `"endOfLine": "lf"`.
  - No `.gitattributes` file exists in the repository root.
  - `.gitignore` lines 2, 24–25 exclude `dist/`, `test-results/`, and `playwright-report/` (verified via `git ls-files` that none are committed to Git).
- **Description:** While `.gitignore` properly prevents `test-results/`, `playwright-report/`, `dist/`, and `src-tauri/target/` from being tracked, the lack of `.gitattributes` causes Git on Windows (with `core.autocrlf=true`) to check out CRLF line endings, conflicting with Prettier's `endOfLine: "lf"`.
- **Impact:** False-positive Prettier failures for Windows developers.
- **Recommended solution:** Add `.gitattributes` with `* text=auto eol=lf` and binary rules for `*.png`, `*.ico`, `*.icns`, and `*.quizx`.
- **Dependencies:** None.
- **Validation approach:** Refresh working tree line endings (`git add --renormalize .` in a clean branch) and verify `corepack pnpm format:check` has no CRLF-only diffs on Windows.
