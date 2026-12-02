# Shared Packages Conventions

## @pillar/shared (`packages/shared`)

Contains TypeScript types and utilities shared between `apps/api`, `apps/web`, and `apps/ai`.

### Structure

```
packages/shared/src/
├── types/              # Domain-specific type definitions
│   ├── index.ts        # Barrel export for all types
│   ├── auth.types.ts   # Role, Permission, LoginResponse, etc.
│   ├── project.types.ts
│   ├── budget.types.ts
│   ├── rfi.types.ts
│   ├── equipment.types.ts
│   ├── ... (50 type files)
│   └── api.types.ts    # Common API response wrappers
├── domain/             # Domain logic utilities
├── index.ts            # Package barrel export
└── utils.ts            # Shared utility functions
```

### Rules

- All shared types go in `packages/shared/src/types/<domain>.types.ts`.
- Export from `types/index.ts` barrel, then from the package `src/index.ts`.
- Never duplicate types locally in `apps/api` or `apps/web` — import from `@pillar/shared`.
- Type files use `kebab-case.types.ts` naming.
- Enums (`Role`, `Permission`) live in `auth.types.ts` and are the single source of truth.

### Adding a New Type

```typescript
// 1. Create packages/shared/src/types/inspections.types.ts
export interface Inspection {
  id: string;
  tenantId: string;
  projectId: string;
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "FAILED";
  // ...
}

// 2. Export from packages/shared/src/types/index.ts
export * from "./inspections.types.js";

// 3. Import in apps
import type { Inspection } from "@pillar/shared";
```

---

## @pillar/config (`packages/config`)

Centralized, Zod-validated environment configuration.

### Structure

```
packages/config/src/
├── env.ts            # Zod schema + domain-specific config objects
├── app.config.ts     # Application-level constants
└── index.ts          # Barrel export
```

### Domain Config Objects

The `env.ts` file parses `process.env` once and exports frozen, domain-specific config objects:

| Config Object      | Contents                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `serverConfig`     | `port`, `host`, `corsOrigin`, `maxBodySize`, `frontendUrl`, `isDev`, `isProd`, `isTest`                                               |
| `authConfig`       | `jwtSecret`, `jwtExpiresIn`, `refreshTokenExpiresIn`                                                                                  |
| `dbConfig`         | `url` (DATABASE_URL)                                                                                                                  |
| `redisConfig`      | `url` (REDIS_URL)                                                                                                                     |
| `monitoringConfig` | `sentryDsn`                                                                                                                           |
| `securityConfig`   | `encryptionKey`, `erpWebhookSecret`                                                                                                   |
| `pillarAIConfig`   | `enabled`, `llmProvider`, `apiKey`, `model`, `maxTokens`, `temperature`, `workerConcurrency`, `port`, `url`, `maxConcurrentPerTenant` |

### Usage

```typescript
// Preferred — domain-specific import
import { serverConfig, authConfig } from "@pillar/config";

// Deprecated — use domain-specific configs instead
import { env } from "@pillar/config";
```

**Never** access `process.env` directly in application code — always use `@pillar/config`.

---

## @pillar/database (`packages/database`)

Prisma ORM client, schema, migrations, and seeds.

### Structure

```
packages/database/
├── prisma/
│   ├── schema/         # Multi-file Prisma schema (*.prisma)
│   ├── migrations/     # Migration history
│   └── seed.ts         # Database seed script
├── src/
│   └── index.ts        # Exports: prisma client, tenantContext, dbEventEmitter
└── package.json
```

### Exports

```typescript
import { prisma, tenantContext, dbEventEmitter } from "@pillar/database";
```

- `prisma` — The Prisma client instance.
- `tenantContext` — AsyncLocalStorage for tenant/user context propagation.
- `dbEventEmitter` — EventEmitter that fires `mutation` and `audit:log` events on database changes.

### Commands

```bash
pnpm db:generate     # Regenerate Prisma client after schema changes
pnpm db:push         # Push schema to database (dev only, no migration)
pnpm db:migrate      # Create and apply migrations
pnpm db:seed         # Run seed script
pnpm db:studio       # Open Prisma Studio GUI
```
