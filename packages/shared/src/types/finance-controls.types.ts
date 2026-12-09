import { z } from "zod";

export const SegregationOfDutiesDomainSchema = z.enum([
  "payouts",
  "changeOrders",
  "expenses",
]);
export type SegregationOfDutiesDomain = z.infer<
  typeof SegregationOfDutiesDomainSchema
>;

export const SegregationOfDutiesDomainRuleSchema = z.object({
  enabled: z.boolean().default(true),
  threshold: z.number().min(0).default(0),
});
export type SegregationOfDutiesDomainRule = z.infer<
  typeof SegregationOfDutiesDomainRuleSchema
>;

export const SegregationOfDutiesPolicySchema = z.object({
  enabled: z.boolean().default(true),
  payouts: SegregationOfDutiesDomainRuleSchema.optional(),
  changeOrders: SegregationOfDutiesDomainRuleSchema.optional(),
  expenses: SegregationOfDutiesDomainRuleSchema.optional(),
});
export type SegregationOfDutiesPolicy = z.infer<
  typeof SegregationOfDutiesPolicySchema
>;

export const TenantFinancialControlsSettingsSchema = z.object({
  segregationOfDuties: SegregationOfDutiesPolicySchema.optional(),
});
export type TenantFinancialControlsSettings = z.infer<
  typeof TenantFinancialControlsSettingsSchema
>;

export const DEFAULT_SEGREGATION_OF_DUTIES_POLICY: {
  enabled: boolean;
  payouts: SegregationOfDutiesDomainRule;
  changeOrders: SegregationOfDutiesDomainRule;
  expenses: SegregationOfDutiesDomainRule;
} = {
  enabled: true,
  payouts: { enabled: true, threshold: 0 },
  changeOrders: { enabled: true, threshold: 0 },
  expenses: { enabled: true, threshold: 0 },
};
