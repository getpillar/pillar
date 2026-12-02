# Caching System

## Overview

Pillar uses Redis for caching with **event-driven invalidation**. Database mutations automatically trigger cache invalidation via `dbEventEmitter`.

## Architecture

```
Database Mutation → dbEventEmitter("mutation") → cachePlugin.invalidateByTenantAndPattern()
```

## Cache Plugin

Registered in `app.ts`, the `cachePlugin` (`apps/api/src/plugins/cache.plugin.ts`) decorates Fastify with `app.cache`:

```typescript
app.cache.get<T>(key: string): Promise<T | null>
app.cache.set(key: string, value: any, ttlSeconds?: number): Promise<void>
app.cache.del(key: string): Promise<void>
app.cache.invalidateByTenantAndPattern(tenantId: string, pattern: string): Promise<void>
app.cache.generateListCacheKey(prefix: string, tenantId: string, params?: Record<string, unknown>): string
```

## Cache Key Convention

List cache keys follow the pattern: `<prefix>:<tenantId>:list:<paramsHash>`

```typescript
const cacheKey = app.cache.generateListCacheKey("projects", tenantId, {
  page,
  limit,
  status,
});
// Result: "projects:<tenantId>:list:<md5hash>"
```

The `generateListCacheKey` function:

1. Sorts query params alphabetically for deterministic keys
2. Strips `undefined`/`null` values
3. Hashes the sorted JSON with MD5

## Tenant-Scoped Cache Sets

Cached keys are partitioned by model/namespace per tenant (`cache-keys:<tenantId>:<namespace>`). Active namespaces for each tenant are tracked in `cache-namespaces:<tenantId>`. This structure:

1. Prevents a single monolithic tenant set from growing unbounded.
2. Isolates invalidations to the specific mutated model partition without scanning or transferring keys from unrelated models.
3. Uses non-blocking cursor-based `SSCAN` with server-side `MATCH` pattern filtering (in batches of 250) rather than blocking `SMEMBERS`.
4. Automatically cleans up empty partition sets and deregisters idle namespaces when all keys in a partition are invalidated.
5. Retains fallback detection for legacy unpartitioned sets (`cache-keys:<tenantId>`) for seamless zero-downtime rolling deployments.

## Event-Driven Invalidation

In `app.ts`, the `dbEventEmitter` `mutation` event triggers automatic invalidation:

```typescript
dbEventEmitter.on("mutation", ({ model, operation, tenantId }) => {
  // Invalidate list caches for the mutated model
  app.cache.invalidateByTenantAndPattern(
    tenantId,
    `*${model.toLowerCase()}*:${tenantId}:list:*`,
  );

  // Always invalidate analytics caches (they aggregate across models)
  app.cache.invalidateByTenantAndPattern(tenantId, `*analytics*:${tenantId}:*`);
});
```

## Usage in Route Handlers

```typescript
fastify.get("/", async (request, reply) => {
  const tenantId = requireTenantId(request);
  const cacheKey = fastify.cache.generateListCacheKey(
    "equipment",
    tenantId,
    request.query,
  );

  const cached = await fastify.cache.get(cacheKey);
  if (cached) return reply.send(cached);

  const data = await prisma.equipment.findMany({ where: { tenantId } });
  await fastify.cache.set(cacheKey, data, 300); // 5 min TTL
  return reply.send(data);
});
```

## Default TTL

- List queries: 300 seconds (5 minutes)
- Tenant cache sets: 86400 seconds (24 hours) — auto-expire to prevent indefinite growth
- Membership cache: 15 seconds (Redis-backed with `auth:membership:invalidate` Pub/Sub invalidation; local `TTLCache` fallback in tests/outage)

## Redis Connection

Redis client is initialized in `apps/api/src/common/redis.ts` using `ioredis` with the `REDIS_URL` from `@pillar/config`.
