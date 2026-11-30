---
name: docker-compose-debug
description: Troubleshooting flow for this repo's Dockerfile and docker-compose.yml — pg_isready healthchecks, Postgres 18 volume paths, compose networking, and rebuild rules. Use when the stack fails to build, start, or connect, when db/app containers are unhealthy, or after changing Docker or compose config.
---

# Docker Compose Debug

Diagnose this repo's two-service stack (`db`: postgres:18-alpine, `app`: NestJS on
node:26-alpine) in this order.

## Start with status, not logs

```bash
npm run compose:health   # docker compose ps — shows health column first
docker compose logs db   # then logs, db before app
docker compose logs app
```

## Common failure modes

**App crashes on boot / "app exited"**
- `app` uses `depends_on: condition: service_healthy` on `db`, whose healthcheck is
  `pg_isready -U $POSTGRES_USER -d $POSTGRES_DB` (5s interval, 10 retries).
- If db is still initializing (first boot runs `db/init/` scripts), the app start is
  delayed or fails once the retries run out. Check `logs db` for init errors before
  blaming the app.

**"dist/main.js not found" / app can't start**
- The image is a two-stage build: `npm ci` → `npm run build` in the build stage, then only
  `package*.json` + `dist/` are copied into the runtime image. A build-stage failure means
  no `dist/` — run `npm run build` locally to see the actual TypeScript error.
- Source is copied, not mounted: **after changing src/ you must rebuild**
  (`docker compose up -d --build app`) — editing files locally does nothing to a running
  container.

**DB volume / init errors**
- Postgres 18 images keep data at `/var/lib/postgresql`; images 17-and-older used
  `/var/lib/postgresql/data`. The compose file already points `pgdata` at the 18 path.
  Switching image major versions against an existing volume fails or misreads data —
  use a fresh volume (`docker compose down -v`, **destroys local data**) or migrate.
- `db/init/*` runs only on a brand-new volume, never on restart.

**Connection refused / ECONNREFUSED to db**
- Inside the compose network the app's `DATABASE_URL` host is `db` (the service name).
  `localhost` inside the app container refers to the container itself. From the host
  machine, `localhost:5432` works because the port is published.

**Compose fails immediately / env errors**
- `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` must come from `.env` — compose
  errors fast when a required variable is unset. Check `.env.example` for the expected keys.

## Clean rebuild

```bash
npm run compose:down
docker compose up -d --build
npm run compose:health
```

`docker compose down` keeps the `pgdata` volume; add `-v` only when the user confirms
dropping local database data.
