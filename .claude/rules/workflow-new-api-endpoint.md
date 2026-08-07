# Workflow: Adding a New API Endpoint

## Step 1 — Locate the Module

Find the appropriate module in `apps/api/src/modules/<domain>/`. If no module exists for the domain, create one.

## Step 2 — Create Route File

```typescript
// apps/api/src/modules/<domain>/<domain>.routes.ts
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireTenantId, requireUserId } from "@/plugins/tenant.plugin.js";

// Define Zod schemas
const createSchema = z.object({
  name: z.string().min(1).max(255),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

const querySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  search: z.string().optional(),
});

const domainRoutes: FastifyPluginAsync = async (fastify) => {
  // LIST
  fastify.get("/", {
    schema: { querystring: querySchema },
    handler: async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { page, limit, search } = request.query as z.infer<
        typeof querySchema
      >;

      const [items, total] = await Promise.all([
        fastify.prisma.model.findMany({
          where: {
            tenantId,
            ...(search
              ? { name: { contains: search, mode: "insensitive" } }
              : {}),
          },
          take: limit,
          skip: (page - 1) * limit,
          orderBy: { createdAt: "desc" },
        }),
        fastify.prisma.model.count({ where: { tenantId } }),
      ]);

      return reply.send({ data: items, total, page, limit });
    },
  });

  // GET by ID
  fastify.get("/:id", {
    schema: { params: z.object({ id: z.string().uuid() }) },
    handler: async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { id } = request.params as { id: string };

      const item = await fastify.prisma.model.findUnique({
        where: { id, tenantId },
      });

      if (!item) return reply.notFound("Resource not found");
      return reply.send({ data: item });
    },
  });

  // CREATE
  fastify.post("/", {
    schema: { body: createSchema },
    handler: async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const item = await fastify.prisma.model.create({
        data: { ...request.body, tenantId },
      });

      return reply.code(201).send({ data: item });
    },
  });
};

export default domainRoutes;
```

## Step 3 — Register the Route

Add the route to the V1 router in `apps/api/src/routes/v1/index.ts`:

```typescript
import domainRoutes from "@/modules/<domain>/<domain>.routes.js";

// Inside registerV1Routes:
fastify.register(domainRoutes, { prefix: "/<domain>" });
```

## Step 4 — Add Caching (Optional)

For list endpoints, add cache-first logic:

```typescript
const cacheKey = fastify.cache.generateListCacheKey(
  "<domain>",
  tenantId,
  request.query,
);
const cached = await fastify.cache.get(cacheKey);
if (cached) return reply.send(cached);

// ... fetch from DB
await fastify.cache.set(cacheKey, response, 300);
```

## Step 5 — Verify

```bash
pnpm typecheck
pnpm lint
pnpm --filter @pillar/api dev    # Start API and test endpoint
```
