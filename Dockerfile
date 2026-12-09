# npm 11 wrote the lock file, and npm 10 (the version in node 22) cannot read
# it back: it resolves vitest 5 against a manifest that pins vitest 2. The
# image therefore uses the same npm major as the lock file.
FROM node:24-alpine AS frontend

WORKDIR /app

# The root manifest depends on `file:./shared-types`, so the shared package
# has to exist before npm resolves the lock file.
COPY package.json package-lock.json ./
COPY shared-types ./shared-types
RUN npm ci

RUN npm --prefix shared-types ci && npm --prefix shared-types run build

# The image builds the frontend itself. The Docker context does not carry a
# `dist/` directory, so an image that expected one could never be built.
COPY . .
RUN npm run build


FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
COPY --from=frontend /app/dist ./dist

# The build context excludes `data/`, so the native SQLite database has no
# directory to live in and the application cannot start without it.
RUN mkdir -p /app/data

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
