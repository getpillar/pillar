import { z } from "zod";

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

export enum Role {
  Owner = "owner",
  Admin = "admin",
  Manager = "manager",
  Member = "member",
  Viewer = "viewer",
  Client = "client",
}

export enum Permission {
  // Project Permissions
  READ_PROJECTS = "READ_PROJECTS",
  WRITE_PROJECTS = "WRITE_PROJECTS",
  DELETE_PROJECTS = "DELETE_PROJECTS",

  // Financial Permissions
  MANAGE_BILLING = "MANAGE_BILLING",
  VIEW_FINANCIALS = "VIEW_FINANCIALS",

  // User/Tenant Permissions
  MANAGE_USERS = "MANAGE_USERS",
  MANAGE_ROLES = "MANAGE_ROLES",

  // Document Permissions
  READ_DOCUMENTS = "READ_DOCUMENTS",
  WRITE_DOCUMENTS = "WRITE_DOCUMENTS",
}
export interface TenantMembership {
  id: string;
  tenantId: string;
  userId: string;
  role: Role;
  permissions: Permission[];
  joinedAt: Date;
}

export interface AuthUser extends User {
  memberships: TenantMembership[];
  currentTenantId?: string;
  currentRole?: Role;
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

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
  tenantId: z.string().uuid().optional(),
});
export type LoginPayload = z.infer<typeof LoginSchema>;

export const SwitchTenantSchema = z.object({
  tenantId: z.string().uuid(),
});
export type SwitchTenantPayload = z.infer<typeof SwitchTenantSchema>;
