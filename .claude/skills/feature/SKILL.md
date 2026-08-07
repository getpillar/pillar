# Feature Implementation Skill

Follow this workflow when implementing a new feature.

## 1. Understand the Specification

- Read the feature request carefully.
- Identify the domain module this belongs to.
- Check the AGENTS.md Task Router for relevant guides.
- Read `.claude/rules/workflow-new-feature.md` for the end-to-end checklist.

## 2. Survey Existing Patterns

- Find the most similar existing feature in the codebase.
- Study its schema, routes, types, API client, and frontend pages.
- Use it as a reference template — consistency matters more than novelty.

## 3. Implement in Dependency Order

1. **Schema**: Create/modify `.prisma` file → `pnpm db:push` → `pnpm db:generate`
2. **Shared Types**: Create `packages/shared/src/types/<feature>.types.ts`
3. **API Routes**: Create `apps/api/src/modules/<feature>/<feature>.routes.ts`
4. **Route Registration**: Add to `apps/api/src/routes/v1/index.ts`
5. **API Client**: Create `apps/web/src/lib/api/<feature>.api.ts`
6. **Query Keys**: Add factory to `apps/web/src/lib/query-keys.ts`
7. **Frontend Feature**: Create `apps/web/src/features/<feature>/`
8. **Routes**: Add to `apps/web/src/routes/domain/`

## 4. Enforce Standards at Every Layer

- Schema: `tenantId` + `@index`, UUIDs, timestamps
- API: Zod validation, `requireTenantId()`, proper HTTP status codes
- Types: Exported from `@pillar/shared`, not duplicated
- Frontend: React Query hooks, Radix UI components, proper loading/error states

## 5. Add Caching (When Appropriate)

- Use `generateListCacheKey()` for list endpoints
- Cache invalidation happens automatically via `dbEventEmitter`

## 6. Verify End-to-End

```bash
pnpm typecheck
pnpm lint
pnpm --filter @pillar/api dev     # API starts
pnpm --filter @pillar/web dev     # Web starts
```
