import { z } from "zod";

// User & Auth Types
export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  phone?: string | null;
  isActive?: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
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

  // Financial & Budget Permissions
  MANAGE_BILLING = "MANAGE_BILLING",
  VIEW_FINANCIALS = "VIEW_FINANCIALS",
  MANAGE_BUDGET = "MANAGE_BUDGET",
  MANAGE_CHANGE_ORDERS = "MANAGE_CHANGE_ORDERS",
  MANAGE_PAYMENTS = "MANAGE_PAYMENTS",

  // Field & Operational Permissions
  MANAGE_RFIS = "MANAGE_RFIS",
  MANAGE_SUBMITTALS = "MANAGE_SUBMITTALS",
  MANAGE_TASKS = "MANAGE_TASKS",

  // User/Tenant Permissions
  MANAGE_USERS = "MANAGE_USERS",
  MANAGE_ROLES = "MANAGE_ROLES",

  // Document Permissions
  READ_DOCUMENTS = "READ_DOCUMENTS",
  WRITE_DOCUMENTS = "WRITE_DOCUMENTS",
}

export const ALL_PERMISSIONS = Object.values(Permission);

export const DEFAULT_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  [Role.Owner]: ALL_PERMISSIONS,
  [Role.Admin]: ALL_PERMISSIONS,
  [Role.Manager]: [
    Permission.READ_PROJECTS,
    Permission.WRITE_PROJECTS,
    Permission.VIEW_FINANCIALS,
    Permission.MANAGE_BUDGET,
    Permission.MANAGE_CHANGE_ORDERS,
    Permission.MANAGE_PAYMENTS,
    Permission.MANAGE_RFIS,
    Permission.MANAGE_SUBMITTALS,
    Permission.MANAGE_TASKS,
    Permission.READ_DOCUMENTS,
    Permission.WRITE_DOCUMENTS,
  ],
  [Role.Member]: [
    Permission.READ_PROJECTS,
    Permission.MANAGE_TASKS,
    Permission.MANAGE_RFIS,
    Permission.MANAGE_SUBMITTALS,
    Permission.READ_DOCUMENTS,
    Permission.WRITE_DOCUMENTS,
  ],
  [Role.Viewer]: [Permission.READ_PROJECTS, Permission.READ_DOCUMENTS],
  [Role.Client]: [Permission.READ_PROJECTS, Permission.READ_DOCUMENTS],
};

export interface TenantMembership {
  id?: string;
  tenantId: string;
  userId?: string;
  role?: Role | string;
  permissions?: Permission[];
  joinedAt?: Date | string;
  tenant?: {
    id?: string;
    name?: string;
    slug?: string;
  };
  tenantName?: string;
  tenantSlug?: string;
}

export interface AuthUser extends User {
  memberships?: TenantMembership[];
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
  password: z.string().min(1).max(128),
  tenantId: z.string().uuid().optional(),
});
export type LoginPayload = z.infer<typeof LoginSchema>;

export const SwitchTenantSchema = z.object({
  tenantId: z.string().uuid(),
});
export type SwitchTenantPayload = z.infer<typeof SwitchTenantSchema>;

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password cannot exceed 128 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number")
    .regex(
      /[^a-zA-Z0-9]/,
      "Password must contain at least one special character",
    ),
  name: z.string().min(2).max(100),
  tenantName: z.string().min(2).max(100),
});
export type RegisterPayload = z.infer<typeof RegisterSchema>;

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password cannot exceed 128 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number")
    .regex(
      /[^a-zA-Z0-9]/,
      "Password must contain at least one special character",
    ),
});
export type ChangePasswordPayload = z.infer<typeof ChangePasswordSchema>;

export const ForgotPasswordSchema = z.object({
  email: z.string().email(),
});
export type ForgotPasswordPayload = z.infer<typeof ForgotPasswordSchema>;

export const ResetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password cannot exceed 128 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number")
    .regex(
      /[^a-zA-Z0-9]/,
      "Password must contain at least one special character",
    ),
});
export type ResetPasswordPayload = z.infer<typeof ResetPasswordSchema>;

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().optional(),
  tenantId: z.string().uuid().optional(),
});
export type RefreshTokenPayload = z.infer<typeof RefreshTokenSchema>;
