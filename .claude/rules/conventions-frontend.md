# Frontend Conventions

## Feature-Driven Architecture

The web app (`apps/web`) uses a feature-grouped structure:

```
apps/web/src/
├── features/           # Domain-specific feature modules
│   ├── auth/           # Login, register, auth store
│   ├── dashboard/      # Main dashboard views
│   ├── projects/       # Project CRUD, detail pages
│   ├── budget/         # Budget management
│   ├── rfis/           # RFI lifecycle
│   ├── field-ops/      # Daily logs, inspections
│   ├── equipment/      # Asset tracking
│   ├── procurement/    # Purchase orders
│   ├── labor/          # Timecards, per diem
│   ├── compliance/     # Insurance, licenses
│   ├── finance/        # Payments, retainage
│   ├── analytics/      # Charts, forecasts
│   ├── pillar-ai/      # AI chat, SSE streaming
│   ├── documents/      # File management
│   ├── subcontractors/ # Subcontractor management
│   ├── submittals/     # Submittal workflow
│   ├── change-orders/  # Change orders
│   ├── permits/        # Permits
│   ├── properties/     # Property portfolio
│   ├── crm/            # Customer management
│   ├── inventory/      # Stock management
│   ├── portals/        # External portals
│   ├── reports/        # Report views
│   ├── notifications/  # Notification center
│   ├── settings/       # App settings
│   ├── landing/        # Public landing pages
│   ├── bim/            # BIM viewer
│   └── activity/       # Activity feeds
├── components/         # Shared UI components
│   ├── ui/             # Reusable primitives (PageHeader, StatusBadge, etc.)
│   └── layouts/        # Layout wrappers
├── lib/                # Shared utilities
│   ├── api/            # API client modules (one per domain)
│   ├── offline/        # Offline sync queue (IndexedDB)
│   ├── constants.ts    # App-wide constants
│   ├── query-keys.ts   # React Query key factories
│   ├── navigation.ts   # Navigation configuration
│   └── utils.ts        # Shared helper functions
├── stores/             # Zustand stores
├── routes/             # React Router route definitions
│   ├── index.tsx       # Root router
│   ├── protected.routes.tsx
│   ├── public.routes.tsx
│   └── domain/         # Domain-specific route groups
├── styles/             # Global CSS
└── main.tsx            # App entry point
```

## API Client Pattern

API clients live in `apps/web/src/lib/api/` with one file per domain:

```typescript
// apps/web/src/lib/api/projects.api.ts
import { api } from "./core";
import type { Project, CreateProjectInput } from "@pillar/shared";

export const projectsApi = {
  list: (params?: { page?: number; limit?: number }) =>
    api.get<{ data: Project[]; total: number }>("/projects", { params }),

  get: (id: string) => api.get<{ data: Project }>(`/projects/${id}`),

  create: (data: CreateProjectInput) =>
    api.post<{ data: Project }>("/projects", data),

  update: (id: string, data: Partial<CreateProjectInput>) =>
    api.patch<{ data: Project }>(`/projects/${id}`, data),

  delete: (id: string) => api.delete(`/projects/${id}`),
};
```

The core Axios instance (`lib/api/core.ts`) automatically:

- Attaches the JWT `Authorization` header from `useAuthStore`
- Sends `X-Tenant-ID` header for multi-tenant context
- Handles token refresh on 401 responses
- Queues failed mutations for offline sync

## React Query Patterns

Use `@tanstack/react-query` (v5) for server state management:

```typescript
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { projectsApi } from "@/lib/api/projects.api";
import { queryKeys } from "@/lib/query-keys";

// Query
export const useProjects = (params) =>
  useQuery({
    queryKey: queryKeys.projects.list(params),
    queryFn: () => projectsApi.list(params).then((r) => r.data),
  });

// Mutation with cache invalidation
export const useCreateProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: projectsApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    },
  });
};
```

Query key factories are centralized in `lib/query-keys.ts`.

## State Management

- **Server state**: React Query (cache, loading, error states)
- **Client state**: Zustand stores in `stores/` (e.g., `useBreadcrumbStore`)
- **Auth state**: `useAuthStore` in `features/auth/` (tokens, tenant, user)

## Component Library

Pillar uses **Radix UI** primitives styled with **Tailwind CSS**. Shared UI components live in `components/ui/`:

- `PageHeader` — Consistent page title + breadcrumb
- `StatusBadge` — Color-coded status labels
- `EmptyState` — Zero-data placeholder
- `LoadingSpinner` / `Skeleton` / `CardSkeleton` / `TableSkeleton` — Loading states
- `CommandPalette` — Keyboard-driven command interface
- `CsvImportModal` — Bulk CSV import dialog
- `MentionTextarea` — @mention-enabled text input
- `NetworkStatus` — Online/offline indicator
- `Breadcrumbs` — Navigation breadcrumbs
- `ErrorBoundary` — React error boundary wrapper

Always check `components/ui/` before creating new shared components.

## Routing

React Router v6 with a protected/public split:

- `routes/public.routes.tsx` — Login, register, landing
- `routes/protected.routes.tsx` — All authenticated routes
- `routes/domain/` — Domain-specific nested routes

## File Naming

- Pages: `PascalCase.tsx` (e.g., `ProjectDetailPage.tsx`)
- Components: `PascalCase.tsx` (e.g., `BudgetTable.tsx`)
- Hooks: `camelCase.ts` prefixed with `use` (e.g., `useProjects.ts`)
- API clients: `kebab-case.api.ts` (e.g., `field-ops.api.ts`)
- Types: imported from `@pillar/shared`, never duplicated locally
