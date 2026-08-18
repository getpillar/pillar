import { z } from "zod";

export type WorkerCertificationCategory =
  | "osha"
  | "crane"
  | "welding"
  | "electrical"
  | "plumbing"
  | "cdl"
  | "first_aid"
  | "forklift"
  | "rigging"
  | "scaffold"
  | "confined_space"
  | "hazmat"
  | "other";

export type WorkerCertificationStatus =
  | "valid"
  | "expiring_soon"
  | "expired"
  | "revoked"
  | "pending_renewal";

export interface WorkerCertification {
  id: string;
  tenantId: string;
  workerId: string;
  certName: string;
  certNumber?: string | null;
  issuingBody?: string | null;
  category: WorkerCertificationCategory;
  issuedAt: Date | string;
  expiresAt?: Date | string | null;
  status: WorkerCertificationStatus;
  documentUrl?: string | null;
  fileName?: string | null;
  reminderDays: number;
  alertSentAt?: Date | string | null;
  notes?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;

  // Enriched
  daysToExpiry?: number | null;
  worker?: {
    id: string;
    firstName: string;
    lastName: string;
    role: string;
    trade?: string | null;
  };
}

export interface CreateWorkerCertificationInput {
  workerId: string;
  certName: string;
  certNumber?: string;
  issuingBody?: string;
  category: WorkerCertificationCategory;
  issuedAt: string;
  expiresAt?: string;
  documentUrl?: string;
  fileName?: string;
  reminderDays?: number;
  notes?: string;
}

export type UpdateWorkerCertificationInput =
  Partial<CreateWorkerCertificationInput>;

export type ComplianceEntityType =
  | "worker_certification"
  | "insurance_certificate"
  | "permit"
  | "equipment_document"
  | "subcontractor_license";

export interface InsuranceCertificate {
  id: string;
  tenantId: string;
  subcontractorId: string;
  projectId?: string | null;
  certificateType: string;
  policyNumber: string;
  insurer: string;
  agentName?: string | null;
  agentPhone?: string | null;
  agentEmail?: string | null;
  coverageAmount?: number | null;
  aggregateLimit?: number | null;
  deductible?: number | null;
  effectiveDate: Date | string;
  expirationDate: Date | string;
  status: string;
  holderName?: string | null;
  additionalInsured: boolean;
  certificateUrl?: string | null;
  fileName?: string | null;
  reminderDays: number;
  alertSentAt?: Date | string | null;
  renewalRequestedAt?: Date | string | null;
  notes?: string | null;
  createdBy?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt?: Date | string | null;
}

export interface CreateInsuranceCertificateInput {
  subcontractorId: string;
  projectId?: string;
  certificateType: string;
  policyNumber: string;
  insurer: string;
  agentName?: string;
  agentPhone?: string;
  agentEmail?: string;
  coverageAmount?: number;
  aggregateLimit?: number;
  deductible?: number;
  effectiveDate: string;
  expirationDate: string;
  holderName?: string;
  additionalInsured?: boolean;
  certificateUrl?: string;
  fileName?: string;
  reminderDays?: number;
  notes?: string;
}

export type UpdateInsuranceCertificateInput =
  Partial<CreateInsuranceCertificateInput>;

export type ComplianceAlertSeverity =
  | "info"
  | "warning"
  | "critical"
  | "expired";

export type ComplianceAlertStatus =
  | "active"
  | "acknowledged"
  | "resolved"
  | "dismissed";

export interface ComplianceAlert {
  id: string;
  tenantId: string;
  entityType: ComplianceEntityType;
  entityId: string;
  entityName: string;
  projectId?: string | null;
  relatedName?: string | null;
  expirationDate: Date | string;
  daysUntilExpiry: number;
  severity: ComplianceAlertSeverity;
  status: ComplianceAlertStatus;
  acknowledgedBy?: string | null;
  acknowledgedAt?: Date | string | null;
  resolvedAt?: Date | string | null;
  notificationSent: boolean;
  notificationSentAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ComplianceDashboardSummary {
  alertsBySeverity: {
    expired: number;
    critical: number;
    warning: number;
    info: number;
  };
  alertsByType: Record<string, number>;
  totalActiveActiveAlerts?: number;
  totalActiveAlerts: number;
}

// LIEN WAIVER LIFECYCLE TYPES & SCHEMAS

export type LienWaiverType = "CONDITIONAL" | "UNCONDITIONAL";

export type LienWaiverStatus =
  | "DRAFT"
  | "PENDING_SIGNATURE"
  | "SIGNED"
  | "REJECTED"
  | "VOID";

export interface LienWaiver {
  id: string;
  tenantId: string;
  projectId: string;
  vendorId?: string | null;
  type: LienWaiverType;
  status: LienWaiverStatus;
  amount: number;
  documentUrl?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt?: Date | string | null;

  // Populated relations
  vendor?: {
    id: string;
    name: string;
    email?: string | null;
  } | null;
  project?: {
    id: string;
    name: string;
  } | null;
}

export const createLienWaiverSchema = z.object({
  projectId: z.string().uuid().optional(),
  vendorId: z.string().uuid().optional().nullable(),
  type: z.enum(["CONDITIONAL", "UNCONDITIONAL"]),
  amount: z.number().positive(),
  status: z
    .enum(["DRAFT", "PENDING_SIGNATURE", "SIGNED", "REJECTED", "VOID"])
    .optional(),
});

export type CreateLienWaiverInput = z.infer<typeof createLienWaiverSchema>;

export const signLienWaiverSchema = z.object({
  signerName: z.string().min(1),
  signerTitle: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export type SignLienWaiverInput = z.infer<typeof signLienWaiverSchema>;

export const convertLienWaiverSchema = z.object({
  notes: z.string().optional().nullable(),
});

export type ConvertLienWaiverInput = z.infer<typeof convertLienWaiverSchema>;

export const rejectLienWaiverSchema = z.object({
  reason: z.string().min(1),
});

export type RejectLienWaiverInput = z.infer<typeof rejectLienWaiverSchema>;
