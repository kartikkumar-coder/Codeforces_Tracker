# Working in this repository

This file is read by every agent that works on this repository, including the
subagents you dispatch. Read it before dispatching anything.

## The two hard limits

1. **The provider allows about 40 requests per minute** on the NVIDIA NIM key.
   Every subagent turn is a request, so the fan-out width — not the number of
   agents you dispatch in total — is what breaches the limit.
2. **The harness kills a subagent that goes quiet.** With the settings below it
   waits four hours instead of thirty minutes, but a killed agent still produces
   nothing, so the orchestrator must notice and resume it.

Both are handled by configuration **and** by the rules below. The configuration
removes the traps; the rules remove the waste.

## The configuration that is already applied

`~/.config/opencode/opencode.json` carries a `background_task` block:

| Setting | Value | Why |
|---|---|---|
| `defaultConcurrency` | 4 | a safe fan-out width against the 40 req/min key |
| `providerConcurrency` | `{"nim": 4}` | the plugin **queues** the excess rather than rejecting it, so a fifth agent waits instead of failing |
| `modelConcurrency` | `{"nim/minimaxai/minimax-m3.1-flash": 4}` | the same cap, keyed on the model actually in use |
| `staleTimeoutMs` | 4 hours | an agent doing a long, careful turn is not killed |
| `messageStalenessTimeoutMs` | 4 hours | same |
| `taskTtlMs` | 8 hours | a long job may live |
| `taskCleanupDelayMs` | 7 days | a finished transcript survives, so the watchdog can still read it |
| `maxToolCalls` | 400 | a long job is not cut off by its tool budget |

The plugin's `categories` block runs the implementation lanes (`deep-low`,
`visual-engineering`, `unspecified-high`, `quick`, `writing`) at **medium**
reasoning and keeps **max** for `ultrabrain`. A shorter trace means a shorter
turn, fewer tokens per request and fewer requests per minute — the same lever
as a lower concurrency cap, and it costs nothing in quality for code that is
already specified precisely.

`.agents/apply_config.py` re-applies these settings, backs the file up first,
and validates the result against the plugin's own JSON schema. Run it after any
change to the config, and after an opencode upgrade.

**These settings load at startup: restart opencode after changing them.**

## Dispatching a subagent

### The rules, each one earned

1. **One production file per agent.** An agent given two files gets cut off
   partway and leaves the first one half-written.
2. **The brief carries the code, not a pointer to it.** Put the exact shape,
   the exact code and the exact names in the brief. An agent that has to
   derive the shape spends its turn reading and then runs out of turn.
3. **The brief says what it must NOT touch.** Two agents editing one file
   produce a corrupted file, and a resumed agent has overwritten a file it was
   told to leave alone.
4. **The agent runs ONE verification command: its own targeted test, plus the
   type checker for its language.** The full suite is the orchestrator's job,
   run serially. Several agents running the full suite at once contend for the
   same ports and the same fixtures.
   **The code in the brief must already pass that command.** A brief whose
   inline code does not type-check hands the agent a defect to find, and the
   agent that only runs the test suite will not find it.
5. **A fresh agent beats a resumed one** for producing code: a resume carries
   the whole session history into the new turn. Resume only to finish a
   specific, named remainder.

### The brief template

```
1. TASK
<one sentence: the one file and the one behaviour>

2. EXPECTED OUTCOME
<the artefact, in one or two sentences>

3. REQUIRED TOOLS
<read, edit, write, grep and the one shell command it may run>

4. MUST DO
**FIRST ACTION: call the `todowrite` tool with N items, then work through them.
If a turn ends with items pending, CONTINUE - the harness will resume you.
Do NOT stop with work undone.**
<the exact code to write, inline>
<the exact new tests, named>
<the exact verification command, and the type checker for the language>

5. MUST NOT DO
<the files it must not touch, and the rules that keep the diff clean>

6. CONTEXT
<what already exists, the facts it needs, and what the change is for>
```

### After every dispatch: verify the FILES, not the notice

A completion notice is a claim. The filesystem is the evidence. For every job:

```
python .agents/dispatch.py open <id> --agent <category> --expect <file> --verify "<command>"
python .agents/dispatch.py bind <id> <session-id>
python .agents/dispatch.py check
```

`check` reads the session database and prints one verdict per job:

| Verdict | Meaning | What to do |
|---|---|---|
| `LANDED` | the expected files are on disk | run the verify command, then `close` |
| `NO-OUTPUT` | the agent produced no assistant text | resume it with the same brief |
| `SILENT` | the agent went quiet for over two minutes | resume it with the same brief |
| `ACTIVE` | the agent is still working | wait |
| `GONE` | the transcript was purged | judge by the files alone; do not resume |
| `UNBOUND` | the session id was never recorded | bind it |

Run `check` every few minutes instead of waiting for the harness notice. A
silent agent is noticed in seconds rather than at the stale timeout, and a
resume costs one turn.

### The retry ladder

1. **The agent produced nothing.** Resume the SAME session with the same brief
   plus one line: *"The previous turn ended without writing. Start with the
   first edit."*
