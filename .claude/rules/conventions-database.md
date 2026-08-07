# Database Conventions

## Schema Organization

Prisma uses a **multi-schema** layout in `packages/database/prisma/schema/`. Each domain has its own `.prisma` file:

```
prisma/schema/
├── base.prisma           # Datasource, generator, Tenant/User models
├── auth.prisma           # AuthSession, TenantMembership, RefreshToken
├── projects.prisma       # Project, ProjectPhase, ProjectMember
├── tasks.prisma          # Task (hierarchical with parent/child)
├── budget.prisma         # BudgetItem, CostCode
├── finance.prisma        # Expense, PaymentApplication, Retainage, LienWaiver
├── rfis.prisma           # RFI, RFIResponse, RFIAttachment
├── field-ops.prisma      # DailyLog, Inspection, ConcretePour
├── procurement.prisma    # PurchaseOrder, PurchaseOrderItem, Vendor
├── compliance.prisma     # InsuranceCertificate, ComplianceAlert, License
├── labor.prisma          # Timecard, PerDiem, LaborPlanner
├── inventory.prisma      # InventoryItem, WarehouseLocation
├── notifications.prisma  # Notification, NotificationPreference
├── safety.prisma         # ToolBoxTalk, SafetyIncident
├── documents.prisma      # Document, DocumentVersion
├── properties.prisma     # Property, PropertyUnit
├── analytics.prisma      # ForecastSnapshot, RiskRadarEntry
├── permits.prisma        # Permit
├── pillar-ai.prisma      # AIConversation, AIMessage
├── reports.prisma        # OwnerWeeklyReport
├── subcontractors.prisma # Subcontractor
├── invitations.prisma    # Invitation
├── bim.prisma            # BIMModel
├── communications.prisma # Meeting, MeetingMinutes
├── erp.prisma            # ERPIntegration, ERPSyncLog
└── fuel-mileage.prisma   # FuelLog, MileageEntry
```

## Multi-Tenancy Rules

Every core model MUST have a `tenantId String` field with an `@index` and a relation to the `Tenant` model.

```prisma
model Equipment {
  id        String   @id @default(uuid())
  tenantId  String
  tenant    Tenant   @relation(fields: [tenantId], references: [id])
  name      String
  // ...
  @@index([tenantId])
}
```

**Never** create a model without `tenantId` unless it is:

- The `Tenant` model itself
- A system-level model (e.g., `SystemAuditLog`, which has `tenantId` but at the audit level)
- A pure join table where both parents already carry `tenantId`

## Naming Conventions

- **Models**: PascalCase singular (`Project`, `BudgetItem`, `PurchaseOrder`)
- **Fields**: camelCase (`tenantId`, `createdAt`, `costCode`)
- **Enums**: UPPER_SNAKE_CASE values (`PENDING`, `IN_PROGRESS`, `COMPLETED`)
- **Schema files**: kebab-case matching the domain (`field-ops.prisma`, `change-orders.prisma`)

## tenantContext (AsyncLocalStorage)

Pillar uses `tenantContext` from `@pillar/database` — an `AsyncLocalStorage` instance that carries `tenantId` and `userId` through the entire request lifecycle.

- Set automatically by `tenantPlugin` in `apps/api/src/plugins/tenant.plugin.ts`
- Used by Prisma middleware for telemetry and audit logging
- Workers set it via `tenantContext.run()` before processing jobs

```typescript
import { tenantContext } from "@pillar/database";

// Reading in middleware or service:
const store = tenantContext.getStore();
const tenantId = store?.tenantId;
```

## Query Patterns

Always scope queries with `tenantId`:

```typescript
// CORRECT
const projects = await prisma.project.findMany({
  where: { tenantId: request.tenantId },
});

// WRONG — never do this
const projects = await prisma.project.findMany();
```

Always use pagination on `findMany`:

```typescript
const items = await prisma.budgetItem.findMany({
  where: { tenantId, projectId },
  take: limit,
  skip: offset,
  orderBy: { createdAt: "desc" },
});
```

Use `$transaction` for multi-step mutations:

```typescript
await prisma.$transaction(async (tx) => {
  await tx.rfi.update({ where: { id: rfiId }, data: { status: "CLOSED" } });
  await tx.rfiResponse.create({ data: { rfiId, content, isOfficial: true } });
});
```

## Seeds

Seed file lives at `packages/database/prisma/seed.ts`. Run with `pnpm db:seed`.
