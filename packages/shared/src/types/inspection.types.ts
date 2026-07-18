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

export type CreateInspectionInput = Omit<
  Inspection,
  | "id"
  | "tenantId"
  | "inspectionNumber"
  | "createdAt"
  | "updatedAt"
  | "project"
  | "inspector"
  | "creator"
>;

export type UpdateInspectionInput = Partial<CreateInspectionInput>;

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

export type CreatePunchListItemInput = Omit<
  PunchListItem,
  | "id"
  | "tenantId"
  | "createdAt"
  | "updatedAt"
  | "resolvedAt"
  | "resolvedBy"
  | "verifiedAt"
  | "verifiedBy"
>;

export type UpdatePunchListItemInput = Partial<CreatePunchListItemInput>;
