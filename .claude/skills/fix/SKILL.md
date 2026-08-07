# Bug Fix Skill

Follow this workflow when fixing a reported bug.

## 1. Reproduce

- Understand the exact steps to reproduce the bug.
- Identify which endpoint, page, or module is affected.
- Determine if it's a frontend, backend, or database issue.

## 2. Isolate Root Cause

- Trace the data flow from the reported symptom backward:
  - **Frontend bug**: Check component → hook → API client → API response.
  - **API bug**: Check route handler → Prisma query → database state.
  - **Data bug**: Check Prisma schema → migration history → seed data.
- Search for similar patterns in the codebase — the bug might exist elsewhere.

## 3. Check Tenant Context

- Verify the bug isn't a multi-tenancy issue (cross-tenant data leak, missing `tenantId`).
- Check if `request.tenantId` is properly scoped in the affected query.

## 4. Implement Fix

- Fix the root cause, not just the symptom.
- Keep the fix minimal and focused.
- Add defensive checks if the root cause was a missing validation.
- Ensure the fix doesn't break other consumers of the same code.

## 5. Verify

```bash
pnpm typecheck        # No new type errors
pnpm lint             # No new lint warnings
```

- Manually verify the fix resolves the original issue.
- Check for regressions in related functionality.
- Confirm cache invalidation still works if the fix involves data mutations.

## 6. Report

Summarize:

- Root cause
- Fix applied
- Files changed
- Any follow-up work needed
