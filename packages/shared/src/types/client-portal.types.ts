import { z } from "zod";

export const ClientPortalTokenParamSchema = z.object({
  token: z
    .string()
    .min(1, "Token is required")
    .regex(/^[a-f0-9]{64}$/i, "Invalid client access token format"),
});
export type ClientPortalTokenParam = z.infer<
  typeof ClientPortalTokenParamSchema
>;

export const ClientPortalPhotosQuerySchema = z.object({
  category: z.enum(["progress", "completion"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ClientPortalPhotosQueryInput = z.infer<
  typeof ClientPortalPhotosQuerySchema
>;

export const ClientPortalUpdatesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ClientPortalUpdatesQueryInput = z.infer<
  typeof ClientPortalUpdatesQuerySchema
>;

export interface ClientPortalProjectOverview {
  id: string;
  name: string;
  description?: string | null;
  status: string;
  city?: string | null;
  state?: string | null;
  startDate?: Date | string | null;
  estimatedEnd?: Date | string | null;
  coverImage?: string | null;
  tenant?: {
    name: string;
    logoUrl?: string | null;
  } | null;
  metrics: {
    totalTasks: number;
    completedTasks: number;
    progressPercentage: number;
  };
}

export interface ClientPortalMilestone {
  title: string;
  dueDate: Date | string | null;
  status: string;
  progress: number;
}

export interface ClientPortalProgress {
  overallProgress: number;
  totalTasks: number;
  completedTasks: number;
  statusBreakdown: {
    pending: number;
    in_progress: number;
    completed: number;
  };
  milestones: ClientPortalMilestone[];
}

export interface ClientPortalPhoto {
  id: string;
  url: string;
  thumbnailUrl?: string | null;
  caption?: string | null;
  category: string;
  takenAt: Date | string;
}

export interface ClientPortalUpdate {
  id: string;
  title: string;
  body: string;
  createdAt: Date | string;
  author?: {
    name: string;
  } | null;
}

export interface ClientPortalBudget {
  totalBudget: number;
  percentSpent: number;
  isOnBudget: boolean;
  currency: string;
}

export interface ClientAccessConfig {
  clientAccessEnabled: boolean;
  clientAccessToken: string;
  accessToken: string;
  portalUrl: string;
}
