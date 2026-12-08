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

## Production AWS Architecture (AWS-1)

In production on AWS, Pillar uses a decoupled edge architecture:

- **CloudFront CDN + S3 for React SPA**: Built static assets (`apps/web/dist`) are hosted in a private Amazon S3 bucket via Origin Access Control (OAC). Content-hashed assets (`/assets/*`) are cached for 1 year (`immutable`), while `index.html`, `sw.js`, and `manifest.webmanifest` use `no-cache` (`max-age=0, must-revalidate`) for instant release propagation. A CloudFront Function (`viewer-request`) scoped exclusively to `default_cache_behavior` rewrites extensionless SPA routes to `/index.html`, while distribution-wide `403`/`404` custom error responses are prohibited so `/api/*` JSON error contracts pass through unaltered.
- **CloudFront / ALB for API & SSE Routing**: Dynamic requests (`/api/*` and `/health`) bypass edge caching (`CachingDisabled`) with configurable origin timeouts, or isolate API and >60s SSE traffic directly onto a dedicated `api.<domain>` ALB origin (`VITE_API_URL=https://api.<domain>`, `enable_api_proxy_behaviors=false`).
- **Infrastructure as Code**: Terraform module in `infra/terraform/modules/cloudfront_s3_spa` and CloudFormation template in `infra/cloudformation/pillar-spa-cloudfront.yml`.
- **Frontend S3 Deployment**: `bash scripts/deploy-frontend-s3.sh` or automated via `.github/workflows/deploy-frontend-s3.yml`.

## Individual Docker Builds

```bash
pnpm docker:build:api    # Build API image
pnpm docker:build:web    # Build Web image (for containerized fallback)
```

## Caddy Reverse Proxy

A `Caddyfile` is configured for reverse proxying. In production, it sits in front of the Fastify API and PillarAI services, acting as the perimeter API gateway.

## PillarAI Scale-to-Zero Optimization (AWS-2)

When `PILLAR_AI_ENABLED=false` (the default in production):

- The `apps/ai` service (`pillar-ai-prod`) checks `shouldStartPillarAIServer()` on boot.
- If disabled, the process logs an informational message and exits cleanly (`process.exit(0)`).
- In `docker-compose.prod.yml`, the `ai` container uses `restart: on-failure` so that clean exits (`exit 0`) keep the container stopped (releasing 1GB RAM and 1.0 vCPU compute resources), while unexpected crashes (`exit != 0`) still trigger automatic restarts.
- The background worker script (`apps/ai/src/worker.ts`) similarly checks `shouldStartPillarAIWorker()` and exits cleanly without establishing Redis connections, intervals, or BullMQ listeners.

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
