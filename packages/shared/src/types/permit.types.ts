import { z } from "zod";

// ==========================================
// PERMIT TYPES & ENUMS
// ==========================================

export type PermitStatus =
  | "pending"
  | "submitted"
  | "under_review"
  | "approved"
  | "rejected"
  | "expired";

export const PERMIT_STATUSES: [PermitStatus, ...PermitStatus[]] = [
  "pending",
  "submitted",
  "under_review",
  "approved",
  "rejected",
  "expired",
];

export const PermitStatusSchema = z.enum(PERMIT_STATUSES);

// ==========================================
// PERMIT ZOD SCHEMAS
// ==========================================

export const CreatePermitSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  permitType: z.string().min(1, "Permit type is required"),
  permitNumber: z.string().optional(),
  issuingAgency: z.string().optional(),
  submittedAt: z.string().optional(),
  expiresAt: z.string().optional(),
  fees: z.number().optional(),
  notes: z.string().optional(),
  applicationUrl: z
    .string()
    .url("Invalid application URL")
    .optional()
    .or(z.literal("")),
  reminderDays: z.number().int().min(1).max(365).optional(),
});

export const UpdatePermitSchema = CreatePermitSchema.partial()
  .omit({ projectId: true })
  .extend({
    status: PermitStatusSchema.optional(),
    approvedAt: z.string().optional(),
    approvalUrl: z
      .string()
      .url("Invalid approval URL")
      .optional()
      .or(z.literal("")),
  });

export const ApprovePermitSchema = z.object({
  permitNumber: z.string().optional(),
  expiresAt: z.string().optional(),
});

export const PermitQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: PermitStatusSchema.optional(),
  search: z.string().optional(),
  permitType: z.string().optional(),
});

export const ExpiringPermitQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  days: z.coerce.number().int().min(1).max(365).default(60),
});

export type CreatePermitInput = z.infer<typeof CreatePermitSchema>;
export type UpdatePermitInput = z.infer<typeof UpdatePermitSchema>;
export type ApprovePermitInput = z.infer<typeof ApprovePermitSchema>;
export type PermitQueryInput = z.infer<typeof PermitQuerySchema>;
export type ExpiringPermitQueryInput = z.infer<
  typeof ExpiringPermitQuerySchema
>;

// ==========================================
// PERMIT INTERFACES
// ==========================================

export interface Permit {
  id: string;
  tenantId: string;
  projectId: string;
  permitType: string;
  permitNumber?: string | null;
  issuingAgency?: string | null;
  status: PermitStatus;
  submittedAt?: Date | string | null;
  reviewStarted?: Date | string | null;
  approvedAt?: Date | string | null;
  expiresAt?: Date | string | null;
  fees?: number | null;
  notes?: string | null;
  applicationUrl?: string | null;
  approvalUrl?: string | null;
  reminderDays?: number;
  reminderSent?: boolean;
  daysToExpiry?: number | null;
  isExpired?: boolean;
  isExpiringSoon?: boolean;
  project?: {
    id: string;
    name: string;
  };
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt?: Date | string | null;
}

// ==========================================
// COMMUNICATION TYPES
// ==========================================

export type NotificationPriority = "low" | "normal" | "high" | "urgent";

export interface Notification {
  id: string;
  tenantId: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  link?: string | null;
  priority: NotificationPriority;
  isRead: boolean;
  readAt?: Date | null;
  createdAt: Date;
}

export type {
  NotificationDigestFrequency,
  NotificationPreference,
  UpdateNotificationPreferenceInput,
} from "./notification.types.js";

export type ProjectUpdateAudience = "internal" | "client";

export interface ProjectUpdate {
  id: string;
  tenantId: string;
  projectId: string;
  title: string;
  body: string;
  audience: ProjectUpdateAudience;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}
