# Architecture Overview

## Monorepo Layout

```
pillar/
├── apps/
│   ├── api/          # @pillar/api    — Fastify REST API (port 4000)
│   ├── web/          # @pillar/web    — React + Vite SPA (port 3000/5173)
│   ├── ai/           # @pillar/ai     — PillarAI agent service (port 4100)
│   └── docs/         # @pillar/docs   — Documentation site (Vite)
├── packages/
│   ├── database/     # @pillar/database — Prisma schema, client, migrations, seeds
│   ├── shared/       # @pillar/shared   — Shared TypeScript types, enums, utilities
│   ├── config/       # @pillar/config   — Zod-validated environment configuration
│   └── eslint-config/ # ESLint shared configuration
├── docker-compose.yml          # Dev stack: postgres, redis, api, worker, web, ai
├── docker-compose.prod.yml     # Production deployment
├── turbo.json                  # Turborepo pipeline configuration
├── pnpm-workspace.yaml         # pnpm workspace definition
└── .env / .env.example         # Single root environment file
```

## System Architecture

```
               ┌──────────────────────────────────────────────┐
               │            AWS CloudFront CDN                │
               │   (TLS, Edge Caching, Security Headers)      │
               └──────────────┬────────────────┬──────────────┘
                              │                │
          Static Assets / SPA │                │ Dynamic API (/api/*)
               (OAC Auth)     ▼                ▼
       ┌────────────────────────┐    ┌───────────────────────────────────┐
       │   Amazon S3 (SPA)      │    │ Application Load Balancer / Caddy │
       │ Vite Production Build  │    └─────────────────┬─────────────────┘
       │ (Hashed: 1yr, HTML: 0s)│                      │
       └────────────────────────┘                      ▼
                                     ┌───────────────────────────────────┐
                                     │       Fastify API Server          │
                                     │  ┌──────────┐ ┌─────────────────┐ │
                                     │  │ Plugins  │ │ Domain Modules  │ │
                                     │  │ (auth,   │ │ (routes, Zod,   │ │
                                     │  │  tenant) │ │  pino logger)   │ │
                                     │  └──────────┘ └─────────────────┘ │
                                     └───────┬──────────────┬────────────┘
         │              │              │
         ▼              ▼              ▼
┌──────────────┐ ┌────────────┐ ┌──────────────────┐
│  PostgreSQL  │ │   Redis    │ │  BullMQ Worker   │
│  (Prisma)    │ │  (Cache +  │ │  (apps/api/      │
│              │ │   Queues)  │ │   worker.ts)     │
└──────────────┘ └────────────┘ └──────────────────┘
         │                              │
         ▼                              ▼
┌──────────────────────────────────────────┐
│            PillarAI Service              │
│  Mastra Agent Framework (apps/ai)        │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ │
│  │ Agents   │ │ Domain   │ │ Evals    │ │
│  │ (Mastra) │ │ Events   │ │          │ │
│  └──────────┘ └──────────┘ └──────────┘ │
└──────────────────────────────────────────┘
```

## Data Flow

1. **User Action** → React component triggers React Query mutation/query.
2. **API Client** → Axios sends request with JWT cookie + `X-Tenant-ID` header.
3. **Tenant Plugin** → Extracts `tenantId` from JWT, validates membership, populates `request.tenantId`.
4. **Auth Guard** → Verifies JWT, rate limits per-IP.
5. **Route Handler** → Zod validates input, executes Prisma query with `tenantId` scoping.
6. **Database Middleware** → `tenantContext` AsyncLocalStorage ensures Prisma queries are tenant-isolated.
7. **DB Event Emitter** → Mutations emit events for cache invalidation and PillarAI domain event publishing.
8. **Background Worker** → BullMQ processes async jobs (notifications, PDF generation, analytics, compliance scans).
9. **Response** → Cached by React Query on the frontend, rendered via React components.

## Package Dependency Graph

```
@pillar/config ← (no internal deps, reads process.env)
@pillar/database ← @pillar/config (for DATABASE_URL)
@pillar/shared ← (no internal deps, pure types/utils)
@pillar/api ← @pillar/database, @pillar/shared, @pillar/config
@pillar/web ← @pillar/shared (types only, no backend deps)
@pillar/ai ← @pillar/database, @pillar/shared, @pillar/config
```

## Key Architectural Decisions

- **Logical multi-tenancy** via `tenantId` columns, not schema-per-tenant. Enforced at multiple layers (plugin, middleware, AsyncLocalStorage).
- **Domain-driven module organization** on both frontend (`features/<domain>/`) and backend (`modules/<domain>/`).
- **Event-driven cache invalidation** via `dbEventEmitter` — mutations automatically invalidate related Redis caches.
- **Offline-first frontend** — Axios interceptor queues failed mutations for background sync via IndexedDB.
- **API versioning** via URL prefix (`/api/v1/`) with `X-Api-Version` header fallback.
- **Single `.env` at root** — no per-package environment files. `dotenv-cli` loads for sub-packages.
- **Horizontal Scale-Out & Distributed Auth/SSE State**:
  - **Membership & Profile Cache**: Tenant memberships (`auth:membership:<userId>:<tenantId>`, `ai:membership:<userId>:<tenantId>`) and user profiles (`auth:user-profile:<userId>`) are stored in Redis rather than node-local memory, with immediate cross-replica invalidation via Redis Pub/Sub channel `auth:membership:invalidate` on `TenantMembership` / `User` mutations. Local `TTLCache` instances are retained only for unit tests and transient Redis outage fallback.
  - **Fail-Closed Auth Rate Limiting**: Authentication brute-force limiters (`/auth/*`, `/customer/auth/*`, `/sub-portal/auth/*`) require Redis and fail closed with `503 Service Unavailable` if Redis is unavailable in production/staging.
  - **Notification SSE Fan-Out**: Notification workers publish events over Redis Pub/Sub (`user:notifications:<userId>`, `tenant:notifications:<tenantId>`). Every API pod maintains one multiplexed `NotificationSubscriberHub` connection and streams matching events to its connected SSE sockets without requiring sticky load-balancer sessions. Per-user concurrent SSE quotas are enforced cluster-wide via Redis ZSETs (`sse:user:connections:<userId>`), while long-lived SSE connections cycle gracefully at 30 minutes (`MAX_CONNECTION_LIFETIME_MS`) with `Last-Event-ID` catch-up so ALB/Caddy rolling deployments drain cleanly.