2. **It produced nothing again.** Dispatch a FRESH agent with a tighter brief:
   the same task, the exact code, and no background reading. Keep the code
   inline; that is the variable that matters.
3. **It produced something that does not compile or does not pass.** Resume
   it with the EXACT error output and the exact remaining change. Do not
   re-brief the whole task.
4. **Two agents have failed on the same file.** Take the work yourself. The
   task is small enough that the orchestrator can finish it faster than the
   agent can be re-taught.

### The failure signatures and what they mean

| Signature | Cause | Action |
|---|---|---|
| No file written, no assistant text | the turn was cut | resume, then tighten the brief |
| A file written but half-done | the turn was cut mid-edit | check the diff, finish it yourself or resume |
| `429 Too Many Requests` | the fan-out exceeded 40 req/min | the plugin now queues; if it recurs, lower the concurrency cap in `apply_config.py` |
| The agent rewrote a file it was told to leave alone | the brief named the file | restore it with `git checkout --`, and name the forbidden files more explicitly |
| An agent ran the full suite | the brief did not forbid it | forbid it explicitly; the full suite is the orchestrator's |

## The orchestrator's own rules

* **Run the full suite SERIALLY**, once per wave, after the agents are done.
* **Check `git status` and the diff before every commit.** Agents write while
  you are testing them.
* **Commit one atomic commit per task**, with the message the plan names.
* **The deployment's own gates are the real ones**: the unit suite proves the
  code, and the live platform proves the deployment. A refactor is not done
  until the live platform has been redeployed and re-verified.

## Phase 1 Practice workflow used in Codex

This records the workflow that produced `83ec3b3` on
`codex/phase-1-training`. Use the same sequence for similar feature work and
follow the user's current scope for commits, deployment and account writes.

1. **Inspect and plan.** Read `AGENTS.md`, check `git status` and the current
   branch, and inspect the existing Practice flow and persistence APIs.
   Identify the learner workflow, data ownership and acceptance criteria.
   The Phase 1 plan covered daily sessions, spaced review, a mistake journal
   and explanations for recommendations. Keep existing targets and account
   queues intact.
2. **Review the design.** When delegation is authorized, ask read-only agents
   to review the learning path, storage contracts and test risks. Keep the
   fan-out within the configured limit. The existing queue supported
   saved/solved state only, so Phase 1 used separate browser-local training
   data with explicit guest import. Record that cross-device sync is absent.
3. **Implement in owned slices.** Give each coding agent one production file,
   exact interfaces and code, forbidden files, named tests and one targeted
   verification command. The scheduler, journal UI and model tests were
   delegated. The orchestrator implemented storage, planning and integration.
   Check the actual files and diffs after each handoff. Use the dispatch
   watchdog when the OpenCode session database is available. Never invent a
   session ID for another tool's agents.
4. **Integrate and challenge.** Connect the new controls to the existing
   lesson and problem bank. Have a read-only reviewer inspect the integrated
   flow. Fix confirmed issues and add regressions. The review caught stale
   journal edits, draft replacement, oversized problem names, lost review
   completion and profile-scoped delayed queue updates. Preserve unsaved
   drafts in session storage when available.
5. **Test controlled fixtures.** Exercise empty and dense pools, target
   clamping and restoration, due boundaries, grading revisions, failed storage
   and retry, cross-tab edits, delayed responses and profile switches. Mock
   account APIs. Run focused tests first, then run the full suite serially
   after agents finish. Check `git status` and the diff before committing.
6. **Verify the build and warning provenance.** Run the checks below. Compare
   lint and build output against an unchanged `git archive` of the base with
   the same dependencies. `node scripts/report-bundle-chunks.mjs` identifies
   the large module groups. Test the built UI in Chromium with fixture-only
   API responses, keyboard navigation, mobile width and reduced motion.
7. **Review and report.** Inspect the staged diff, commit the task atomically
   when appropriate, and report exact results and limitations. Phase 1 stayed
   local. No deployment, merge or real account writes were performed.

### Phase 1 verification commands

```powershell
npm.cmd run typecheck
npm.cmd run check:architecture
npm.cmd run lint
npm.cmd run test:run -- src/features/practice/__tests__/training-workflow.test.tsx src/features/practice/__tests__/daily-training.test.ts src/features/practice/__tests__/review-scheduler.test.ts
npm.cmd run test:run
npm.cmd run build
python scripts/review-training-browser.py
node scripts/report-bundle-chunks.mjs
python -m pytest backend/ -q
python -m ruff check backend/ main.py backend_manager.py
python -m mypy backend/
```

Use isolated temporary database paths for backend tests. The browser script
requires Python Playwright and Chromium. Set `CHROME_PATH` if needed. The
GNU C++17 references were checked in Ubuntu on WSL with
`node scripts/test-study-references.mjs`.

The final run passed 476 frontend tests, 335 backend tests with one skipped,
and 20 C++ references. Desktop and mobile browser checks passed with no API
writes. Typecheck, architecture, lint and build passed. The 10 lint warnings
and large entry and Solve chunks were present on the base revision. The
Practice chunk grew from 60.81 kB to 92.17 kB before gzip. Browser-local data
does not sync across devices, and simultaneous cross-tab writes remain a
best-effort operation.
