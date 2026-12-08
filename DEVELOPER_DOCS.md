# Codeforces Tracker - Developer Documentation

## Table of Contents
1. [Project Overview](#project-overview)
2. [Architecture](#architecture)
3. [Getting Started](#getting-started)
4. [Project Structure](#project-structure)
5. [Backend Development](#backend-development)
6. [Frontend Development](#frontend-development)
7. [Shared Types](#shared-types)
8. [Testing](#testing)
9. [Code Quality](#code-quality)
10. [Deployment](#deployment)
11. [Contributing](#contributing)

---

## Project Overview

Codeforces Tracker is a full-stack application for tracking competitive programming statistics from Codeforces. It provides:

- User profile and rating history visualization
- Submission analysis and problem-solving statistics
- Contest performance tracking
- Activity heatmaps
- Modern, responsive UI with premium aesthetics

### Tech Stack

**Backend:**
- FastAPI (Python 3.11+)
- SQLite for caching
- httpx for async HTTP requests
- Pydantic for data validation

**Frontend:**
- React 19 with TypeScript
- Vite for build tooling
- TanStack Query for server state
- Zustand for client state
- Recharts for data visualization
- Tailwind CSS for styling
- Framer Motion for animations

**Shared:**
- TypeScript types package for type safety

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      Codeforces Tracker                      │
├─────────────────────────────────────────────────────────────┤
│  Frontend (React + Vite)          │  Backend (FastAPI)      │
│  ┌─────────────────────────────┐  │  ┌─────────────────────┐ │
│  │ Pages (Features)            │  │  │ Routes              │ │
│  │ Components (UI + Common)    │  │  │ Services            │ │
│  │ Stores (Zustand)            │  │  │ Models (Pydantic)   │ │
│  │ Hooks                       │  │  │ Middleware          │ │
│  │ Lib (API, Utils, Config)    │  │  │ Config              │ │
│  └─────────────────────────────┘  │  └─────────────────────┘ │
│              │                     │              │           │
│              └────────────┬────────┘              │           │
│                           ▼                       ▼           │
│              ┌─────────────────────────────────────────┐    │
│              │        Shared Types Package             │    │
│              │  @cf-tracker/shared-types               │    │
│              └─────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
```

### Data Flow

1. User enters Codeforces handle in frontend
2. Frontend calls backend API via TanStack Query
3. Backend fetches data from Codeforces API (with caching)
4. Backend processes and aggregates statistics
5. Frontend receives typed response and renders UI

---

## Getting Started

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

### Environment Variables

Create `.env` file in root:

```env
# Backend
CACHE_TTL=3600
CF_API_BASE=https://codeforces.com/api
DB_PATH=./data/cf_tracker.db
LOG_LEVEL=INFO
DEBUG=true

# Frontend (Vite handles proxy automatically)
```

---

## Project Structure

```
cf-tracker/
├── .github/workflows/       # CI/CD pipelines
├── backend/                 # FastAPI backend
│   ├── config.py           # Configuration management
│   ├── docs/               # OpenAPI documentation
│   ├── middleware/         # Custom middleware
│   ├── models/             # Pydantic models
│   ├── routes/             # API routes
│   ├── services/           # Business logic
│   ├── utils/              # Utilities
│   └── __init__.py
├── shared-types/           # Shared TypeScript types
│   ├── src/index.ts
│   ├── package.json
│   └── tsconfig.json
├── src/                    # React frontend
│   ├── components/
│   │   ├── ui/            # Reusable UI components
│   │   ├── charts/        # Chart components
│   │   ├── errors/        # Error boundaries
│   │   └── common/        # Common components
│   ├── features/          # Feature-based components
│   │   ├── overview/
│   │   ├── problems/
│   │   ├── contests/
│   │   ├── heatmap/
│   │   ├── settings/
│   │   └── search/
│   ├── hooks/             # Custom React hooks
│   ├── lib/               # Core libraries
│   │   ├── api.ts         # API client
│   │   ├── utils.ts       # Utilities
│   │   └── stats.ts       # Statistics calculations
│   ├── pages/             # Page components
│   ├── stores/            # Zustand stores
│   ├── types/             # Type definitions
│   ├── test/              # Test utilities
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── main.py                 # Backend entry point
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── eslint.config.js
├── .prettierrc
└── README.md
```

---

## Backend Development

### Backend lifecycle

The Vite plugin `vite-plugins/backend-autostart.ts` owns the backend while the dev server runs. It applies only to `vite serve`: before Vite starts listening, the plugin runs `backend_manager.py start --json --timeout <N>` and waits until `GET http://127.0.0.1:8000/health` answers with HTTP 200. Progress is printed as `[backend] ...` lines. When the dev server closes normally (Ctrl+C, or the Vite server shutting down), the plugin runs `backend_manager.py stop --json`, so the backend does not survive the dev server. During a dev-server restart (for example after a config change) the backend keeps running. A force-killed dev server cannot run its cleanup handlers on Windows, so in that case the backend keeps running until `python backend_manager.py stop` is run.

`npm run preview` starts the backend the same way and proxies `/api` to it on port 4173.

The backend listens on port 8000 and the frontend dev server on 5173. Vite proxies `/api` to the backend, so the proxied health endpoint is `GET /api/general/health` while the backend's own endpoint is `GET /health`.

#### Backend manager CLI

`backend_manager.py` is the lifecycle owner for the backend process:

```bash
python backend_manager.py status [--json]
python backend_manager.py start [--json] [--timeout SECONDS]
python backend_manager.py stop [--json]
python backend_manager.py restart
python backend_manager.py monitor
python backend_manager.py logs
```

`status` exits with code 0 when the backend is healthy and 1 otherwise, so it can be used in scripts and health checks. `start` waits for the health check to succeed before it returns and exits 1 if the backend did not become healthy. `monitor` keeps the backend running and restarts it when the process dies. `logs` prints the contents of the log file.

#### State files

- `backend.pid` - PID of the running backend process
- `backend.log` - backend stdout and stderr
- `backend.lock` - lock file that serialises concurrent starts

#### Startup timeout

`CF_TRACKER_BACKEND_START_TIMEOUT` sets how many seconds the dev server waits for the backend to become healthy. It defaults to 60 seconds. Set it before starting the dev server:

```bash
# POSIX shells
CF_TRACKER_BACKEND_START_TIMEOUT=90 npm run dev
```

```powershell
# Windows PowerShell
$env:CF_TRACKER_BACKEND_START_TIMEOUT = "90"
npm run dev
```

### Adding New Endpoints

1. **Define models** in `backend/models/__init__.py`
2. **Add service logic** in `backend/services/`
3. **Create route** in `backend/routes/`
4. **Register router** in `backend/routes/__init__.py`

### Example: Adding a New Endpoint

```python
# backend/models/__init__.py
class NewFeatureRequest(BaseModel):
    param: str

class NewFeatureResponse(BaseModel):
    result: str

# backend/services/new_feature.py
class NewFeatureService:
    async def process(self, param: str) -> NewFeatureResponse:
        # Business logic
        return NewFeatureResponse(result=f"Processed: {param}")

# backend/routes/new_feature.py
from fastapi import APIRouter
from backend.models import NewFeatureRequest, NewFeatureResponse

router = APIRouter(prefix="/new-feature", tags=["new-feature"])

@router.post("/process", response_model=APIResponse[NewFeatureResponse])
async def process(request: NewFeatureRequest):
    service = NewFeatureService()
    result = await service.process(request.param)
    return APIResponse(data=result)

# backend/routes/__init__.py
from backend.routes.new_feature import router as new_feature_router
__all__ = [..., "new_feature_router"]

# main.py (auto-included via routes/__init__.py)
```

### Configuration

All settings in `backend/config.py` using Pydantic Settings:

```python
from backend.config import settings

# Access settings
settings.cache_ttl
settings.cf_api_base
settings.debug
```

### Database

SQLite cache in `backend/services/cache.py`:

```python
from backend.services import cache_service

# Get cached data
data = cache_service.get("key")

# Set cache
cache_service.set("key", {"data": "value"}, ttl=3600)
```

---

## Frontend Development

### Component Structure

```
src/components/
├── ui/              # Atomic, reusable components
│   ├── Button.tsx
│   ├── Card.tsx
│   ├── Input.tsx
│   ├── Badge.tsx
│   ├── Progress.tsx
│   ├── Tooltip.tsx
│   ├── Skeleton.tsx
│   └── Avatar.tsx
├── charts/          # Data visualization
│   └── Charts.tsx
├── errors/          # Error boundaries
│   ├── ErrorBoundary.tsx
│   └── AsyncErrorBoundary.tsx
└── common/          # Composite components
```

### State Management

**Server State** - TanStack Query (React Query):
```typescript
import { useQuery } from '@tanstack/react-query';
import { cfApi } from '@/lib/api';

const { data, isLoading } = useQuery({
  queryKey: ['user', handle],
  queryFn: () => cfApi.getUserInfo(handle),
});
```

**Client State** - Zustand:
```typescript
import { useUserStore } from '@/stores';

const { currentUser, setUser } = useUserStore();
```

### Adding New Pages

1. Create feature folder in `src/features/`
2. Add page component in `src/pages/`
3. Register route in `src/App.tsx`

```typescript
// src/features/overview/OverviewComponents.tsx
export function OverviewStats({ user, stats }) {
  // Component logic
}

// src/pages/Overview.tsx
import { OverviewStats } from '@/features/overview';

export function Overview({ user, stats }) {
  return <OverviewStats user={user} stats={stats} />;
}

// src/App.tsx
const Overview = lazy(() => import('@/pages/Overview').then(m => ({ default: m.Overview })));
```

### Styling

- Tailwind CSS with custom design tokens in `src/index.css`
- CSS variables for theming
- Component variants using `clsx` + `tailwind-merge`

---

## Shared Types

The `@cf-tracker/shared-types` package provides type safety between frontend and backend.

### Usage

```typescript
// Frontend
import type { CFUser, CFSubmission, APIResponse } from '@cf-tracker/shared-types';

// Backend (Python)
# Types are defined in backend/models/__init__.py
# Keep in sync with shared-types
```

### Adding New Types

1. Add to `shared-types/src/index.ts`
2. Build: `cd shared-types && npm run build`
3. Update frontend `package.json` dependency if needed
4. Update backend models to match

---

## Testing

### Frontend Tests

```bash
# Run all tests
npm run test:run

# Run with UI
npm run test:ui

# Run with coverage
npm run test:run -- --coverage
```

### Backend Tests

```bash
# Run all tests
pytest backend/ -v

# Run with coverage
pytest backend/ --cov=backend --cov-report=html
```

### Writing Tests

**Frontend (Vitest + React Testing Library):**
```typescript
// src/test/components.test.tsx
import { renderWithProviders, screen, fireEvent } from '@/test/setup';
import { Button } from '@/components/ui';

describe('Button', () => {
  it('handles click', () => {
    const handleClick = vi.fn();
    renderWithProviders(<Button onClick={handleClick}>Click</Button>);
    fireEvent.click(screen.getByRole('button'));
    expect(handleClick).toHaveBeenCalled();
  });
});
```

**Backend (pytest):**
```python
# backend/tests/test_api.py
import pytest
from httpx import AsyncClient
from main import app

@pytest.mark.asyncio
async def test_health_check():
    async with AsyncClient(app=app, base_url="http://test") as client:
        response = await client.get("/health")
        assert response.status_code == 200
        assert response.json()["status"] == "healthy"
```

---

## Code Quality

### Linting

```bash
# Frontend
npm run lint          # Oxlint
npx prettier --check "src/**/*.{ts,tsx}"

# Backend
ruff check backend/ backend_manager.py backend_lifecycle.py   # Ruff
mypy backend/ backend_manager.py backend_lifecycle.py   # MyPy
```

### Type Checking

```bash
# Frontend
npm run typecheck

# Backend
mypy backend/ backend_manager.py backend_lifecycle.py
```

### Pre-commit Hooks

Install pre-commit:
```bash
pip install pre-commit
pre-commit install
```

---

## Deployment

The deployed platform is a single **Cloudflare Worker** that serves the Vite
build and the API from one origin. The build is `npm run build:worker` and the
deploy is `npx wrangler deploy`. Every operator procedure — the one-time owner
setup, the rollback, the D1 migrations, the backup and restore, the account
deletion, the administrator provisioning, the lost-token recovery and the quota
dashboards — is in [`DEPLOYMENT.md`](DEPLOYMENT.md).

### Docker

Docker is the **native** path, for running the backend on your own machine. It
is not the deploy path.

```bash
# Build image
docker build -t cf-tracker .

# Run container
docker run -p 8000:8000 cf-tracker
```

### Environment Variables (Production)

```env
DEBUG=false
LOG_LEVEL=WARNING
CACHE_TTL=3600
SECRET_KEY=your-secret-key
CORS_ORIGINS=https://yourdomain.com
```

The Worker deployment reads `CLOUDFLARE_API_TOKEN` and `ACCOUNT_ID` from the
environment, and the owner's own credentials come from `CF_OWNER_EMAIL` and
`CF_OWNER_PASSWORD`. There is no session-signing secret: sessions are opaque
random tokens stored hashed. See [`DEPLOYMENT.md`](DEPLOYMENT.md).

---

## Contributing

### Development Workflow

1. Fork the repository
2. Create feature branch: `git checkout -b feature/amazing-feature`
3. Make changes
4. Run tests and linting
5. Commit changes: `git commit -m 'Add amazing feature'`
6. Push to branch: `git push origin feature/amazing-feature`
7. Open Pull Request

### Code Style Guidelines

- Follow TypeScript strict mode
- Use functional components with hooks
- Prefer composition over inheritance
- Write self-documenting code
- Add JSDoc for complex functions
- Keep components small and focused

### Commit Message Format

```
type(scope): description

[optional body]

[optional footer]
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`

### Pull Request Checklist

- [ ] Tests pass
- [ ] Linting passes
- [ ] Type checking passes
- [ ] Documentation updated
- [ ] No breaking changes (or documented)
- [ ] Screenshots for UI changes

---

## Resources

- [FastAPI Documentation](https://fastapi.tiangolo.com/)
- [React Documentation](https://react.dev/)
- [TanStack Query](https://tanstack.com/query/latest)
- [Zustand](https://github.com/pmndrs/zustand)
- [Tailwind CSS](https://tailwindcss.com/)
- [Recharts](https://recharts.org/)
- [Vitest](https://vitest.dev/)
- [Pytest](https://docs.pytest.org/)