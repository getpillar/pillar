# Coding Standards

## Language & Runtime

- TypeScript with ESM (`"type": "module"`) across the entire monorepo.
- Node.js >= 20 (see `.nvmrc`).
- pnpm >= 9 as the package manager.

## Formatting

- **Indentation**: 2 spaces (no tabs).
- **Quotes**: Double quotes (`""`).
- **Semicolons**: Always.
- **Trailing commas**: ES5 style.
- **Max line width**: Enforced by Prettier (`prettier.config.mjs`).
- **Formatter**: Prettier — run `pnpm format` to format all files.

## Naming Conventions

| Element                  | Convention                                           | Example                                       |
| ------------------------ | ---------------------------------------------------- | --------------------------------------------- |
| Files (API routes)       | `kebab-case.routes.ts`                               | `change-orders.routes.ts`                     |
| Files (React pages)      | `PascalCase.tsx`                                     | `ProjectDetailPage.tsx`                       |
| Files (React components) | `PascalCase.tsx`                                     | `BudgetTable.tsx`                             |
| Files (hooks)            | `camelCase.ts`                                       | `useProjects.ts`                              |
| Files (API clients)      | `kebab-case.api.ts`                                  | `field-ops.api.ts`                            |
| Files (types)            | `kebab-case.types.ts`                                | `purchase-order.types.ts`                     |
| Files (Prisma schema)    | `kebab-case.prisma`                                  | `field-ops.prisma`                            |
| Directories              | `kebab-case`                                         | `change-orders/`, `field-ops/`                |
| TypeScript interfaces    | `PascalCase`                                         | `BudgetItem`, `ProjectMember`                 |
| TypeScript enums         | `PascalCase` name, `UPPER_SNAKE_CASE` values         | `Role.ADMIN`, `Permission.READ_PROJECTS`      |
| Functions                | `camelCase`                                          | `requireTenantId()`, `generateListCacheKey()` |
| Constants                | `camelCase` or `UPPER_SNAKE_CASE` for true constants | `serverConfig`, `PUBLIC_PATHS`                |
| React components         | `PascalCase`                                         | `<StatusBadge />`, `<PageHeader />`           |
| Database models          | `PascalCase` singular                                | `Project`, `BudgetItem`                       |
| Database fields          | `camelCase`                                          | `tenantId`, `createdAt`                       |

## Import Patterns

- Use path aliases: `@/` maps to `apps/api/src/` (API) or `apps/web/src/` (Web).
- Workspace packages: `@pillar/shared`, `@pillar/database`, `@pillar/config`.
- Always use `.js` extensions in ESM imports for local files (TypeScript compiles to `.js`).
- Group imports: external packages → workspace packages → local modules.

```typescript
// External
import { z } from "zod";
import type { FastifyPluginAsync } from "fastify";

// Workspace
import { prisma } from "@pillar/database";
import type { Project } from "@pillar/shared";
import { serverConfig } from "@pillar/config";

// Local
import { requireTenantId } from "@/plugins/tenant.plugin.js";
import { cacheService } from "@/plugins/cache.plugin.js";
```

## Error Handling

- Use Fastify's built-in error utilities (`reply.notFound()`, `reply.badRequest()`).
- Use response utilities from `@/common/utils/response.util.js` for structured errors.
- The global `errorHandler` plugin catches unhandled errors and sanitizes Prisma errors.
- Never expose internal error details to clients.

## TypeScript

- Prefer `interface` over `type` for object shapes.
- Use `z.infer<typeof schema>` to derive types from Zod schemas.
- Never use `any` without justification and an eslint-disable comment.
- Use `unknown` instead of `any` for truly unknown types.
- Always type function parameters and return types for public APIs.

## Comments

- Write comments for **why**, not **what**.
- Use JSDoc for exported functions and plugin descriptions.
- Do not add obvious comments (`// Get user by ID`).
- Add TODO comments with context: `// TODO(username): reason`.

## Linting

- ESLint for TypeScript/React rules.
- OxLint for additional static analysis (`.oxlintrc.json`).
- Husky + lint-staged for pre-commit checks.
- Commitlint enforces conventional commit messages (`commitlint.config.mjs`).
