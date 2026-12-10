import { z } from "zod";

export const taxRegimeSchema = z.enum([
  "GST",
  "VAT",
  "SALES_TAX",
  "WITHHOLDING",
  "COMPOSITE",
]);
export type TaxRegime = z.infer<typeof taxRegimeSchema>;

export const withholdingBaseSchema = z.enum(["SUBTOTAL", "SUBTOTAL_PLUS_TAX"]);
export type WithholdingBase = z.infer<typeof withholdingBaseSchema>;

export const retainageTaxRuleSchema = z.enum([
  "ON_GROSS",
  "ON_NET_AFTER_RETAINAGE",
  "EXEMPT_ON_RETAINAGE",
]);
export type RetainageTaxRule = z.infer<typeof retainageTaxRuleSchema>;

export const taxEntityTypeSchema = z.enum([
  "PURCHASE_ORDER",
  "VENDOR_INVOICE",
  "EXPENSE",
  "PAYMENT_APPLICATION",
]);
export type TaxEntityType = z.infer<typeof taxEntityTypeSchema>;

export const taxComponentSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Component code is required")
    .max(30)
    .transform((v) => v.toUpperCase()),
  label: z.string().trim().min(1, "Component label is required").max(100),
  ratePercent: z.number().min(0).max(100),
});
export type TaxComponentDTO = z.infer<typeof taxComponentSchema>;

export const createTaxProfileBaseSchema = z.object({
  name: z.string().trim().min(1, "Profile name is required").max(150),
  code: z
    .string()
    .trim()
    .min(1, "Profile code is required")
    .max(50)
    .transform((v) => v.toUpperCase()),
  regime: taxRegimeSchema.default("GST"),
  countryCode: z
    .string()
    .trim()
    .min(2)
    .max(5)
    .default("US")
    .transform((v) => v.toUpperCase()),
  regionCode: z.string().trim().max(20).optional().nullable(),
  indirectTaxRate: z.number().min(0).max(100).default(0),
  components: z.array(taxComponentSchema).max(10).default([]),
  withholdingRate: z.number().min(0).max(100).default(0),
  withholdingCode: z
    .string()
    .trim()
    .max(50)
    .transform((v) => v.toUpperCase())
    .optional()
    .nullable(),
  withholdingBase: withholdingBaseSchema.default("SUBTOTAL"),
  retainageTaxRule: retainageTaxRuleSchema.default("ON_GROSS"),
  isRecoverableInputCredit: z.boolean().default(true),
  isDefault: z.boolean().default(false),
});

export const createTaxProfileSchema = createTaxProfileBaseSchema;
export type CreateTaxProfilePayload = z.infer<typeof createTaxProfileSchema>;

export const updateTaxProfileSchema = createTaxProfileBaseSchema
  .partial()
  .extend({
    isActive: z.boolean().optional(),
  });
export type UpdateTaxProfilePayload = z.infer<typeof updateTaxProfileSchema>;

export const taxCalculationPreviewSchema = z.object({
  taxProfileId: z.string().uuid().optional().nullable(),
  entityType: taxEntityTypeSchema.default("VENDOR_INVOICE"),
  subtotal: z.number().min(0),
  retainageAmount: z.number().min(0).default(0),
  shippingCost: z.number().min(0).default(0),
  overrideIndirectTaxRate: z.number().min(0).max(100).optional(),
  overrideWithholdingRate: z.number().min(0).max(100).optional(),
});
export type TaxCalculationPreviewPayload = z.infer<
  typeof taxCalculationPreviewSchema
>;

