// Inspection Types
export type InspectionType =
  | "structural"
  | "electrical"
  | "plumbing"
  | "fire_safety"
  | "hvac"
  | "roofing"
  | "foundation"
  | "final"
  | "other";
export type InspectionStatus =
  | "scheduled"
  | "in_progress"
  | "passed"
  | "failed"
  | "needs_reinspection"
  | "cancelled";
export type InspectionResult = "pass" | "fail" | "conditional_pass";

export interface Inspection {
  id: string;
  tenantId: string;
  projectId: string;
  inspectionNumber: string;
  inspectionType: InspectionType;
  title: string;
  description?: string | null;
  status: InspectionStatus;
  result?: InspectionResult | null;
  inspectorId?: string | null;
  inspectorName?: string | null;
  inspectorCompany?: string | null;
  scheduledDate: Date;
  scheduledTime?: string | null;
  completedDate?: Date | null;
  location?: string | null;
  drawingRef?: string | null;
  specSection?: string | null;
  findings?: string | null;
  deficiencies?: string | null;
  correctiveActions?: string | null;
  costImpact: boolean;
  scheduleImpact: boolean;
  estimatedCost?: number | null;
  delayDays?: number | null;
  reportUrl?: string | null;
  photoUrls: string[];
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;

  // Relations
  project?: { id: string; name: string } | null;
  inspector?: { id: string; name: string } | null;
  creator?: { id: string; name: string } | null;
}

export interface CreateInspectionInput {
  projectId: string;
  inspectionType: InspectionType;
  title: string;
  description?: string;
  inspectorId?: string;
  inspectorName?: string;
  inspectorCompany?: string;
  scheduledDate: string;
  scheduledTime?: string;
  location?: string;
  drawingRef?: string;
  specSection?: string;
}

export type UpdateInspectionInput = Partial<CreateInspectionInput>;

export interface CompleteInspectionInput {
  result: "pass" | "fail" | "conditional_pass";
  findings?: string;
  deficiencies?: string;
  correctiveActions?: string;
  costImpact?: boolean;
  scheduleImpact?: boolean;
  estimatedCost?: number;
  delayDays?: number;
}

export interface PunchListItem {
  id: string;
  tenantId: string;
  projectId: string;
  title: string;
  category?: string;
  priority?: string;
  location?: string;
  floor?: string;
  room?: string;
  description: string;
  dueDate?: Date | string;
  status: string;
  resolution?: string | null;
  resolvedAt?: Date | null;
  resolvedBy?: string | null;
  verifiedAt?: Date | null;
  verifiedBy?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePunchListItemInput {
  projectId: string;
  title: string;
  description?: string;
  category?:
    | "general"
    | "electrical"
    | "plumbing"
    | "hvac"
    | "structural"
    | "finish"
    | "landscape"
    | "other";
  priority?: "low" | "medium" | "high" | "critical";
  location?: string;
  floor?: string;
  room?: string;
  drawingRef?: string;
  assignedToId?: string;
  dueDate?: string;
  notes?: string;
}

export type UpdatePunchListItemInput = Partial<CreatePunchListItemInput>;

export interface InspectionTemplateDTO {
  id: string;
  inspectionType: InspectionType;
  title: string;
  description: string;
  specSection: string;
  items: string[];
}

export interface COReadinessReportDTO {
  score: number;
  breakdown: {
    permits: { total: number; approved: number; score: number };
    inspections: { total: number; passed: number; score: number };
    punchList: { total: number; closed: number; score: number };
    finalInspectionPassed: boolean;
  };
  blockers: string[];
}

export interface ThirdPartyInspectorSummaryDTO {
  inspectorName: string;
  inspectorCompany: string;
  totalInspections: number;
  passCount: number;
  failCount: number;
  passRate: number;
  openDeficiencies: number;
}
