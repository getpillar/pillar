// Permit Types
export type PermitStatus =
  | "pending"
  | "submitted"
  | "under_review"
  | "approved"
  | "rejected";

export interface Permit {
  id: string;
  tenantId: string;
  projectId: string;
  permitType: string;
  permitNumber?: string | null;
  issuingAgency?: string | null;
  status: PermitStatus;
  submittedAt?: Date | null;
  approvedAt?: Date | null;
  expiresAt?: Date | null;
  fees?: number | null;
  notes?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePermitInput {
  projectId: string;
  permitType: string;
  permitNumber?: string;
  issuingAgency?: string;
  submittedAt?: string;
  expiresAt?: string;
  fees?: number;
  notes?: string;
  applicationUrl?: string;
  reminderDays?: number;
}

export type UpdatePermitInput = Partial<CreatePermitInput>;

// Communication Types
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