export interface TaxProfileDTO {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  regime: TaxRegime | string;
  countryCode: string;
  regionCode?: string | null;
  indirectTaxRate: number | string;
  components: TaxComponentDTO[];
  withholdingRate: number | string;
  withholdingCode?: string | null;
  withholdingBase: WithholdingBase | string;
  retainageTaxRule: RetainageTaxRule | string;
  isRecoverableInputCredit: boolean;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TaxLineDTO {
  id?: string;
  taxProfileId?: string | null;
  entityType: TaxEntityType | string;
  entityId?: string;
  lineType: "INDIRECT_TAX" | "WITHHOLDING_TDS" | "RETAINAGE_TAX_ADJUSTMENT";
  taxCode: string;
  label: string;
  ratePercent: number;
  taxableBase: number;
  taxAmount: number;
  isWithholding: boolean;
  isRecoverable: boolean;
}

export interface ComputedTaxSummaryDTO {
  taxProfileId: string | null;
  taxProfileCode: string | null;
  subtotal: number;
  retainageAmount: number;
  shippingCost: number;
  taxableBase: number;
  indirectTaxRate: number;
  taxAmount: number;
  recoverableTaxAmount: number;
  withholdingRate: number;
  withholdingBaseAmount: number;
  withholdingAmount: number;
  grossTotal: number;
  netPayable: number;
  lines: TaxLineDTO[];
}

export const approvalEntityTypeSchema = z.enum([
  "PURCHASE_ORDER",
  "CHANGE_ORDER",
  "EXPENSE",
  "PAYMENT_APPLICATION",
  "CHECK_RUN",
]);
export type ApprovalEntityType = z.infer<typeof approvalEntityTypeSchema>;

export const approvalRoleSchema = z.enum(["manager", "admin", "owner"]);
export type ApprovalRole = z.infer<typeof approvalRoleSchema>;

export const approvalMatrixStepInputSchema = z.object({
  stepOrder: z.number().int().min(1).max(10),
  requiredRole: approvalRoleSchema,
  stepLabel: z.string().trim().min(1, "Step label is required").max(100),
});
export type ApprovalMatrixStepInput = z.infer<
  typeof approvalMatrixStepInputSchema
>;

export const createApprovalMatrixBaseSchema = z.object({
  legalEntityId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1, "Matrix rule name is required").max(150),
  entityType: approvalEntityTypeSchema,
  minAmount: z.number().min(0).default(0),
  maxAmount: z.number().positive().optional().nullable(),
  priority: z.number().int().min(0).max(1000).default(0),
  isActive: z.boolean().default(true),
  steps: z.array(approvalMatrixStepInputSchema).min(1).max(10),
});

export const createApprovalMatrixSchema =
  createApprovalMatrixBaseSchema.superRefine((data, ctx) => {
    if (
      data.maxAmount !== undefined &&
      data.maxAmount !== null &&
      data.maxAmount <= data.minAmount
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxAmount"],
        message: "maxAmount must be greater than minAmount",
      });
    }
    const orders = new Set(data.steps.map((s) => s.stepOrder));
    if (orders.size !== data.steps.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["steps"],
        message: "Step orders must be unique",
      });
    }
  });
export type CreateApprovalMatrixPayload = z.infer<
  typeof createApprovalMatrixSchema
>;

export const updateApprovalMatrixSchema =
  createApprovalMatrixBaseSchema.partial();
export type UpdateApprovalMatrixPayload = z.infer<
  typeof updateApprovalMatrixSchema
>;

export const approvalActionBodySchema = z.object({
  comments: z.string().trim().max(2000).optional().nullable(),
});
export type ApprovalActionBodyPayload = z.infer<
  typeof approvalActionBodySchema
>;

export interface ApprovalMatrixStepDTO {
  id: string;
  approvalMatrixId: string;
  stepOrder: number;
  requiredRole: ApprovalRole | string;
  stepLabel: string;
}

export interface ApprovalMatrixDTO {
  id: string;
  tenantId: string;
  legalEntityId?: string | null;
  name: string;
  entityType: ApprovalEntityType | string;
  minAmount: number | string;
  maxAmount?: number | string | null;
  priority: number;
  isActive: boolean;
  steps: ApprovalMatrixStepDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface ApprovalRequestStepDTO {
  id: string;
  approvalRequestId: string;
  stepOrder: number;
  requiredRole: ApprovalRole | string;
  stepLabel: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "SKIPPED" | string;
  actedBy?: string | null;
  actedAt?: string | null;
  comments?: string | null;
}

export interface ApprovalRequestDTO {
  id: string;
  tenantId: string;
  approvalMatrixId?: string | null;
  entityType: ApprovalEntityType | string;
  entityId: string;
  projectId?: string | null;
  amount: number | string;
  currency: string;
  currentStep: number;
  totalSteps: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | string;
  requestedBy?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  steps: ApprovalRequestStepDTO[];
}
