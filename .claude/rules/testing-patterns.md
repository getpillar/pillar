# Testing Patterns

## Current State

The test infrastructure is in place but no comprehensive test suite exists yet. Test directories exist at:

- `apps/api/src/__tests__/`
- `apps/web/src/__tests__/`
- `packages/shared/src/__tests__/`

## Test File Placement

Place tests adjacent to source files:

```
apps/api/src/modules/projects/
├── projects.routes.ts
└── projects.routes.test.ts

apps/web/src/features/budget/
├── pages/BudgetPage.tsx
└── pages/BudgetPage.test.tsx
```

## API Testing with Fastify `.inject()`

Fastify's built-in `.inject()` avoids starting a real server:

```typescript
import { buildApp } from "@/app.js";

describe("Projects API", () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("should list projects for authenticated tenant", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/projects",
      headers: {
        authorization: `Bearer ${testToken}`,
        "x-tenant-id": testTenantId,
      },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toBeDefined();
  });
});
```

## Frontend Testing

Use React Testing Library + Vitest:

```typescript
import { render, screen } from "@testing-library/react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { BudgetPage } from "./BudgetPage";

const queryClient = new QueryClient();

test("renders budget page header", () => {
  render(
    <QueryClientProvider client={queryClient}>
      <BudgetPage />
    </QueryClientProvider>
  );
  expect(screen.getByText("Budget")).toBeInTheDocument();
});
```

## Test Database

Use a separate test database (`DATABASE_URL_TEST` in `.env.example`) for test isolation.

## Turbo Pipeline

Tests run via `pnpm test` which invokes the Turbo `test` task. The task has `passThroughEnv` configured for all required env vars.

## Key Principles

- Test tenant isolation — verify queries only return data for the authenticated tenant.
- Test validation — verify Zod schemas reject invalid input.
- Test error handling — verify appropriate HTTP status codes for error cases.
- Test cache behavior — verify cache hits/misses and invalidation.
- Never test Prisma-generated code — focus on business logic and API contracts.
