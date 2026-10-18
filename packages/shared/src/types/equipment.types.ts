// Equipment Types
export type EquipmentCategory =
  | "tool"
  | "vehicle"
  | "heavy_equipment"
  | "safety"
  | "electronics"
  | "other";
export type EquipmentStatus =
  | "available"
  | "checked_out"
  | "maintenance"
  | "retired"
  | "lost";
export type EquipmentCondition =
  | "excellent"
  | "good"
  | "fair"
  | "poor"
  | "needs_repair";

export interface Equipment {
  id: string;
  tenantId: string;
  assetTag: string;
  name: string;
  category: EquipmentCategory;
  model?: string | null;
  serialNumber?: string | null;
  status: EquipmentStatus;
  condition: EquipmentCondition;
  currentProjectId?: string | null;
  maintenanceIntervalDays?: number | null;
  nextMaintenanceDate?: Date | null;
  lastMaintenanceDate?: Date | null;
  imageUrl?: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;

  // Relations
  currentProject?: { id: string; name: string } | null;
  totalAssignments?: number;
  totalMaintenanceRecords?: number;
  maintenanceDue?: boolean;
}

export interface EquipmentAssignment {
  id: string;
  tenantId: string;
  equipmentId: string;
  projectId?: string | null;
  assignedToId: string;
  assignedById: string;
  purpose?: string | null;
  checkedOutAt: Date;
  expectedReturnAt?: Date | null;
  checkedInAt?: Date | null;
  checkedInById?: string | null;
  conditionOut: EquipmentCondition;
  conditionIn?: EquipmentCondition | null;

  // Relations
  assignedTo?: { id: string; name: string } | null;
  assignedBy?: { id: string; name: string } | null;
  checkedInBy?: { id: string; name: string } | null;
  project?: { id: string; name: string } | null;
}

export interface CreateEquipmentInput {
  assetTag: string;
  name: string;
  category: EquipmentCategory;
  model?: string;
  manufacturer?: string;
  serialNumber?: string;
  status?: EquipmentStatus;
  condition: EquipmentCondition;
  currentProjectId?: string;
  storageLocation?: string;
  maintenanceIntervalDays?: number;
  nextMaintenanceDate?: string;
  lastMaintenanceDate?: string;
  imageUrl?: string;
  notes?: string;
  isActive?: boolean;
}

export type UpdateEquipmentInput = Partial<CreateEquipmentInput>;

export type EquipmentCheckoutInput = Omit<
  EquipmentAssignment,
  | "id"
  | "tenantId"
  | "equipmentId"
  | "checkedOutAt"
  | "checkedInAt"
  | "checkedInById"
  | "conditionIn"
  | "assignedTo"
  | "assignedBy"
  | "checkedInBy"
  | "project"
>;

export type EquipmentCheckinInput = {
  conditionIn: EquipmentCondition;
  checkedInById?: string;
  notes?: string;
};

export interface EquipmentIdleCostItem {
  equipmentId: string;
  assetTag: string;
  name: string;
  category: EquipmentCategory;
  status: EquipmentStatus;
  currentProjectId?: string | null;
  projectName?: string | null;
  assignedDays: number;
  idleDays: number;
  totalDays: number;
  utilizationRate: number;
  estimatedDailyRate: number;
  totalIdleCost: number;
  isUnderutilized: boolean;
  recommendation: string;
}

export interface EquipmentCategoryCostSummary {
  category: EquipmentCategory;
  totalCount: number;
  idleCount: number;
  totalIdleCost: number;
  avgUtilizationRate: number;
}

export interface EquipmentUtilizationSummary {
  lookbackDays: number;
  totalEquipmentCount: number;
  totalIdleCost: number;
  overallUtilizationRate: number;
  underutilizedCount: number;
  categoryBreakdown: EquipmentCategoryCostSummary[];
}

export interface EquipmentUtilizationSummaryResponse {
  summary: EquipmentUtilizationSummary;
  items: EquipmentIdleCostItem[];
}

