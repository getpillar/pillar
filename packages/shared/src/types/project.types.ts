import { z } from "zod";

// Project Types
export type ProjectType =
  | "residential"
  | "commercial"
  | "renovation"
  | "land_development"
  | "mixed_use";
export type ProjectStatus =
  | "planning"
  | "active"
  | "on_hold"
  | "completed"
  | "cancelled";

export interface Project {
  id: string;
  tenantId: string;
  name: string;
  description?: string | null;
  projectType?: ProjectType | null;
  status: ProjectStatus;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  startDate?: Date | null;
  estimatedEnd?: Date | null;
  actualEnd?: Date | null;
  budget?: number | null;
  currency: string;
  coverImage?: string | null;
  createdBy?: string | null;
  createdAt: Date;
  updatedAt: Date;
  clientAccessEnabled?: boolean;
}

export type CreateProjectInput = Omit<
  Project,
  "id" | "tenantId" | "createdAt" | "updatedAt" | "createdBy" | "progress"
>;

export type UpdateProjectInput = Partial<CreateProjectInput>;

export interface CreateProjectUpdateInput {
  title: string;
  body: string;
  audience?: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  status: ProjectStatus;
  progress: number;
  budgetSpent: number;
  budgetTotal: number;
  tasksCompleted: number;
}

export interface ScopeCreepData {
  hasBaseline: boolean;
  baselineBudget: number | null;
  baselineScheduleDays: number | null;
  budgetImpactAmount: number;
  budgetCreepPercentage: number;
  budgetAlertLevel: "ok" | "warning" | "critical";
  scheduleImpactDays: number;
  scheduleCreepPercentage: number;
  scheduleAlertLevel: "ok" | "warning" | "critical";
}

export const ScopeCreepResponseSchema = z.object({
  success: z.boolean(),
  data: z
    .object({
      hasBaseline: z.boolean(),
      baselineBudget: z.number().nullable(),
      baselineScheduleDays: z.number().nullable(),
      budgetImpactAmount: z.number(),
      budgetCreepPercentage: z.number(),
      budgetAlertLevel: z.enum(["ok", "warning", "critical"]),
      scheduleImpactDays: z.number(),
      scheduleCreepPercentage: z.number(),
      scheduleAlertLevel: z.enum(["ok", "warning", "critical"]),
    })
    .optional(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
    })
    .optional(),
});

export interface ProjectContact {
  id: string;
  tenantId: string;
  projectId: string;
  name: string;
  company?: string | null;
  role: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  notes?: string | null;
  isPrimary: boolean;
  createdBy?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt?: Date | string | null;
}

export type CreateProjectContactInput = Omit<
  ProjectContact,
  | "id"
  | "tenantId"
  | "createdAt"
  | "updatedAt"
  | "deletedAt"
  | "createdBy"
  | "projectId"
>;

export type UpdateProjectContactInput = Partial<CreateProjectContactInput>;
