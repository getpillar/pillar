# PR Review Skill

Use this checklist when reviewing code changes for quality and correctness.

## Architecture Conformance

- [ ] Changes follow the domain-driven module structure
- [ ] No cross-module imports between domain modules
- [ ] New files are in the correct directory per conventions
- [ ] Shared code is in `packages/shared` or `common/`, not duplicated

## Security

- [ ] Every Prisma query includes `tenantId` scoping
- [ ] `tenantId` is derived from JWT, never from user input
- [ ] Input validated with Zod schemas on all API endpoints
- [ ] No credentials, API keys, or secrets in the diff
- [ ] Error responses don't leak internal details
- [ ] Rate limiting is not bypassed

## Data Integrity

- [ ] Database schema changes include proper constraints
- [ ] `$transaction` used for multi-step mutations
- [ ] Cascade deletes are intentional and documented
- [ ] Enum values are backward-compatible (additions only, no renames)

## API Quality

- [ ] Routes return appropriate HTTP status codes
- [ ] List endpoints support pagination
- [ ] Response format is consistent with existing endpoints
- [ ] Error codes are descriptive and actionable

## Frontend Quality

- [ ] Types from `@pillar/shared`, not redefined locally
- [ ] React Query used for server state
- [ ] Loading, error, and empty states handled
- [ ] No direct `fetch` calls — use Axios instance from `core.ts`
- [ ] Components use existing UI primitives from `components/ui/`

## Performance

- [ ] No N+1 query patterns (use `include` or batch queries)
- [ ] List queries are paginated
- [ ] Cache keys follow the `<prefix>:<tenantId>:list:<hash>` pattern
- [ ] No unnecessary re-renders (memo, stable references)

## Backward Compatibility

- [ ] Existing API contracts not broken
- [ ] Database migration is additive (no column drops without migration plan)
- [ ] No breaking changes to `@pillar/shared` exports
- [ ] Enum changes are additions only

## Testing

- [ ] Changes can be verified with validation commands
- [ ] Edge cases considered (empty data, large datasets, invalid input)
- [ ] Multi-tenant scenarios considered
