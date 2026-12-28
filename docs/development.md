# Development guide

Use the [README](../README.md#run-locally) to install dependencies and start the app. The [deployment runbook](deployment.md) covers the production Worker and D1. Account email setup is documented under [password recovery](password-recovery.md) and [notifications](notifications.md).

Use Node 24.15 or newer in the Node 24 release line for local development and
CI. Node 22.22.2 or newer in the Node 22 line and Node 26 or newer are also
supported by the test dependencies. Run `node --version` before installing.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/app/` | Application composition, navigation and workspace shell |
| `src/features/` | Feature pages, components, models, styles and colocated tests |
| `src/shared/` | Reusable UI, hooks, API access, theme and state |
| `src/testing/` | Shared test setup, mocks and fixtures |
| `src/**/__tests__/` | Tests colocated with the code they exercise |
| `backend/` | FastAPI routes, services, authentication, storage and tests |
| `worker.py`, `worker-crypto.js` | Cloudflare runtime entry points |
| `migrations/` | D1 schema migrations |
| `shared-types/` | TypeScript types shared with the frontend |
| `browser-extension/` | Optional Codeforces submission companion |
| `scripts/` | Build, verification and operator utilities |
| `vite-plugins/` | Local backend lifecycle integration |

## Local backend

`npm run dev` starts the FastAPI backend through the Vite plugin. The frontend is available on port 5173 and proxies `/api` to port 8000. The backend health endpoint is `/health` and the proxied endpoint is `/api/general/health`.

The backend manager also supports manual operation.

```bash
python backend_manager.py status --json
python backend_manager.py start --json
python backend_manager.py logs
python backend_manager.py stop --json
```

Use `restart` to restart the process and `monitor` to keep it running. The Vite plugin normally stops the backend when the dev server exits. After a forced termination, use the stop command if the process remains running.

Set `CF_TRACKER_BACKEND_START_TIMEOUT` to change the startup timeout in seconds. It defaults to 60. On Windows, the optional launchers in [scripts/windows](../scripts/windows) expect the virtual environment in `venv/`.

Copy `.env.example` to `.env` when local settings need overriding. Keep credentials in the environment or ignored local files. Session tokens are opaque and stored hashed. The reserved `SECRET_KEY` setting does not sign sessions.

## Making changes

- Add API routes under `backend/routes/` and register them in the application entry point. Put reusable logic in `backend/services/` and storage operations behind the interfaces in `backend/storage/`.
- Add workspace pages to the relevant `src/features/` directory. Keep feature-specific components, models and tests nearby. Server requests use the shared API client and TanStack Query.
- Practice material and selection logic live under `src/features/practice/`. Include regression tests when changing recommendations or study content.
- The [Phase 1 training workflow](phase-1-training.md) describes daily plans, review scheduling and browser-local journal storage.
- Put reusable code in `src/shared/` and keep it independent of app and feature modules. Feature models and study content should stay independent of UI components. `npm run check:architecture` checks these boundaries. Use the `@/` alias for cross-directory imports.
- Build `shared-types/` after changing its exports with `npm --prefix shared-types run build`.
- Keep database changes compatible with the native SQLite and Worker D1 paths. Add a migration under `migrations/` when needed.

## Verification

```bash
npm run lint
npm run check:architecture
npm run typecheck
npm run test:run
npm run test:study-references
npm run test:language-examples
npm run test:runners
npm run test:operations
python -m pytest backend/ -q
npm run build
```

Install Python test tools with `python -m pip install pytest pytest-asyncio httpx`. The study reference checks require a GNU C++17 compiler and use `g++` by default. Set `CXX` to use another compatible compiler.

The runner helper tests require Python and a JDK 17 or newer. The language
examples also require Java, Python and a C++17 compiler. See
[code runner isolation](runner-isolation.md) for browser checks and regeneration.

The CI workflow also runs Ruff and MyPy. To run those locally, install them and use the same commands as CI.

```bash
python -m pip install ruff mypy
ruff check backend/ main.py backend_manager.py
mypy backend/
```

The browser motion fixture in `scripts/review-motion-browser.mjs` exercises the built application with controlled responses. See the [historical workspace review](archive/workspace-review.md) for its original results.

## Deployment

Production uses a Cloudflare Worker serving the frontend and API, D1 storage, and a Durable Object for upstream pacing. The [deployment runbook](deployment.md) covers the build, migrations, rollback and recovery procedures. The native Docker image is a local FastAPI and SQLite option.
