// RFI Types
export type RfiStatus =
  | "draft"
  | "open"
  | "under_review"
  | "answered"
  | "closed"
  | "void";
export type RfiPriority = "low" | "normal" | "high" | "urgent";
export type BallInCourt =
  | "contractor"
  | "architect"
  | "engineer"
  | "owner"
  | "consultant";

export interface RFI {
  id: string;
  tenantId: string;
  projectId: string;
  rfiNumber: string;
  subject: string;
  question: string;
  suggestedAnswer?: string | null;
  drawingRef?: string | null;
  specSection?: string | null;
  location?: string | null;
  status: RfiStatus;
  priority: RfiPriority;
  assignedToId?: string | null;
  ballInCourt: BallInCourt;
  dateSubmitted?: Date | null;
  dateRequired: Date;
  dateAnswered?: Date | null;
  dateClosed?: Date | null;
  costImpact: boolean;
  scheduleImpact: boolean;
  costAmount?: number | null;
  scheduleDays?: number | null;
  impactNotes?: string | null;
  officialAnswer?: string | null;
  answeredById?: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;

  // Relations that will be returned by API
  assignedTo?: { id: string; name: string; email: string } | null;
  creator?: { id: string; name: string } | null;
  _count?: { responses: number; attachments: number };
  daysUntilDue?: number;
  isOverdue?: boolean;
}

export interface AgingDistribution {
  bucket0To7: number;
  bucket8To14: number;
  bucket15To30: number;
  bucket30Plus: number;
}

export interface BallInCourtSummary {
  party: BallInCourt;
  totalCount: number;
  overdueCount: number;
  avgDaysOpen: number;
}

export interface CycleTimeMetrics {
  avgResponseDays: number;
  targetResponseDays: number;
  totalOpenCount: number;
  totalOverdueCount: number;
  agingDistribution: AgingDistribution;
  ballInCourtBreakdown: BallInCourtSummary[];
}

export interface CycleTimeIntelligenceResponse {
  rfis: CycleTimeMetrics;
  submittals: CycleTimeMetrics;
  overallHealthScore: number;
}
