import { z } from "zod";

export const RetainageStatusSchema = z.enum([
  "held",
  "partially_released",
  "released",
  "forfeited",
]);
export type RetainageStatus = z.infer<typeof RetainageStatusSchema>;

export const ReleaseReasonSchema = z.enum([
  "substantial_completion",
  "final_completion",
  "partial_release",
  "contract_closeout",
]);
export type ReleaseReason = z.infer<typeof ReleaseReasonSchema>;

export const ReleaseStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "paid",
]);
export type ReleaseStatus = z.infer<typeof ReleaseStatusSchema>;

export const ReleaseConditionSchema = z.object({
  condition: z.string().min(1),
  met: z.boolean(),
  metAt: z.union([z.string(), z.date()]).optional(),
});
export type ReleaseCondition = z.infer<typeof ReleaseConditionSchema>;

// DTOs
export interface RetainageRecordDTO {
  id: string;
  tenantId: string;
  projectId: string;
  subcontractorId: string | null;
  vendorId: string | null;
  paymentApplicationId: string | null;

  retainagePercent: number | string;
  grossAmount: number | string;
  retainedAmount: number | string;
  releasedAmount: number | string;
  balanceHeld: number | string;

  periodFrom: Date | string;
  periodTo: Date | string;

  status: string; // RetainageStatus
  notes: string | null;
  createdBy: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;

  releases?: RetainageReleaseDTO[];
}

export interface RetainageReleaseDTO {
  id: string;
  tenantId: string;
  retainageRecordId: string;

  releaseAmount: number | string;
  releaseDate: Date | string;
  releaseReason: string; // ReleaseReason

  status: string; // ReleaseStatus
  requestedBy: string;
  requestedAt: Date | string;
  approvedBy: string | null;
  approvedAt: Date | string | null;
  paidAt: Date | string | null;
  checkNumber: string | null;

  conditions: ReleaseCondition[];
  notes: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface RetainageSummary {
  totalHeld: number;
  totalReleased: number;
  currentBalance: number;
}

export const CreateRetainageRecordSchema = z.object({
  projectId: z.string().uuid(),
  subcontractorId: z.string().uuid().optional(),
  vendorId: z.string().uuid().optional(),
  paymentApplicationId: z.string().uuid().optional(),
  retainagePercent: z.number().min(0).max(100),
  grossAmount: z.number().min(0),
  retainedAmount: z.number().min(0),
  periodFrom: z.string(),
  periodTo: z.string(),
  notes: z.string().optional(),
});
export type CreateRetainageRecordPayload = z.infer<
  typeof CreateRetainageRecordSchema
>;

export const RequestRetainageReleaseSchema = z.object({
  releaseAmount: z.number().min(0.01),
  releaseDate: z.string(),
  releaseReason: ReleaseReasonSchema,
  notes: z.string().optional(),
  conditions: z.array(ReleaseConditionSchema).optional(),
});
export type RequestRetainageReleasePayload = z.infer<
  typeof RequestRetainageReleaseSchema
>;

export const UpdateRetainageReleaseConditionsSchema = z.object({
  conditions: z.array(ReleaseConditionSchema),
});
export type UpdateRetainageReleaseConditionsPayload = z.infer<
  typeof UpdateRetainageReleaseConditionsSchema
>;

export const UpdateRetainageReleaseSchema = z.object({
  status: ReleaseStatusSchema.optional(),
  notes: z.string().optional(),
  checkNumber: z.string().optional(),
  paidAt: z.string().optional(),
  conditions: z.array(ReleaseConditionSchema).optional(),
});
export type UpdateRetainageReleasePayload = z.infer<
  typeof UpdateRetainageReleaseSchema
>;

export const RetainageAgingQuerySchema = z.object({
  projectId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type RetainageAgingQuery = z.infer<typeof RetainageAgingQuerySchema>;

export interface RetainageAgingBucket {
  under30Days: number;
  days30To60: number;
  days61To90: number;
  over90Days: number;
  totalHeld: number;
}

export interface RetainageAgingGroup {
  entityId: string;
  entityName: string;
  type: "subcontractor" | "vendor" | "general";
  buckets: RetainageAgingBucket;
  recordCount: number;
}

export interface RetainageAgingReport {
  overallBuckets: RetainageAgingBucket;
  groups: RetainageAgingGroup[];
  pagination?: {
    page: number;
    limit: number;
    totalGroups: number;
    totalPages: number;
    totalRecords: number;
  };
}
