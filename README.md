# Codeforces Tracker

A modern, full-stack web application for tracking Codeforces competitive programming statistics with premium UI/UX, comprehensive data visualizations, and real-time analytics.

![Codeforces Tracker](https://img.shields.io/badge/Codeforces-Tracker-blue?style=for-the-badge&logo=codeforces)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react)
![FastAPI](https://img.shields.io/badge/FastAPI-0.110-009688?style=flat-square&logo=fastapi)
![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178C6?style=flat-square&logo=typescript)
![Python](https://img.shields.io/badge/Python-3.11-3776AB?style=flat-square&logo=python)
![Tailwind](https://img.shields.io/badge/Tailwind-4.3-06B6D4?style=flat-square&logo=tailwindcss)
![Vite](https://img.shields.io/badge/Vite-5.0-646CFF?style=flat-square&logo=vite)

## Features

### Core Features
- **User Profile & Rating History** - Complete rating progression with interactive charts
- **Submission Analysis** - Detailed breakdown of submissions, verdicts, and patterns
- **Problem Solving Statistics** - Tags, languages, ratings, and solve rates
- **Contest Performance** - Contest history with rating changes and rankings
- **Activity Heatmap** - GitHub-style contribution calendar
- **Advanced Analytics** - Volatility, win rates, streaks, and trends
- **Personalized Practice** - Rating-targeted problems that prioritize weaker tags, with an account-synced queue
- **In-site Problem Solver** - Read statements, edit C++17/Python 3/Java 17 solutions, and run public sample or custom tests
- **Optional Official Submissions** - Submit through the Chrome/Edge companion and get official Codeforces verdicts

### Practice and solve on the tracker

Open **Practice** to adjust the target rating and get recommendations based on your tried problems and weaker topics. Save a queue across signed-in devices, then open any recommendation, queued problem, or problem in history in the built-in solver.

The solver runs public samples and your custom cases in browser workers; code and custom tests stay in this browser, and these local tests do not access hidden tests or produce official verdicts. You can optionally install the Chrome/Edge companion to submit to Codeforces and receive official verdicts without setting it up for ordinary practice. The companion uses your existing Codeforces browser session and does not send source code to the tracker backend. If the tracker backend cannot retrieve a public statement, the site falls back to a reader using only the public problem URL.

### Premium UI/UX
- **Glassmorphism Design** - Multiple glass variants (ethereal, premium, neon)
- **Smooth Animations** - Framer Motion powered transitions
- **Dark/Light Mode** - System preference detection with manual toggle
- **Responsive Design** - Mobile-first, works on all devices
- **Particle Effects** - Interactive background animations
- **Aurora Backgrounds** - Dynamic gradient backgrounds per page

### Developer Experience
- **Full Type Safety** - Shared types between frontend/backend
- **Modular Architecture** - Feature-based folder structure
- **Comprehensive Testing** - Vitest + React Testing Library + pytest
- **Code Quality** - ESLint, Prettier, TypeScript strict, Ruff, MyPy
- **CI/CD Pipeline** - GitHub Actions with Cloudflare Workers deployment
- **API Documentation** - OpenAPI/Swagger + ReDoc

## Tech Stack

### Frontend
- **React 19** with TypeScript
- **Vite** for fast development and building
- **TanStack Query** for server state management
- **Zustand** for client state management
- **Recharts** for data visualizations
- **Tailwind CSS 4** for styling
- **Framer Motion** for animations
- **Lucide React** for icons

### Backend
- **FastAPI** for high-performance API
- **Pydantic** for data validation
- **httpx** for async HTTP requests
- **SQLite** for caching
- **Uvicorn** for ASGI server

### Shared
- **TypeScript types package** for cross-platform type safety

## Quick Start

### Prerequisites
- Node.js 20+
- Python 3.11+
- Git

### Installation

```bash
# Clone repository
git clone <repository-url>
cd cf-tracker

# Install frontend dependencies
npm install

# Install backend dependencies
pip install -r backend/requirements.txt

# Install shared types
cd shared-types && npm install && npm run build && cd ..

# Start development servers
npm run dev
```

`npm run dev` starts the FastAPI backend automatically: a Vite plugin boots the backend on port 8000 and waits for its health check (`GET /health`) to succeed before serving the frontend on http://localhost:5173. The frontend proxies `/api` to the backend, so the proxied health endpoint is `GET /api/general/health`.

On Windows, double-click `start-app.bat` or `start-app.ps1` instead. They start the same way and also open the browser.

To run the two servers yourself, use two terminals:

```bash
# Terminal 1: Backend (port 8000)
python main.py

# Terminal 2: Frontend (port 5173)
npm run dev
```

The backend lifecycle is managed by `backend_manager.py`:

```bash
python backend_manager.py status [--json]
python backend_manager.py start [--json] [--timeout SECONDS]
python backend_manager.py stop [--json]
python backend_manager.py restart
python backend_manager.py monitor
python backend_manager.py logs
```

`status` exits with code 0 when the backend is healthy and 1 otherwise. Set `CF_TRACKER_BACKEND_START_TIMEOUT` (seconds, default 60) to change how long the dev server waits for the backend to become healthy. See [DEVELOPER_DOCS.md](DEVELOPER_DOCS.md) for the full backend lifecycle details.

### Using Docker

```bash
# Build and start
docker-compose up -d --build

# Open http://localhost:8000
```

## Project Structure

```
cf-tracker/
├── .github/workflows/       # CI/CD pipelines
├── backend/                 # FastAPI backend
│   ├── config.py           # Configuration (Pydantic Settings)
│   ├── docs/               # OpenAPI documentation
│   ├── middleware/         # Logging, rate limiting, error handling
│   ├── models/             # Pydantic models (API schemas)
│   ├── routes/             # API route handlers
│   ├── services/           # Business logic (CF API, Cache)
│   ├── utils/              # Logging, timing utilities
│   └── __init__.py
├── shared-types/           # Shared TypeScript types
│   ├── src/index.ts
│   ├── package.json
│   └── tsconfig.json
├── src/                    # React frontend
│   ├── components/
│   │   ├── ui/            # Atomic UI components (Button, Card, Input, etc.)
│   │   ├── charts/        # Chart components (RatingChart, PieChart, etc.)
│   │   ├── errors/        # Error boundaries
│   │   └── common/        # Composite components
│   ├── features/          # Feature-based components
│   │   ├── overview/
│   │   ├── problems/
│   │   ├── contests/
│   │   ├── heatmap/
│   │   ├── settings/
│   │   └── search/
│   ├── hooks/             # Custom React hooks
│   ├── lib/               # Core libraries (API client, utils, stats)
│   ├── pages/             # Page components
│   ├── stores/            # Zustand stores (user, UI, cache)
│   ├── test/              # Test utilities and setup
│   ├── types/             # TypeScript type definitions
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── main.py                 # Backend entry point
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── eslint.config.js
├── .prettierrc
├── DEVELOPER_DOCS.md
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
└── README.md
```

## API Endpoints

### Users
| Endpoint | Description |
|----------|-------------|
| `GET /api/user/{handle}` | Basic user info |
| `GET /api/user/{handle}/rating` | Rating history |
| `GET /api/user/{handle}/submissions` | Recent submissions |
| `GET /api/user/{handle}/stats` | Aggregated statistics |

### Accounts
| Endpoint | Description |
|----------|-------------|
| `POST /api/auth/register` | Create an account and sign in |
| `POST /api/auth/login` | Sign in |
| `POST /api/auth/logout` | End the session |
| `GET /api/auth/me` | The signed-in account |
| `GET /api/auth/friends` | The account's friend list |
| `POST /api/auth/friends` | Add a Codeforces handle to the account's friend list |
| `DELETE /api/auth/friends/{friend_handle}` | Remove a handle from the account's friend list |
| `GET /api/auth/saved-handles` | The account's saved handles |
| `POST /api/auth/saved-handles` | Save a handle for the account |
| `DELETE /api/auth/saved-handles/{handle}` | Remove a saved handle |
| `GET /api/auth/preferences` | The account's appearance preferences |
| `PUT /api/auth/preferences` | Replace the account's appearance preferences |

### Application-level friend lists

Friend lists belong to the **signed-in account** and are **one-directional**: adding
`tourist -> petr` does not add `petr -> tourist`. They are stored in the platform's own
database — D1 when the platform is deployed, SQLite natively — and are unrelated to the
`friendOfCount` value that Codeforces reports on a profile.

- The list holds at most 50 handles per account.
- Adding requires an existing Codeforces handle; a handle that no longer resolves stays in the
  list and is shown as unavailable.
- The list needs a session: it is **not** addressable by a URL handle, and one account can
  neither read nor change another account's list.

### General
| Endpoint | Description |
|----------|-------------|
| `GET /health` | Health check |
| `GET /api/version` | API version info |
| `GET /general/contests` | All contests |
| `GET /general/problems` | Problemset |
| `GET /general/problems/{contest_id}/{index}/statement` | Sanitized public statement and sample tests |
| `GET /general/cache/stats` | Cache statistics |
| `POST /general/cache/clear` | Clear cache |

### Documentation
- **Swagger UI**: `/docs` (development)
- **ReDoc**: `/redoc` (development)
- **OpenAPI JSON**: `/openapi.json`

## Configuration

### Backend (.env)

```env
# Application
APP_NAME=Codeforces Tracker
APP_VERSION=1.0.0
DEBUG=true
ENVIRONMENT=development

# Server
HOST=0.0.0.0
PORT=8000

# Codeforces API
CF_API_BASE=https://codeforces.com/api
CF_API_TIMEOUT=30
CF_API_MIN_REQUEST_INTERVAL=2.0

# Cache
CACHE_TTL=3600
CACHE_MAX_SIZE=10000
DB_PATH=./data/cf_tracker.db

# CORS
CORS_ORIGINS=["http://localhost:5173", "http://localhost:3000"]

# Logging
LOG_LEVEL=INFO
LOG_FORMAT=json

# Rate Limiting
RATE_LIMIT_ENABLED=true
RATE_LIMIT_REQUESTS=100
RATE_LIMIT_WINDOW=60

# Security
SECRET_KEY=change-me-in-production
ACCESS_TOKEN_EXPIRE_MINUTES=30
```

### Deployment (.env.cloudflare)

The Worker deployment reads two more variables from the environment, and the owner's own
credentials come from two more. Keep them in a **gitignored** `.env.cloudflare` — never in this
file, and never on a command line, where they would land in the shell history.

```env
# The Cloudflare CLI reads both of these.
CLOUDFLARE_API_TOKEN=
ACCOUNT_ID=

# The inputs to the administrator-provisioning command and to the legacy
# friend-list migration.
CF_OWNER_EMAIL=
CF_OWNER_PASSWORD=
```

There is **no session-signing secret**: sessions are opaque random tokens stored hashed, so
nothing secret needs provisioning or rotating. See [`DEPLOYMENT.md`](DEPLOYMENT.md) for the
procedures.

### Frontend (Vite Config)

The frontend proxies `/api/*` to `http://localhost:8000` automatically in development.

## Testing

### Frontend

```bash
# Run tests
npm run test:run

# Run with UI
npm run test:ui

# Run with coverage
npm run test:run -- --coverage
```

### Backend

```bash
# Run tests
pytest backend/ -v

# Run with coverage
pytest backend/ --cov=backend --cov-report=html
```

## Code Quality

```bash
# Frontend linting
npm run lint          # Oxlint
npx prettier --check "src/**/*.{ts,tsx,json,md}"

# Frontend type checking
npm run typecheck

# Backend linting
ruff check backend/ backend_manager.py backend_lifecycle.py   # Ruff
mypy backend/ backend_manager.py backend_lifecycle.py   # MyPy
```

## Deployment

The deployed platform is a single **Cloudflare Worker** that serves the Vite build and the API
from one origin — there is no CORS and no second host to keep alive. The live URL is
`https://cf-tracker.spike-python.workers.dev`.

The Worker runs on the **Cloudflare Workers Free plan with no payment method on file**: the
recurring cost is $0 and there is no path to a surprise invoice. When a quota is exhausted the
account is suspended rather than billed, and the platform degrades rather than dies — a refused
Codeforces request is answered from the cache with an `X-CF-Stale: 1` header.

```bash
# Build the frontend and the Worker bundle
npm run build:worker

# Deploy
npx wrangler deploy
```

Every operator procedure — the one-time owner setup, the rollback, the D1 migrations, the backup
and restore, the account deletion, the administrator provisioning, the lost-token recovery and the
quota dashboards — is in **[`DEPLOYMENT.md`](DEPLOYMENT.md)**.

### What this platform does not have

- **No email is ever sent.** There is no verification and no password reset, so a forgotten password
  means a **new** account — and that new account does **not** inherit the old one's friend list.
- No payments, no advertising and no account-deletion button.
- No admin screens: the cache-admin endpoints answer 404 for anybody who is not the administrator.
- No card on file anywhere.

### Docker

Docker is the **native** path, for running the backend on your own machine. It is not the deploy
path.

```bash
# Build image
docker build -t cf-tracker .

# Run container
docker run -p 8000:8000 cf-tracker
```

### Production Checklist

- [ ] Set `DEBUG=false`
- [ ] Set secure `SECRET_KEY`
- [ ] Configure `CORS_ORIGINS` for production domain
- [ ] Set `LOG_LEVEL=WARNING`
- [ ] Use reverse proxy (nginx) with SSL
- [ ] Configure proper caching headers
- [ ] Set up monitoring and alerting

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines on:
- Reporting bugs
- Suggesting features
- Pull request process
- Coding standards
- Testing requirements

## License

MIT License - see [LICENSE](LICENSE) for details.

## Acknowledgments

- [Codeforces API](https://codeforces.com/api) for providing the data
- [Recharts](https://recharts.org/) for beautiful charts
- [Tailwind CSS](https://tailwindcss.com/) for utility-first styling
- [Framer Motion](https://www.framer.com/motion/) for smooth animations
- [Lucide](https://lucide.dev/) for beautiful icons
