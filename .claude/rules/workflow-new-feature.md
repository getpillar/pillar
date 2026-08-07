# Workflow: Adding a New Feature End-to-End

## Prerequisites

Read the relevant `.claude/rules/` files for the subsystems you'll touch (database, API, frontend).

## Step 1 — Domain Modeling (Prisma Schema)

1. Create or edit the domain's `.prisma` file in `packages/database/prisma/schema/`.
2. Include `tenantId String` with `@index([tenantId])` and a relation to `Tenant`.
3. Define appropriate enums, relations, and indexes.
4. Run `pnpm db:generate` to regenerate the Prisma client.
5. Run `pnpm db:push` (dev) or `pnpm db:migrate` (production) to apply changes.

## Step 2 — Shared Types

1. Create `packages/shared/src/types/<feature>.types.ts` with TypeScript interfaces.
2. Export from `packages/shared/src/types/index.ts`.
3. These types will be used by both API and web.

## Step 3 — API Routes

1. Create `apps/api/src/modules/<feature>/` directory.
2. Create `<feature>.routes.ts` with Fastify route handlers.
3. Define Zod schemas for request validation (body, query, params).
4. Use `requireTenantId(request)` for tenant scoping.
5. Register routes in `apps/api/src/routes/v1/index.ts`.

## Step 4 — Frontend API Client

1. Create `apps/web/src/lib/api/<feature>.api.ts`.
2. Define API functions using the shared Axios instance from `core.ts`.
3. Add query key factory entries in `apps/web/src/lib/query-keys.ts`.

## Step 5 — Frontend Feature Module

1. Create `apps/web/src/features/<feature>/` directory.
2. Build pages in `pages/` subdirectory (e.g., `<Feature>ListPage.tsx`, `<Feature>DetailPage.tsx`).
3. Create custom hooks using React Query (`useQuery`, `useMutation`).
4. Add routes in `apps/web/src/routes/domain/`.

## Step 6 — Caching (if applicable)

1. Use `fastify.cache.generateListCacheKey()` for list endpoints.
2. Cache invalidation happens automatically via `dbEventEmitter` if model names match.

## Step 7 — Background Jobs (if applicable)

1. Add job type handling in `apps/api/src/worker.ts`.
2. Enqueue via `systemQueue.add()` from route handlers.
3. Always pass `tenantId` and `userId` in job data.

## Step 8 — Verify

```bash
pnpm typecheck            # No TypeScript errors
pnpm lint                 # No lint errors
pnpm --filter @pillar/api dev   # API starts without errors
pnpm --filter @pillar/web dev   # Web app starts without errors
```
