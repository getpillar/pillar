import { z } from "zod";

export const legalEntityTypeSchema = z.enum([
  "holding",
  "subsidiary",
  "spv",
  "jv",
]);
export type LegalEntityType = z.infer<typeof legalEntityTypeSchema>;

export const accountingPeriodStatusSchema = z.enum([
  "open",
  "soft_closed",
  "hard_closed",
]);
export type AccountingPeriodStatus = z.infer<
  typeof accountingPeriodStatusSchema
>;

export const createLegalEntitySchema = z.object({
  parentEntityId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1, "Entity name is required").max(255),
  code: z
    .string()
    .trim()
    .min(1, "Entity code is required")
    .max(50)
    .transform((v) => v.toUpperCase()),
  entityType: legalEntityTypeSchema.default("spv"),
  ownershipPercentage: z.number().min(0).max(100).default(100),
  baseCurrency: z
    .string()
    .trim()
    .length(3, "Currency must be 3-letter ISO code")
    .default("USD")
    .transform((v) => v.toUpperCase()),
  taxId: z.string().trim().max(100).optional().nullable(),
});
export type CreateLegalEntityPayload = z.infer<typeof createLegalEntitySchema>;

export const updateLegalEntitySchema = createLegalEntitySchema
  .partial()
  .extend({
    isActive: z.boolean().optional(),
  });
export type UpdateLegalEntityPayload = z.infer<typeof updateLegalEntitySchema>;

export const createAccountingPeriodSchema = z
  .object({
    legalEntityId: z.string().uuid().optional().nullable(),
    name: z.string().trim().min(1, "Period name is required").max(100),
    fiscalYear: z.number().int().min(2000).max(2100),
    periodNumber: z.number().int().min(1).max(13),
    startDate: z.string().min(1),
    endDate: z.string().min(1),
    status: accountingPeriodStatusSchema.default("open"),
    notes: z.string().max(1000).optional().nullable(),
  })
  .refine(
    (data) =>
      new Date(data.endDate).getTime() >= new Date(data.startDate).getTime(),
    {
      message: "endDate must be on or after startDate",
      path: ["endDate"],
    },
  );
export type CreateAccountingPeriodPayload = z.infer<
  typeof createAccountingPeriodSchema
>;

export const transitionAccountingPeriodSchema = z.object({
  status: accountingPeriodStatusSchema,
  notes: z.string().max(1000).optional().nullable(),
});
export type TransitionAccountingPeriodPayload = z.infer<
  typeof transitionAccountingPeriodSchema
>;

export const upsertFxRateSchema = z.object({
  baseCurrency: z
    .string()
    .trim()
    .length(3)
    .transform((v) => v.toUpperCase()),
  quoteCurrency: z
    .string()
    .trim()
    .length(3)
    .transform((v) => v.toUpperCase()),
  rate: z.number().positive("FX rate must be greater than zero"),
  effectiveDate: z.string().min(1),
  source: z.string().trim().max(50).default("manual"),
});
export type UpsertFxRatePayload = z.infer<typeof upsertFxRateSchema>;

export interface LegalEntityDTO {
  id: string;
  tenantId: string;
  parentEntityId?: string | null;
  name: string;
  code: string;
  entityType: LegalEntityType | string;
  ownershipPercentage: number | string;
  baseCurrency: string;
  taxId?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    projects: number;
    childEntities: number;
  };
}

export interface AccountingPeriodDTO {
  id: string;
  tenantId: string;
  legalEntityId?: string | null;
  name: string;
  fiscalYear: number;
  periodNumber: number;
  startDate: string;
  endDate: string;
  status: AccountingPeriodStatus | string;
  closedAt?: string | null;
  closedBy?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FxRateDTO {
  id: string;
  tenantId: string;
  baseCurrency: string;
  quoteCurrency: string;
  rate: number | string;
  effectiveDate: string;
  source: string;
  createdBy?: string | null;
  createdAt: string;
}

export interface ConsolidatedEntityRowDTO {
  entityId: string;
  code: string;
  name: string;
  entityType: string;
  parentEntityId: string | null;
  ownershipPercentage: number;
  entityBaseCurrency: string;
  reportingCurrency: string;
  fxRateToReporting: number;
  projectCount: number;
  ledgerCreditsBase: number;
  ledgerDebitsBase: number;
  netLedgerBase: number;
  approvedExpensesBase: number;
  openCommitmentsBase: number;
  consolidatedNetBalance: number;
  effectiveOwnershipNetBalance: number;
}

export interface ConsolidatedFinancialReportDTO {
  reportingCurrency: string;
  rootEntityId: string | null;
  asOfDate: string;
  totalCredits: number;
  totalDebits: number;
  totalNetBalance: number;
  totalEffectiveOwnershipNetBalance: number;
  totalApprovedExpenses: number;
  totalOpenCommitments: number;
  entities: ConsolidatedEntityRowDTO[];
  unassignedProjectsSummary: {
    projectCount: number;
    netLedgerBase: number;
    approvedExpensesBase: number;
  };
}
