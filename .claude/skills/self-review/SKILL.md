# Self-Review Skill

Run this checklist before claiming any work is complete.

## Code Quality

- [ ] No TypeScript errors (`pnpm typecheck` passes)
- [ ] No lint errors (`pnpm lint` passes)
- [ ] Code is formatted (`pnpm format`)
- [ ] No `any` types without justification
- [ ] No `console.log` — use Pino logger (`request.log` / `fastify.log`)
- [ ] No unused imports or dead code
- [ ] No placeholder or TODO implementations left behind

## Multi-Tenancy

- [ ] Every Prisma query includes `tenantId` in `where` clause
- [ ] `tenantId` comes from `request.tenantId` or `requireTenantId(request)`, never from request body
- [ ] New database models include `tenantId String` with `@index`
- [ ] No risk of cross-tenant data exposure

## API Routes

- [ ] Request body/query/params validated with Zod schemas
- [ ] Proper HTTP status codes (201 for create, 404 for not found, etc.)
- [ ] Error responses use standard response utilities
- [ ] List endpoints are paginated
- [ ] No sensitive data in error responses

## Frontend

- [ ] Types imported from `@pillar/shared`, not duplicated
- [ ] Server state managed via React Query, not local state
- [ ] Loading and error states handled
- [ ] API calls go through the shared Axios instance (`lib/api/core.ts`)

## Database

- [ ] Schema changes regenerated (`pnpm db:generate`)
- [ ] New models have `createdAt`, `updatedAt`, UUID `id`
- [ ] Enum values use UPPER_SNAKE_CASE
- [ ] Relations have appropriate `onDelete` behavior

## Cache

- [ ] Cache keys follow `<prefix>:<tenantId>:list:<hash>` pattern
- [ ] Mutations trigger cache invalidation (automatic via `dbEventEmitter` for standard models)
- [ ] Analytics caches are invalidated on related data changes

## Integration

- [ ] Changes are wired into real call sites (not orphaned code)
- [ ] Route is registered in `routes/v1/index.ts`
- [ ] No import errors at runtime
