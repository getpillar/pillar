import { z } from "zod";

export type ChangeOrderPriority = "low" | "medium" | "high" | "urgent";

export const ChangeOrderStatusSchema = z.enum([
  "draft",
  "submitted",
  "under_review",
  "approved",
  "rejected",
  "void",
]);
export type ChangeOrderStatus = z.infer<typeof ChangeOrderStatusSchema>;
export type ChangeOrderItemCategory =
  | "labor"
  | "materials"
  | "equipment"
  | "subcontractor"
  | "other";

export type ChangeOrderType = "pco" | "cor" | "oco" | "cco";

export interface ChangeOrder {
  id: string;
  tenantId: string;
  projectId: string;
  coNumber: string;
  title: string;
  description?: string | null;
  reason?: string | null;
  status: ChangeOrderStatus;
  changeOrderType?: ChangeOrderType;
  priority: ChangeOrderPriority;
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
  category: ChangeOrderItemCategory;
  description: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  notes?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt?: Date | string | null;
}

export interface CreateChangeOrderInput {
  projectId: string;
  title: string;
  description?: string;
  reason?: string;
  priority?: string;
  changeOrderType?: string;
  estimatedCost?: number;
  scheduleDays?: number;
  scheduleImpact?: boolean;
  drawingRef?: string;
  specSection?: string;
  subcontractorId?: string | null;
  items?: {
    category: string;
    description: string;
    quantity?: number;
    unitCost: number;
    budgetItemId?: string;
    notes?: string;
  }[];
}

export type UpdateChangeOrderInput = Partial<CreateChangeOrderInput>;

export interface CreateChangeOrderItemInput {
  changeOrderId: string;
  category: ChangeOrderItemCategory;
  description: string;
  quantity?: number;
  unitCost: number;
  budgetItemId?: string;
  notes?: string;
}

export type UpdateChangeOrderItemInput = Partial<CreateChangeOrderItemInput>;
