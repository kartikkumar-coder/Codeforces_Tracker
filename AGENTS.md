# Working in this repository

Work in Codex using the user's selected GPT-6 Luna Extra High model. Complete the work yourself. Do not delegate or change models unless the user explicitly asks. Follow the current request and any higher-priority instructions.

## Start every task

1. Read this file and any more specific AGENTS.md files on the paths you will edit.
2. Confirm the repository root, branch and git status. Inspect existing changes and preserve them.
3. Read the relevant code, tests and documentation. Trace the current user flow and data ownership before choosing an approach.
4. State a short plan for nontrivial work. Define the requested behavior, acceptance criteria, likely edge cases and verification commands.
5. Keep credentials, private account data and local environment files out of output and commits.

## Feature workflow

Use this loop for each feature the user requests. Adapt the depth to the change while covering every requirement.

### 1. Plan

- Translate the request into observable behavior and a clear learner or user journey.
- Inspect existing components, models, APIs, storage and tests. Reuse established conventions and avoid unrelated restructuring.
- Identify loading, empty, error, retry, permission, accessibility and persistence states where relevant.
- For asynchronous work, consider stale responses, profile switches, cancellation and repeated actions.
- List the files and tests that will change. Resolve routine implementation choices independently within scope.

### 2. Implement

- Make focused changes in small, coherent steps. Keep existing behavior and user-selected settings intact.
- Keep feature logic in feature models, UI in components and shared utilities independent of features.
- Add or update regression tests alongside the implementation. Use controlled fixtures and mock external services.
- If storage changes, check migration, account isolation, deletion and both SQLite and D1 behavior where applicable.
- Preserve password recovery and other unrelated functionality. Do not expose secrets or perform real account writes during testing.

### 3. Review

- Inspect the diff as a reviewer. Check each acceptance criterion against the actual code.
- Look for data loss, duplicate actions, stale state, incorrect counters, unsafe defaults and regressions.
- Check keyboard access, focus, responsive layout and reduced motion for UI changes.
- Fix confirmed issues and add a test that would have caught each one. Repeat the review after material fixes.

### 4. Test and verify

- Run focused tests first. Diagnose failures, fix the cause and rerun them.
- Run broader checks appropriate to the affected areas. Run full suites serially to avoid fixture and port contention.
- For UI changes, use local controlled browser fixtures when practical. Check desktop, mobile, keyboard and reduced motion.
- For warnings, compare with an unchanged base revision when needed. Report new warnings separately from pre-existing ones.
- Check the final diff and git status. Report exact test results, limitations and any checks that could not run.

### 5. Finish

- Keep changes scoped to the request. Do not discard unrelated work.
- Commit an atomic change when repository instructions or the user require it. Inspect the staged diff first.
- Do not deploy, merge, push or make real account writes without explicit authorization. If deployment is authorized, verify the deployed result with safe checks.

## Repository checks

Run commands from the repository root in PowerShell. Use npm.cmd when PowerShell blocks npm.ps1.

~~~powershell
npm.cmd run typecheck
npm.cmd run check:architecture
npm.cmd run lint
npm.cmd run test:run
npm.cmd run build
~~~

For backend changes or full validation, use an isolated temporary database for tests.

~~~powershell
python -m pytest backend/ -q
python -m ruff check backend/ main.py backend_manager.py
python -m mypy backend/
~~~

For Practice changes, the focused workflow tests and browser fixture are available below.

~~~powershell
npm.cmd run test:run -- src/features/practice/__tests__/training-workflow.test.tsx src/features/practice/__tests__/daily-training.test.ts src/features/practice/__tests__/review-scheduler.test.ts
python scripts/review-training-browser.py
node scripts/report-bundle-chunks.mjs
~~~

Build before running the browser fixture. It requires Python Playwright and Chromium. Set CHROME_PATH if needed. Study reference checks require a GNU C++17 compiler.

~~~powershell
npm.cmd run test:study-references
~~~

If the Windows compiler is too old, run the reference check in Ubuntu on WSL with a compatible compiler.

## Reference

The [Phase 1 Practice guide](docs/phase-1-training.md) describes the daily plan, spaced review, journal and browser-local storage. Commit 83ec3b3 contains the implementation and its regression tests.
