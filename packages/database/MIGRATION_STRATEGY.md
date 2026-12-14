# Database Migration Strategy & Zero-Downtime Deployments

In a high-availability production environment, any database changes must be backward compatible. Since our application (`api` and `web` containers) might briefly run older code against a newer database schema during a deployment, we use the **Expand and Contract** (Parallel Change) strategy.

## Core Principles

1. **Never drop a column or table in a single deployment.**
2. **Never rename a column in a single deployment.**
3. **Never change a column type directly if it breaks existing application code.**
4. **Always provide default values or allow `NULL` when adding new columns.**

---

## 1. Adding a Column

**Safe to do in one deployment.**

- Ensure the new column is either optional (`?` in Prisma) or has a default value (`@default()`).
- Generate migration: `pnpm run db:create-migration --name add_new_column`
- During deployment, the column is added. The old code doesn't know about it, which is fine because it's optional/defaulted. The new code then starts using it.

---

## 2. Removing a Column

**Requires two deployments.**

### Deployment 1: Expand (Stop using the column)

1. Remove all references to the column from the application code (queries, inserts, selects).
2. If the column is required in the DB, make it optional in Prisma (`?`), or ensure it has a `@default`.
3. Generate migration and deploy.

### Deployment 2: Contract (Drop the column)

1. Wait for Deployment 1 to fully roll out and ensure no pods are running the old code.
2. Remove the column entirely from `schema.prisma`.
3. Generate migration: `pnpm run db:create-migration --name drop_unused_column`
4. Deploy.

---

## 3. Renaming a Column

**Requires three deployments.**

### Deployment 1: Expand (Add new column)

1. Add the new column alongside the old one.
2. Update application logic to **write to both** columns, but continue **reading from the old** column.
3. Generate migration and deploy.

### Deployment 2: Migrate Data & Swap Reads

1. Run a script (or data migration) to backfill the data from the old column to the new column for historical records.
2. Update application logic to **read from the new** column.
3. Deploy.

### Deployment 3: Contract (Drop old column)

1. Remove the old column from `schema.prisma`.
2. Generate migration and deploy.

---

## Migration Workflow in CI/CD

1. **Development**:
   Run `pnpm run db:create-migration --name <your_change>` to generate the SQL.
   Review the `migration.sql` file. Avoid using `db push` to prevent skipping migration history.

2. **Deployment**:
   The CI/CD pipeline (`.github/workflows/deploy-vps.yml`) automatically runs:
   ```bash
   npx prisma migrate deploy
   ```
   _before_ restarting the new docker containers. This ensures the schema is ready for the new code.
