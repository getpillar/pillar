# Debugging Skill

Follow this systematic approach when investigating unexpected behavior.

## 1. Define the Problem

- What is the expected behavior?
- What is the actual behavior?
- When did this start happening (if known)?
- Is it consistent or intermittent?

## 2. Identify the Layer

| Symptom                     | Likely Layer                     |
| --------------------------- | -------------------------------- |
| UI doesn't render correctly | Frontend component/state         |
| API returns wrong data      | Backend route/Prisma query       |
| API returns error           | Validation/auth/database         |
| Data is missing or stale    | Cache/database/migration         |
| Slow response               | Database query/N+1/missing index |
| Cross-tenant data           | Multi-tenancy violation          |

## 3. Trace the Data Flow

Follow the request path:

1. **Frontend**: Component → Hook → API client → Axios request
2. **Network**: Request URL, headers, body, response status/body
3. **API**: Plugin chain → Route handler → Service logic → Prisma query
4. **Database**: Query plan, data state, tenant scoping

## 4. Check Common Causes

- **Missing `tenantId`** in Prisma query → returns data from wrong tenant or empty
- **Stale cache** → data changed but cache not invalidated
- **Missing migration** → schema and database out of sync
- **Zod validation rejecting** → valid input rejected by overly strict schema
- **Auth token expired** → 401 but auto-refresh failed
- **Race condition** → concurrent mutations conflicting

## 5. Isolate

- Reproduce with minimal input.
- Check if the issue occurs in a different tenant.
- Check if the issue occurs for a different user role.
- Test the API endpoint directly (e.g., via curl or Swagger) bypassing the frontend.

## 6. Fix and Verify

- Apply the fix.
- Verify the original issue is resolved.
- Check for regressions in related functionality.
- Run `pnpm typecheck` and `pnpm lint`.

## 7. Document

If the bug revealed a systemic issue or non-obvious behavior, consider whether it should be added to `.claude/rules/common-mistakes.md`.
