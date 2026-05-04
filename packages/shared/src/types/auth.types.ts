// User & Auth Types
export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  phone?: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type TenantRole = "owner" | "admin" | "manager" | "member" | "viewer";

export interface TenantMembership {
  id: string;
  tenantId: string;
  userId: string;
  role: TenantRole;
  permissions: string[];
  joinedAt: Date;
}

export interface AuthUser extends User {
  memberships: TenantMembership[];
  currentTenantId?: string;
  currentRole?: TenantRole;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

// Tenant Types
export type TenantPlan = "free" | "pro" | "enterprise";

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  plan: TenantPlan;
  settings: Record<string, unknown>;
  logoUrl?: string | null;
  createdAt: Date;
  updatedAt: Date;
}