export type MaintenanceType =
  | "scheduled"
  | "preventive"
  | "repair"
  | "inspection"
  | "calibration"
  | "emergency";

export type MaintenanceStatus =
  | "scheduled"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "overdue";

export type MaintenancePriority = "low" | "normal" | "high" | "urgent";

export type EquipmentDocumentType =
  | "manual"
  | "warranty"
  | "certificate"
  | "inspection_report"
  | "invoice"
  | "insurance"
  | "license";

export interface EquipmentMaintenance {
  id: string;
  tenantId: string;
  equipmentId: string;
  type: MaintenanceType;
  title: string;
  description?: string | null;
  priority: MaintenancePriority;
  scheduledDate: Date | string;
  dueDate?: Date | string | null;
  completedDate?: Date | string | null;
  status: MaintenanceStatus;
  performedById?: string | null;
  vendor?: string | null;
  workOrderNumber?: string | null;
  laborHours?: number | null;
  partsCost?: number | null;
  laborCost?: number | null;
  otherCost?: number | null;
  totalCost?: number | null;
  meterReading?: number | null;
  findings?: string | null;
  actionsTaken?: string | null;
  partsUsed?: Array<{ name: string; quantity: number; cost?: number }>;
  receiptUrl?: string | null;
  followUpRequired: boolean;
  followUpNotes?: string | null;
  nextScheduledDate?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  equipment?: {
    id: string;
    assetTag: string;
    name: string;
    category?: string;
  } | null;
  performedBy?: { id: string; name: string } | null;
}

export interface EquipmentDocument {
  id: string;
  equipmentId: string;
  name: string;
  type: EquipmentDocumentType;
  fileUrl: string;
  fileSize?: number | null;
  mimeType?: string | null;
  expiresAt?: Date | string | null;
  reminderDays?: number | null;
  uploadedById: string;
  createdAt: Date | string;
  equipment?: { id: string; assetTag: string; name: string } | null;
  uploadedBy?: { id: string; name: string } | null;
}

export interface CreateEquipmentMaintenanceInput {
  equipmentId: string;
  type: MaintenanceType;
  title: string;
  description?: string;
  priority?: MaintenancePriority;
  scheduledDate: string;
  dueDate?: string;
  vendor?: string;
  workOrderNumber?: string;
}

export interface UpdateEquipmentMaintenanceInput {
  type?: MaintenanceType;
  title?: string;
  description?: string;
  priority?: MaintenancePriority;
  scheduledDate?: string;
  dueDate?: string;
  completedDate?: string;
  status?: MaintenanceStatus;
  performedById?: string;
  vendor?: string;
  workOrderNumber?: string;
  laborHours?: number;
  partsCost?: number;
  laborCost?: number;
  otherCost?: number;
  meterReading?: number;
  findings?: string;
  actionsTaken?: string;
  partsUsed?: Array<{ name: string; quantity: number; cost?: number }>;
  receiptUrl?: string;
  followUpRequired?: boolean;
  followUpNotes?: string;
  nextScheduledDate?: string;
}

export interface CreateEquipmentDocumentInput {
  name: string;
  type: EquipmentDocumentType;
  fileUrl: string;
  fileSize?: number;
  mimeType?: string;
  expiresAt?: string;
  reminderDays?: number;
}

export interface EquipmentListQuery {
  page?: number;
  limit?: number;
  search?: string;
  category?: EquipmentCategory;
  status?: EquipmentStatus;
  condition?: EquipmentCondition;
  projectId?: string;
  sortBy?:
    | "name"
    | "assetTag"
    | "category"
    | "status"
    | "createdAt"
    | "purchasePrice";
  sortOrder?: "asc" | "desc";
}

export interface EquipmentMaintenanceQuery {
  page?: number;
  limit?: number;
  equipmentId?: string;
  type?: MaintenanceType;
  status?: MaintenanceStatus;
  priority?: MaintenancePriority;
  from?: string;
  to?: string;
}

export interface EquipmentHistoryQuery {
  page?: number;
  limit?: number;
}
