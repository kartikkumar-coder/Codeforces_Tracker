# Practice training roadmap

For the next product and commercial priorities, see the
[product growth roadmap](docs/product-growth-roadmap.md).

## Phase 1 — Daily training (implemented)

- Provide a stable daily checklist for 30, 60 or 90 minute sessions using the selected topic, level and rating.
- Schedule spaced reviews with explicit Again, Hard, Good and Easy ratings.
- Record, edit, resolve and reopen mistakes, with recoverable tab-local drafts.
- Explain recommendations using the available evidence and preserve manual targets.
- Keep browser data scoped to the account and profile, with explicit guest import and safe storage recovery.

## Phase 2 — Adaptive training and cross-device sync (implemented)

### Adaptive difficulty

- Offer an optional adaptive target based on recent accepted attempts, self-reported practice and review ratings. Explain the signals and confidence in plain language.
- Keep manual targets authoritative. Let the learner opt in, return to manual or automatic mode, and retain the preference across levels and profiles.
- Use bounded, deterministic adjustments. Treat sparse, missing or stale evidence conservatively. Avoid raising difficulty on repeated failures or counting duplicate submissions twice.
- Keep plans stable after starting. Apply new recommendations to previews and explicitly rebuilt plans. Never treat self-reported practice as Codeforces acceptance.

### Cross-device training sync

- Offer explicit account sync for plans, review schedules, journal entries and preferences. Keep guest and offline use available. Explain what is uploaded and let users disable sync.
- Use authenticated, account-scoped storage with SQLite and D1 migrations. Enforce input limits and ownership on the server. Keep journal contents private and out of logs.
- Preserve existing browser records through an explicit import. Reconcile changes with revision checks, retain local edits on conflict or failure, and provide a clear retry or resolution path.
- Propagate edits and deletions safely across devices. Handle sign-out and profile changes without leaking data. Leave password recovery and existing account queues intact.

## Phase 3 — Goal based learning paths

- Let learners choose a rating or topic goal and a weekly study budget. Show prerequisite ordered steps and explain the next lesson.
- Offer an optional 10–15 minute diagnostic with up to five questions. Save partial results locally and keep quiz answers separate from judged problem mastery.
- Preserve manual topic choices and started daily plans. Show unavailable practice problems and support guests.
- Include goals in optional account sync with revision checks. Preserve goals when older clients update training, and keep diagnostic answers in the browser.

See the [Phase 3 guide](docs/phase-3-learning-paths.md) for behavior and verification.

## Phase 4 — Contest preparation and upsolving (implemented)

- Add local timed practice sessions with start, pause and finish controls, followed by a review of unsolved problems.
- Connect follow-up work to existing review and journal flows. Keep real Codeforces virtual contest integration outside the first release.
- Verify timer recovery, duplicate attempts, incomplete history and keyboard access.

See the [Phase 4 guide](docs/phase-4-contest-preparation.md) for the local session workflow and limits.

## Phase 5 — Progress insights and training adjustments (implemented)

- Summarize topic coverage, review completion and judged results with date ranges and sample sizes.
- Explain suggested changes and let learners accept or dismiss them. Keep self-reports separate from judged results.
- Verify counts and rates for empty, duplicate and stale histories. Preserve journal privacy.

See the [Phase 5 guide](docs/phase-5-progress-insights.md) for metric definitions, suggestions and limits.

## Phase 6 — Practice home and next action (implemented)

- Show the next task and a way to resume the saved daily plan from the top of Practice.
- Keep goals, insights and tools available in a section that can be expanded. Preserve manual choices and started plans.

See the [Phase 6 guide](docs/phase-6-practice-home.md).

## Phase 7 — Interactive concept lessons (implemented)

Add worked examples, short checks and explanations to the existing study material. Keep quiz results separate from judged mastery.

See the [Phase 7 guide](docs/phase-7-interactive-lessons.md).

## Phase 8 — Better problem discovery (implemented)

Rank a broad problem pool with explanations, filters and manual overrides. Handle incomplete history honestly.

See the [Phase 8 guide](docs/phase-8-problem-discovery.md).

## Phase 9 — Guided solving (implemented)

Offer optional progressive hints, custom tests and reflection from the solver. Preserve drafts and confirmed submission.

See the [Phase 9 guide](docs/phase-9-guided-solving.md).

## Phase 10 — Recall and spaced review (implemented)

Add recall prompts, follow up work and manageable queues with pause and reschedule controls.

See the [Phase 10 guide](docs/phase-10-spaced-review.md).

## Phase 11 — Contest strategy training (implemented)

Add strategy goals, checkpoints and post contest review to local timed sessions.

See the [Phase 11 guide](docs/phase-11-contest-strategy.md).

## Phase 12 — Practice across languages (implemented)

Improve C++, Python and Java templates, examples and feedback within the existing solver.

See the [Phase 12 guide](docs/phase-12-language-practice.md).

## Phase 13 — Weekly dashboard and reminders (implemented)

Connect goals, results and upcoming work with optional reminders and quiet hours.

See the [Phase 13 guide](docs/phase-13-weekly-dashboard.md).

## Phase 14 — Optional peer study (implemented)

Add voluntary challenges and shareable goals with explicit access controls and private notes.

See the [Phase 14 guide](docs/phase-14-peer-study.md).

## Phase 15 — Reliability and performance (implemented)

Measure and improve loading, recovery, accessibility and security across the learning flows.

See the [Phase 15 guide](docs/phase-15-platform-quality.md).

## Verification and release

1. Add deterministic model, API, migration and UI regression tests. Cover empty, sparse, dense, stale and conflicting data, manual targets, offline retry, profile switches and keyboard/reduced-motion access.
2. Run focused checks, then full frontend and backend suites, type checks, lint, architecture checks, build and study references. Exercise controlled browser fixtures and SQLite/D1 parity.
3. Merge each phase through a green pull request and verify its production deployment and read-only health routes.
4. Record actual results, limitations and deployment links. Keep production verification read-only and protect credentials.

## Release record

- Phase 1 was merged in [PR 32](https://github.com/kartikkumar-coder/Codeforces_Tracker/pull/32). Its [production workflow](https://github.com/kartikkumar-coder/Codeforces_Tracker/actions/runs/51940761011) succeeded, and the health and Practice routes returned HTTP 200.
- Phase 2 implementation and verification details are in the [training guide](docs/phase-2-training.md). The release follows the same gated migration and Worker deployment workflow.
