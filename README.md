<p align="center">
  <img src="docs/images/cover.svg" alt="CF Tracker — competitive programming workspace" width="100%">
</p>

<p align="center">
  <a href="https://cf-tracker.spike-python.workers.dev/"><strong>Open CF Tracker</strong></a>
  · <a href="#features">Features</a>
  · <a href="#run-locally">Run locally</a>
  · <a href="#project-guide">Project guide</a>
</p>

<p align="center">
  <a href="https://github.com/kartikkumar-coder/Codeforces_Tracker/actions/workflows/ci-cd.yml"><img src="https://github.com/kartikkumar-coder/Codeforces_Tracker/actions/workflows/ci-cd.yml/badge.svg" alt="CI/CD status"></a>
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white" alt="Python 3.11">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
</p>

CF Tracker is a competitive programming workspace for exploring Codeforces performance and turning it into a focused practice plan. Look up a public handle to explore the dashboard, then study a topic and work through recommended problems.

## Features

### Explore your standing

View rating history, rank progress, contest results, solving patterns and activity over time. Public profiles can be explored without signing in to CF Tracker.

![Standing dashboard with rating trajectory and rank progress](docs/images/standing.png)

### Follow a guided practice path

Choose a topic and study level, read the lesson, and work through a large set of relevant problems. Recommendations use your available Codeforces history and selected target. Signed-in users can keep a practice queue across devices.

![Dynamic programming study material and mastery levels](docs/images/practice.png)

### Solve in the workspace

Read problem statements, edit C++17, Python 3 or Java 17 solutions, and run sample or custom tests in the browser. Local tests use the cases you provide or the public samples. For official verdicts, the optional [Codeforces Companion](browser-extension/README.md) submits through your existing Codeforces browser session after confirmation.

### Manage your account

Optional accounts support a synced practice queue, notifications and password recovery. Email delivery requires a configured provider for self-hosted instances. See [Password recovery](docs/password-recovery.md) and [Notifications](docs/notifications.md).

Screenshots show the public deployment with the profile avatar replaced by the project mark. Profile data can change over time.

## Run locally

### Prerequisites

- Node.js 24 and npm
- Python 3.11 available as `python`
- GNU C++17 compiler for the study reference tests

### Start the app

```bash
git clone https://github.com/kartikkumar-coder/Codeforces_Tracker.git
cd Codeforces_Tracker
npm ci
npm --prefix shared-types ci
npm --prefix shared-types run build
python -m venv venv
```

Activate the virtual environment before installing Python dependencies.

```powershell
.\venv\Scripts\Activate.ps1
```

On macOS or Linux, use `source venv/bin/activate` instead.

```bash
python -m pip install -r backend/requirements.txt
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite starts the local FastAPI backend on port 8000. The app needs network access to fetch public Codeforces data. On Windows, use `npm.cmd` if PowerShell blocks the npm script shim.

For a container-based local run, use `docker compose up --build` and open http://localhost:8000.

## Architecture

```mermaid
flowchart LR
  Browser["React / Vite workspace"] --> API["Tracker API"]
  API --> CF["Codeforces public API"]
  API --> Store["Account and practice storage"]
  API --> Mail["Email provider"]
  Browser -. "Optional, confirmed submission" .-> Companion["Browser companion"]
  Companion --> Judge["Codeforces"]
```

The native backend uses FastAPI and SQLite. Production serves the frontend and Python API from a Cloudflare Worker, with D1 for storage and a Durable Object for global upstream pacing. The companion is optional and keeps submission source out of the tracker backend.

## Development checks

```bash
npm run lint
npm run typecheck
npm run test:run
npm run test:study-references
python -m pip install pytest pytest-asyncio httpx
python -m pytest backend/ -q
npm run build
```

The study reference checks invoke `g++` by default. Set `CXX` to another compatible compiler if needed. Linux or WSL is useful when the Windows compiler is too old.

## Project guide

Browse the [documentation index](docs/README.md) or use the links below.

| Resource | What you will find |
| --- | --- |
| [Developer documentation](docs/development.md) | Architecture, API and development details |
| [Deployment runbook](docs/deployment.md) | Cloudflare Worker, D1 and deployment operations |
| [Password recovery](docs/password-recovery.md) | Recovery flow and email configuration |
| [Notifications](docs/notifications.md) | Notification configuration and behavior |
| [Browser companion](browser-extension/README.md) | Optional Chrome and Edge setup |
| [Contributing](CONTRIBUTING.md) | How to report issues and propose changes |
| [Security](SECURITY.md) | Private vulnerability reporting |

## Contributing

Bug reports, focused improvements and documentation changes are welcome. Read the [contribution guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md) before opening a pull request.

## License

This repository does not currently include a license file. Contact the maintainer for permission to reuse or redistribute the project.
