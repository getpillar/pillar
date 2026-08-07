# Docker & Deployment

## Development Stack (`docker-compose.yml`)

Six services compose the development environment:

| Service     | Container          | Port      | Purpose                            |
| ----------- | ------------------ | --------- | ---------------------------------- |
| `postgres`  | `pillar-db`        | 5432      | PostgreSQL 16 with WAL archiving   |
| `redis`     | `pillar-redis`     | 6379      | Redis 7 for caching and queues     |
| `db-backup` | `pillar-db-backup` | —         | Daily automated PostgreSQL backups |
| `api`       | `pillar-api`       | 4000      | Fastify API server                 |
| `worker`    | `pillar-worker`    | —         | BullMQ background worker           |
| `web`       | `pillar-web`       | 3000→5173 | React + Vite dev server            |
| `ai`        | `pillar-ai`        | 4100      | PillarAI agent service             |

## Commands

```bash
pnpm docker:dev          # Start development stack
pnpm docker:dev:build    # Start with fresh image builds
pnpm docker:down         # Stop all containers
pnpm docker:logs         # Follow container logs
pnpm docker:prod         # Start production stack
```

## PostgreSQL Configuration

- WAL archiving enabled for point-in-time recovery.
- Health check: `pg_isready -U postgres -d pillar` (10s interval).
- Automated daily backups with 7-day retention (via `postgres-backup-local`).

## Volumes

| Volume                    | Purpose                  |
| ------------------------- | ------------------------ |
| `pillar-postgres-data`    | Database files           |
| `pillar-postgres-archive` | WAL archive for recovery |
| `pillar-postgres-backups` | Daily backup files       |
| `pillar-redis-data`       | Redis persistence        |

## Production (`docker-compose.prod.yml`)

Production compose file uses built images instead of development mode. API and web run from production builds.

## Individual Docker Builds

```bash
pnpm docker:build:api    # Build API image
pnpm docker:build:web    # Build Web image
```

## Caddy Reverse Proxy

A `Caddyfile` is configured for reverse proxying in production. It sits in front of the API and web services.

## Running Without Docker

For local development without Docker, you need PostgreSQL and Redis running locally:

```bash
# Start infrastructure services only
docker compose up -d postgres redis

# Run apps natively
pnpm dev          # Start all apps
# OR individually:
pnpm --filter @pillar/api dev
pnpm --filter @pillar/web dev
pnpm --filter @pillar/ai dev
```

## Environment in Docker

Docker Compose services reference env vars from the root `.env` file via `${VARIABLE:-default}` syntax. Production deployments should inject env vars directly via the orchestrator.
