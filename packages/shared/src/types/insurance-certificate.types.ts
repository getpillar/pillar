// Insurance Certificate (COI) Types — Phase 8.1

export type InsuranceCertificateType =
  | "general_liability"
  | "workers_comp"
  | "auto_liability"
  | "umbrella"
  | "professional_liability"
  | "builders_risk"
  | "pollution"
  | "other";

export type InsuranceCertificateStatus =
  | "active"
  | "expiring_soon"
  | "expired"
  | "renewed"
  | "cancelled";

export interface InsuranceCertificate {
  id: string;
  tenantId: string;
  subcontractorId: string;
  projectId?: string | null;
  certificateType: InsuranceCertificateType;
  policyNumber: string;
  insurer: string;
  agentName?: string | null;
  agentPhone?: string | null;
  agentEmail?: string | null;
  coverageAmount?: number | null;
  aggregateLimit?: number | null;
  deductible?: number | null;
  effectiveDate: Date;
  expirationDate: Date;
  status: InsuranceCertificateStatus;
  holderName?: string | null;
  additionalInsured: boolean;
  certificateUrl?: string | null;
  fileName?: string | null;
  reminderDays: number;
  alertSentAt?: Date | null;
  renewalRequestedAt?: Date | null;
  notes?: string | null;
  createdBy?: string | null;
  createdAt: Date;
  updatedAt: Date;

  // Enriched fields (computed in API)
  daysToExpiry?: number | null;
  isExpired?: boolean;
  isExpiringSoon?: boolean;

  // Relations
  subcontractor?: { id: string; companyName: string } | null;
  project?: { id: string; name: string } | null;
}
