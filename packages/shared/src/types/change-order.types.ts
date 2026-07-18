// Change Order Types
export interface ChangeOrder {
  id: string;
  tenantId: string;
  projectId: string;
  coNumber: string;
  title: string;
  description?: string | null;
  reason?: string | null;
  status: string;
  priority: string;
  estimatedCost?: number | null;
  approvedCost?: number | null;
  scheduleDays?: number | null;
  scheduleImpact: boolean;
  submittedAt?: Date | string | null;
  reviewedAt?: Date | string | null;
  approvedAt?: Date | string | null;
  rejectedAt?: Date | string | null;
  requestedBy: string;
  approvedById?: string | null;
  rejectionReason?: string | null;
  drawingRef?: string | null;
  specSection?: string | null;
  subcontractorId?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt?: Date | string | null;
  items?: ChangeOrderItem[];
}

export interface ChangeOrderItem {
  id: string;
  tenantId: string;
  changeOrderId: string;
  budgetItemId?: string | null;
  category: string;
  description: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  notes?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt?: Date | string | null;
}

export type CreateChangeOrderInput = Omit<
  ChangeOrder,
  | "id"
  | "tenantId"
  | "coNumber"
  | "createdAt"
  | "updatedAt"
  | "deletedAt"
  | "submittedAt"
  | "reviewedAt"
  | "approvedAt"
  | "rejectedAt"
  | "approvedById"
  | "rejectionReason"
  | "items"
>;

export type UpdateChangeOrderInput = Partial<CreateChangeOrderInput>;

export type CreateChangeOrderItemInput = Omit<
  ChangeOrderItem,
  | "id"
  | "tenantId"
  | "changeOrderId"
  | "createdAt"
  | "updatedAt"
  | "deletedAt"
  | "totalCost"
>;

export type UpdateChangeOrderItemInput = Partial<CreateChangeOrderItemInput>;
