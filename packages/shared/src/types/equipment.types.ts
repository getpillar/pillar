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
