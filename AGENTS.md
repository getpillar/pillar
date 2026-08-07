# Pillar — Agent Guidelines

Pillar is a multi-tenant Real Estate & Construction Management Platform. It serves general contractors, developers, and construction managers with project management, budgets, field ops, RFIs, equipment, procurement, compliance, labor, and AI-powered analytics. The codebase is a pnpm + Turborepo monorepo with four apps (`api`, `web`, `ai`, `docs`) and four packages (`database`, `shared`, `config`, `eslint-config`).

## Always

- Check the Task Router below before research or coding; a single task may match multiple rows — read all relevant guides.
- Read `.claude/rules/` for subsystem-specific conventions.
- Enforce `tenantId` scoping on every database query — never trust client input for `tenantId`; derive it from the authenticated JWT via `request.tenantId`.
- Use existing components — search `apps/web/src/components/ui/` and `apps/web/src/features/` before writing new UI.
- Use existing shared types — search `packages/shared/src/types/` before defining new interfaces.
- Use existing API patterns — search `apps/api/src/modules/` for a similar domain before writing new routes.
- Validate all inputs with Zod schemas. Every API route must define request schemas.
- Run the smallest relevant set of Validation Commands (below) before claiming work is done.
- Prefer extending existing abstractions over creating new ones.
- Keep changes minimal, focused, and integrated through real call sites.
- Enter plan mode for non-trivial tasks (3+ steps or architectural decisions).

## Ask First

- Ask before changing Prisma schemas on production-critical tables (`Tenant`, `User`, `TenantMembership`, `Project`).
- Ask before modifying authentication, RBAC, or multi-tenancy logic (`tenant.plugin.ts`, `auth-guard.plugin.ts`, `rbac.plugin.ts`).
- Ask before reducing scope, changing architecture, or changing public API contracts.
- Ask before adding new production dependencies to any package.
- Ask before touching multiple domain modules in a way not covered by an existing pattern.
- Ask before modifying PillarAI agent behavior or LLM configuration.

## Never

- Never use `npm` — always `pnpm`.
- Never create per-package `.env` files — the single root `.env` is the source of truth.
- Never expose cross-tenant data or skip `tenantId` scoping in Prisma queries.
- Never hand-edit generated Prisma types (`@pillar/database` generated client).
- Never bypass Zod validation on API routes.
- Never disable ESLint or OxLint rules without explicit approval.
- Never commit credentials, tokens, API keys, or private keys.
- Never use `any` without an explanatory comment and a `// eslint-disable` directive.
- Never introduce dead code, unused imports, or placeholder implementations.
- Never rebuild the database to test changes — wait for user confirmation.
- Never claim work is complete without running verification commands.

## Validation Commands

Choose the smallest relevant set for the change:

```bash
pnpm lint                                     # ESLint + OxLint
pnpm typecheck                                # TypeScript across all packages
pnpm --filter @pillar/api dev                 # Verify API starts
pnpm --filter @pillar/web dev                 # Verify web app starts
pnpm build                                    # Full production build
pnpm db:push                                  # Apply Prisma schema to DB
pnpm db:migrate                               # Create/apply migrations
pnpm db:generate                              # Regenerate Prisma client
pnpm test                                     # Run test suite
pnpm format                                   # Prettier formatting
```

## Task Router — Where to Find Detailed Guidance

IMPORTANT: Before any research or coding, match the task to this table. A single task often maps to **multiple rows** — read **all** matching guides before starting.

| Task                                                  | Guide                                          |
| ----------------------------------------------------- | ---------------------------------------------- |
| **Understand the Product**                            |                                                |
| Product overview, users, glossary                     | `.claude/rules/project-overview.md`            |
| System architecture, data flow                        | `.claude/rules/architecture-overview.md`       |
| **Database & Schema**                                 |                                                |
| Prisma conventions, multi-schema, tenantId            | `.claude/rules/conventions-database.md`        |
| Creating or modifying database migrations             | `.claude/rules/workflow-database-migration.md` |
| Multi-tenancy architecture (tenantContext, isolation) | `.claude/rules/multi-tenancy.md`               |
| **Backend (API)**                                     |                                                |
| Fastify routes, modules, plugins, validation          | `.claude/rules/conventions-api.md`             |
| Adding a new API endpoint                             | `.claude/rules/workflow-new-api-endpoint.md`   |
| Authentication, JWT, RBAC, permissions                | `.claude/rules/authentication-system.md`       |
| Redis caching, event-driven invalidation              | `.claude/rules/caching-system.md`              |
| BullMQ queues, workers, background jobs               | `.claude/rules/queue-system.md`                |
| **Frontend (Web)**                                    |                                                |
| React, features, API clients, Zustand, routing        | `.claude/rules/conventions-frontend.md`        |
| **Shared Packages**                                   |                                                |
| @pillar/shared, @pillar/config, @pillar/database      | `.claude/rules/conventions-shared.md`          |
| **AI Layer**                                          |                                                |
| PillarAI agents, Mastra, domain events, SSE           | `.claude/rules/pillar-ai-system.md`            |
| **Cross-Cutting**                                     |                                                |
| Adding a new feature end-to-end                       | `.claude/rules/workflow-new-feature.md`        |
| TypeScript style, naming, imports, formatting         | `.claude/rules/coding-standards.md`            |
| Environment variables, .env, dotenv-cli               | `.claude/rules/environment-configuration.md`   |
| Testing patterns, tooling, Fastify inject             | `.claude/rules/testing-patterns.md`            |
| Docker, compose, deployment, Caddy                    | `.claude/rules/docker-deployment.md`           |
| Known pitfalls, anti-patterns, common mistakes        | `.claude/rules/common-mistakes.md`             |
