# Queue System

## Overview

Pillar uses **BullMQ** backed by Redis for asynchronous background job processing. The worker runs as a separate process from the API server.

## Architecture

```
API Server (apps/api/src/app.ts)
  └─ systemQueue.add("job-name", payload)
       └─ Redis Queue
            └─ BullMQ Worker (apps/api/src/worker.ts)
                 └─ jobProcessor(job)
```

## Queue Names

Five named queues handle different job categories:

| Queue           | Purpose                                      |
| --------------- | -------------------------------------------- |
| `notifications` | In-app and email notifications               |
| `reports`       | PDF generation (lien waivers, owner reports) |
| `bulk-imports`  | CSV/bulk data imports (budget items)         |
| `analytics`     | Forecast generation, risk radar computation  |
| `system`        | Audit logs, compliance scans                 |

## Worker Process

The worker (`apps/api/src/worker.ts`) processes all queues with a unified job processor. Each job runs inside a `tenantContext.run()` to ensure proper tenant isolation.

### Supported Job Types

| Job Name                     | Queue         | Purpose                                  |
| ---------------------------- | ------------- | ---------------------------------------- |
| `process-notifications`      | notifications | Dispatch in-app/email notifications      |
| `generate-lien-waiver`       | reports       | Generate lien waiver PDFs                |
| `generate-owner-report`      | reports       | Generate weekly owner report PDFs        |
| `generate-project-forecast`  | analytics     | Run project forecast algorithms          |
| `generate-cashflow-forecast` | analytics     | Cash flow prediction                     |
| `generate-risk-radar`        | analytics     | Risk analysis computation                |
| `bulk-import-budget`         | bulk-imports  | Process CSV budget item imports          |
| `run-compliance-scan`        | system        | Scan tenant for compliance violations    |
| `write-audit-log`            | system        | Persist audit log entries asynchronously |

## Enqueueing Jobs

Use the `systemQueue` from `@/common/queues.js`:

```typescript
import { systemQueue } from "@/common/queues.js";

await systemQueue.add(
  "generate-project-forecast",
  {
    tenantId: request.tenantId,
    userId: request.userId,
    projectId,
  },
  {
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: true,
  },
);
```

## Audit Log Bridge

Database mutations are bridged to the `system` queue for asynchronous audit log persistence:

```typescript
// In app.ts
dbEventEmitter.on("audit:log", (payload) => {
  systemQueue.add("write-audit-log", payload, {
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: true,
  });
});
```

## Running the Worker

```bash
pnpm --filter @pillar/api dev:worker    # Development
```

In Docker, the worker runs as a separate container (`pillar-worker`) with the same image but different command.

## Job Patterns

- Always include `tenantId` and `userId` in job data.
- Use `attempts: 3` with exponential backoff for retryable jobs.
- Set `removeOnComplete: true` to prevent Redis memory bloat.
- Log job processing with `logger.info` for observability.
- Use `job.updateProgress()` for long-running jobs (e.g., bulk imports).
