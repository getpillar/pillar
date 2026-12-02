# Environment Configuration

## Single Root `.env`

Pillar uses a **single `.env` file at the monorepo root** as the source of truth for all packages. Never create per-package `.env` files.

```bash
cp .env.example .env
```

## How Env Vars Are Loaded

| Context          | Mechanism                                                      |
| ---------------- | -------------------------------------------------------------- |
| API dev server   | `node --env-file` in package scripts                           |
| Database package | `dotenv-cli` (`dotenv -e ../../.env --`)                       |
| Turbo tasks      | `turbo.json` `passThroughEnv` + `globalDependencies: [".env"]` |
| Web (Vite)       | Vite auto-loads `VITE_*` vars from root `.env`                 |
| Docker           | Environment injected directly in `docker-compose.yml`          |
| Production       | Host/orchestrator injects env vars — `.env` is NOT used        |

## Variable Categories

### Required

| Variable       | Used By                       | Purpose                      |
| -------------- | ----------------------------- | ---------------------------- |
| `DATABASE_URL` | @pillar/database, @pillar/api | PostgreSQL connection string |
| `JWT_SECRET`   | @pillar/api                   | JWT signing secret           |

### Server

| Variable        | Default                 | Purpose                                |
| --------------- | ----------------------- | -------------------------------------- |
| `PORT`          | `4000`                  | API server port                        |
| `HOST`          | `0.0.0.0`               | API server host                        |
| `NODE_ENV`      | `development`           | Runtime environment                    |
| `CORS_ORIGIN`   | `http://localhost:3000` | Allowed CORS origins (comma-separated) |
| `FRONTEND_URL`  | `http://localhost:3000` | Public frontend URL                    |
| `MAX_BODY_SIZE` | `5242880` (5MB)         | Max request body size                  |

### Auth

| Variable                   | Default | Purpose           |
| -------------------------- | ------- | ----------------- |
| `JWT_EXPIRES_IN`           | `15m`   | Access token TTL  |
| `REFRESH_TOKEN_EXPIRES_IN` | `7d`    | Refresh token TTL |

### Infrastructure

| Variable              | Default                  | Purpose                                                      |
| --------------------- | ------------------------ | ------------------------------------------------------------ |
| `REDIS_URL`           | `redis://localhost:6379` | Redis connection                                             |
| `DIRECT_DATABASE_URL` | —                        | Direct PostgreSQL URL bypassing PgBouncer for DDL migrations |
| `DB_POOL_SIZE`        | `15` (`10` w/ PgBouncer) | Per-process Prisma connection pool limit                     |
| `DB_POOL_TIMEOUT`     | `10`                     | Prisma connection pool acquisition timeout (seconds)         |
| `DB_PGBOUNCER_MODE`   | auto-detected            | Forces `pgbouncer=true` on `DATABASE_URL` when `true`        |
| `ENCRYPTION_KEY`      | —                        | AES-256-GCM field encryption key (32-byte hex)               |
| `ERP_WEBHOOK_SECRET`  | —                        | Webhook signature verification                               |
| `SENTRY_DSN`          | —                        | Error monitoring                                             |

### PillarAI

| Variable                 | Default                                                                    | Purpose                 |
| ------------------------ | -------------------------------------------------------------------------- | ----------------------- |
| `PILLAR_AI_ENABLED`      | `false`                                                                    | Master AI toggle        |
| `PILLAR_AI_LLM_PROVIDER` | `google`                                                                   | LLM provider            |
| `PILLAR_AI_API_KEY`      | —                                                                          | LLM API key             |
| `PILLAR_AI_MODEL`        | `gemini-3.6-flash`                                                         | Model name              |
| `PILLAR_AI_PORT`         | `4100`                                                                     | AI service port         |
| `PILLAR_AI_URL`          | `http://127.0.0.1:4100` (dev/test), `http://pillar-ai:4100` (prod/staging) | Internal AI service URL |

## Validation

All env vars are validated at startup by `@pillar/config` using Zod:

```typescript
import { serverConfig, authConfig, pillarAIConfig } from "@pillar/config";
```

If validation fails, the app crashes with a descriptive error showing which variables are invalid.

## Turbo Cache Invalidation

`turbo.json` includes `globalDependencies: [".env"]`, so Turbo automatically invalidates build caches when env vars change.

## Adding New Variables

1. Add to `.env.example` with a descriptive comment.
2. Add to the Zod schema in `packages/config/src/env.ts`.
3. Export via the appropriate domain config object.
4. If used in Turbo tasks, add to `passThroughEnv` in `turbo.json`.
