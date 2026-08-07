# Common Mistakes & Anti-Patterns

## Database

**Forgetting `tenantId` in queries**
Every `findMany`, `findUnique`, `create`, `update`, and `delete` must include `tenantId`. This is the #1 security concern.

```typescript
// WRONG
const projects = await prisma.project.findMany({ where: { status: "ACTIVE" } });

// CORRECT
const projects = await prisma.project.findMany({
  where: { tenantId: request.tenantId, status: "ACTIVE" },
});
```

**Unbounded `findMany` queries**
Always paginate. A large tenant could have thousands of records.

```typescript
// WRONG
await prisma.budgetItem.findMany({ where: { tenantId } });

// CORRECT
await prisma.budgetItem.findMany({
  where: { tenantId },
  take: limit,
  skip: offset,
});
```

**Editing generated Prisma types**
Never modify files in `packages/database/dist/` or the generated client. Modify the `.prisma` schema and regenerate.

## API

**Missing Zod validation**
Every route must define request schemas. Unvalidated input is a security vulnerability.

**Using `console.log` instead of Pino**
Use `request.log.info()` or `fastify.log.error()` — never `console.log` in production code.

**Trusting client-provided `tenantId`**
Never read `tenantId` from the request body or query params. Always use `request.tenantId` (derived from JWT).

**Not using response utilities**
Use `sendSuccess`, `sendCreated`, `sendBadRequest`, etc. from `@/common/utils/response.util.js` for consistent API responses.

## Frontend

**Duplicating types from backend**
Import from `@pillar/shared` — never redefine interfaces in `apps/web`.

**Not using React Query for server state**
Don't use `useEffect` + `useState` for API data. Use `useQuery` and `useMutation` with proper cache invalidation.

**Hardcoding API URLs**
Use the Axios instance from `lib/api/core.ts` which handles base URL, auth headers, and token refresh.

## Environment

**Creating per-package `.env` files**
There is ONE `.env` at the root. Per-package files break the centralized config system.

**Accessing `process.env` directly**
Use `@pillar/config` domain-specific config objects (`serverConfig`, `authConfig`, etc.).

## Build & Tooling

**Using `npm` instead of `pnpm`**
The monorepo uses pnpm workspaces. `npm` will break dependency resolution.

**Forgetting `pnpm db:generate` after schema changes**
Prisma client must be regenerated after any schema modification, or TypeScript will show stale types.

**Skipping `pnpm typecheck` before claiming work is done**
Always verify the full type system passes. Individual file typechecking in the IDE is not sufficient.

## Architecture

**Scattering business logic across route handlers**
Extract complex business logic into service functions within the module directory. Route handlers should be thin orchestrators.

**Creating new shared abstractions without checking existing ones**
Always search `apps/web/src/components/ui/`, `apps/api/src/plugins/`, and `apps/api/src/common/` before creating new utilities.

**Cross-module imports between domain modules**
Domain modules should not import from each other. If shared logic is needed, extract it to `common/` (API) or `components/` (Web).

## Security

**Committing secrets**
Never commit `.env`, API keys, tokens, or private keys. Use `.env.example` for documentation.

**Skipping rate limiting**
The global rate limiter in `app.ts` covers all routes. Don't disable it for convenience.

**Exposing internal errors to clients**
The `errorHandler` plugin sanitizes Prisma errors. Never bypass it by sending raw error objects.
