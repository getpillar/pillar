# API Conventions

## Module Structure

Backend routes are organized by domain in `apps/api/src/modules/<domain>/`:

```
apps/api/src/modules/
├── auth/             # Login, register, refresh, logout
├── projects/         # CRUD, members, phases
├── budget/           # Budget items, cost codes
├── rfis/             # RFI lifecycle
├── equipment/        # Asset tracking
├── procurement/      # Purchase orders, vendors
├── field-ops/        # Daily logs, inspections
├── labor/            # Timecards, per diem
├── compliance/       # Insurance, licenses, scanning
├── finance/          # Payment apps, retainage, cash flow
├── analytics/        # Forecasts, risk radar
├── pillar-ai/        # AI conversations, SSE streaming
├── notifications/    # In-app notification CRUD
├── documents/        # File upload, versions
├── subcontractors/   # Subcontractor management
├── submittals/       # Submittal workflow
├── change-orders/    # Change order tracking
├── permits/          # Permit management
├── properties/       # Property portfolio
├── crm/              # Customer relationships
├── inventory/        # Warehouse/stock management
├── portals/          # Subcontractor/client portals
├── reports/          # Report generation
├── search/           # Global search
├── erp/              # ERP integrations (webhooks)
├── invitations/      # Team invitations
├── bim/              # BIM model management
└── tasks/            # Task hierarchy, dependencies
```

## Route File Pattern

Each module contains `*.routes.ts` files using Fastify's route registration pattern:

```typescript
// apps/api/src/modules/equipment/equipment.routes.ts
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireTenantId, requireUserId } from "@/plugins/tenant.plugin.js";

const equipmentRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/v1/equipment
  fastify.get("/", {
    schema: {
      querystring: z.object({
        page: z.coerce.number().default(1),
        limit: z.coerce.number().default(20),
      }),
    },
    handler: async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { page, limit } = request.query;
      // ... Prisma query with tenantId
    },
  });

  // POST /api/v1/equipment
  fastify.post("/", {
    schema: {
      body: z.object({
        name: z.string().min(1),
        type: z.string(),
        // ...
      }),
    },
    handler: async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      // ... create with tenantId
    },
  });
};

export default equipmentRoutes;
```

## Route Registration

All V1 routes are registered in `apps/api/src/routes/v1/index.ts` under the `/api/v1` prefix (set in `app.ts`). The auth guard plugin is registered on the protected scope.

## Plugin Architecture

Plugins live in `apps/api/src/plugins/` and use `fastify-plugin` (`fp`) for encapsulation:

| Plugin               | File                    | Purpose                                                                |
| -------------------- | ----------------------- | ---------------------------------------------------------------------- |
| `tenantPlugin`       | `tenant.plugin.ts`      | Extracts tenantId from JWT, validates membership, sets request context |
| `authGuardPlugin`    | `auth-guard.plugin.ts`  | JWT verification + rate limiting on protected routes                   |
| `errorHandler`       | `error.plugin.ts`       | Global error handler, Prisma error sanitization                        |
| `cachePlugin`        | `cache.plugin.ts`       | Redis cache service (`app.cache.get/set/del/invalidate`)               |
| `queuePlugin`        | `queue.plugin.ts`       | BullMQ queue access (`app.queue`)                                      |
| `rbacPlugin`         | `rbac.plugin.ts`        | Role-based access control checks                                       |
| `xssSanitizerPlugin` | `xss.plugin.ts`         | Input sanitization                                                     |
| `idempotencyPlugin`  | `idempotency.plugin.ts` | Request deduplication                                                  |
| `swaggerPlugin`      | `swagger.plugin.ts`     | OpenAPI documentation                                                  |

## Validation

All request validation uses **Zod** via `fastify-type-provider-zod`:

```typescript
import { z } from "zod";
import { ZodTypeProvider } from "fastify-type-provider-zod";

// Zod schemas go in the route's `schema` option
fastify.post<{ Body: z.infer<typeof createSchema> }>("/", {
  schema: { body: createSchema },
  handler: async (request, reply) => {
    /* ... */
  },
});
```

## Response Utilities

Use standard response utilities from `@/common/utils/response.util.js`:

- `sendSuccess(reply, data)` — 200 OK
- `sendCreated(reply, data)` — 201 Created
- `sendBadRequest(reply, code, message)` — 400
- `sendUnauthorized(reply, code, message)` — 401
- `sendForbidden(reply, code, message)` — 403
- `sendNotFound(reply, code, message)` — 404
- `sendTooManyRequests(reply, code, message)` — 429

## Logging

Use Fastify's built-in Pino logger:

```typescript
request.log.info("Processing request");
fastify.log.error(`Failed to process: ${error}`);
```

Never use `console.log` in production code — use `request.log` or `fastify.log`.

## API Versioning

Routes are prefixed with `/api/v1/`. The `rewriteUrl` function in `app.ts` handles version negotiation:

- Explicit URL version (`/api/v1/projects`) takes precedence
- `X-Api-Version` header can override for unversioned paths
- Default fallback is `v1`
