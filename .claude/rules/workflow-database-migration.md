# Workflow: Database Migration

## When to Migrate

- Adding new models or fields to the Prisma schema.
- Changing column types, constraints, or indexes.
- Adding or modifying enums.

## Development Workflow (Schema Push)

For rapid development iteration, use `db:push` which applies schema changes directly without creating a migration file:

```bash
# 1. Edit the relevant .prisma file in packages/database/prisma/schema/
# 2. Push changes to the database
pnpm db:push

# 3. Regenerate the Prisma client
pnpm db:generate
```

## Production Workflow (Migration)

For production-ready changes, create a migration:

```bash
# 1. Edit the schema
# 2. Create and apply migration
pnpm db:migrate

# 3. Regenerate client (if not done automatically)
pnpm db:generate
```

## Schema File Organization

Each domain gets its own `.prisma` file in `packages/database/prisma/schema/`:

- `base.prisma` — Contains the `datasource`, `generator`, and foundational models (`Tenant`, `User`).
- Domain files — One per business domain (e.g., `rfis.prisma`, `budget.prisma`).

When creating a new domain, create a new `.prisma` file rather than adding to an existing one.

## Checklist

- [ ] New model has `tenantId String` with `@index([tenantId])`
- [ ] New model has `tenant Tenant @relation(fields: [tenantId], references: [id])`
- [ ] Enums use UPPER_SNAKE_CASE values
- [ ] Foreign keys have appropriate `onDelete` behavior (`Cascade` for child entities, `Restrict` for references)
- [ ] `createdAt DateTime @default(now())` and `updatedAt DateTime @updatedAt` are present
- [ ] `id String @id @default(uuid())` is used (not autoincrement)
- [ ] Ran `pnpm db:generate` after schema changes
- [ ] Ran `pnpm typecheck` to verify generated types compile

## Seed Data

Seed file: `packages/database/prisma/seed.ts`

```bash
pnpm db:seed
```

When adding new models, update the seed to include representative test data.
