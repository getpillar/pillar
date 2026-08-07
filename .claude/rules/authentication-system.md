# Authentication System

## Overview

Pillar uses JWT-based authentication with HTTP-only cookies and Bearer token support. The system enforces multi-tenant access via `TenantMembership` validation on every request.

## Auth Flow

1. **Login**: `POST /api/v1/auth/login` → validates credentials (Argon2) → returns JWT access token + sets refresh token cookie.
2. **Request**: Client sends `Authorization: Bearer <token>` header. The `tenantPlugin` decodes the JWT and extracts `sub` (userId) and `tenantId`.
3. **Tenant Validation**: Plugin looks up `TenantMembership` to confirm the user has access to the active tenant. Caches valid memberships for 15 seconds.
4. **Token Refresh**: `POST /api/v1/auth/refresh` → validates refresh token cookie → returns new access token.
5. **Tenant Switching**: Client sends `X-Tenant-ID` header to switch active tenant context without re-authenticating.

## JWT Payload

```typescript
{
  sub: string;        // userId
  tenantId: string;   // primary tenant from login
  type?: string;      // "subcontractor" for portal tokens
  iat: number;
  exp: number;
}
```

## Key Files

| File                                        | Purpose                                                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/plugins/tenant.plugin.ts`     | Extracts tenant context from JWT, validates membership, sets `request.tenantId/userId/userRole/userPermissions` |
| `apps/api/src/plugins/auth-guard.plugin.ts` | JWT verification hook + per-IP rate limiting for protected routes                                               |
| `apps/api/src/plugins/rbac.plugin.ts`       | Role-based access control permission checks                                                                     |
| `apps/api/src/modules/auth/`                | Login, register, refresh, logout route handlers                                                                 |
| `apps/web/src/features/auth/`               | Frontend auth store (Zustand), login/register pages                                                             |
| `apps/web/src/lib/api/core.ts`              | Axios interceptors for token attachment and auto-refresh                                                        |

## Roles & Permissions

Defined as enums in `@pillar/shared`:

```typescript
import { Role, Permission } from "@pillar/shared";
```

The `TenantMembership` model stores both `role` and a JSON `permissions` array. The `tenantPlugin` parses permissions with `z.array(z.nativeEnum(Permission))` and sets them on `request.userPermissions`.

## Public Routes (No Auth Required)

Defined in `tenant.plugin.ts`:

- `/health`
- `/api/v1/auth/login`
- `/api/v1/auth/register`
- `/api/v1/auth/refresh`
- `/api/v1/invitations/validate`
- `/api/v1/invitations/accept`
- `/api/v1/client/portal`

## Subcontractor Portal Tokens

Portal tokens have `type: "subcontractor"` in the JWT. They are:

- Blocked by `authGuardPlugin` from accessing internal routes
- Allowed only on `/portal/*` endpoints
- Handled specially in `tenantPlugin` (skips standard membership check)

## Frontend Token Management

The frontend `useAuthStore` (Zustand) manages:

- `accessToken` — stored in memory, attached via Axios interceptor
- `currentTenantId` — sent as `X-Tenant-ID` header
- Auto-refresh on 401 via Axios response interceptor
- Redirect to `/login` on refresh failure
