# Multi-Tenancy Architecture

## Model

Pillar uses **logical multi-tenancy** — all tenants share a single database, isolated by `tenantId` columns on every core table.

## Enforcement Layers

Tenant isolation is enforced at **four layers**:

### 1. JWT Token Layer

The JWT contains `tenantId` from login. The `tenantPlugin` extracts it and validates membership.

### 2. Request Context Layer

`tenantPlugin` sets `request.tenantId` after validating `TenantMembership`. This is the authoritative source of tenant identity for the request lifecycle.

### 3. AsyncLocalStorage Layer

`tenantContext` (from `@pillar/database`) is an `AsyncLocalStorage` instance set in `app.ts`:

```typescript
// Set on every request in app.ts onRequest hook
tenantContext.run({ tenantId: undefined, userId: undefined, telemetry: { ... } }, () => done());

// Updated by tenantPlugin after JWT verification
const store = tenantContext.getStore();
store.tenantId = request.tenantId;
store.userId = request.userId;
```

This allows Prisma middleware and background workers to access tenant context without explicit parameter passing.

### 4. Query Layer

Every Prisma query MUST include `tenantId` in its `where` clause:

```typescript
// CORRECT
const projects = await prisma.project.findMany({
  where: { tenantId: request.tenantId },
});

// CORRECT — using helper
const tenantId = requireTenantId(request);
const project = await prisma.project.findUnique({
  where: { id: projectId, tenantId },
});

// NEVER — missing tenantId
const projects = await prisma.project.findMany();
```

## Cross-Tenant Access

Users can belong to multiple tenants via `TenantMembership`. The `X-Tenant-ID` header allows switching active tenant without re-login:

1. Frontend sends `X-Tenant-ID: <uuid>` header
2. `tenantPlugin` validates the user has a `TenantMembership` for that tenant
3. Cross-tenant memberships are NOT cached (to prevent stale access)
4. `request.tenantId` is set to the header value

## Membership Cache

Valid memberships are cached for 15 seconds in Redis (`auth:membership:<userId>:<tenantId>`) to prevent database hammering while remaining shared across API/AI pods (falling back to local `TTLCache` only in tests or Redis outage):

```typescript
// apps/api/src/common/services/auth-cache.service.ts (re-exported by tenant.plugin.ts)
export const membershipCache = new TTLCache<CachedMembership>(15 * 1000);
```

Cache can be explicitly invalidated across all replicas via `await invalidateMembershipCache(userId, tenantId)`, which deletes the Redis entries and publishes to the `auth:membership:invalidate` Redis Pub/Sub channel.

## Worker Tenant Context

Background workers must set tenant context before processing jobs:

```typescript
// apps/api/src/worker.ts
await tenantContext.run({ tenantId, userId }, async () => {
  // Process job with tenant context
});
```

## Telemetry

Each request's `tenantContext` store includes telemetry tracking:

- `queryCount` — number of database queries
- `slowQueries` — count of queries exceeding threshold
- `querySignatures` — deduplication tracking

Logged in the `onResponse` hook when `queryCount > 0`.
