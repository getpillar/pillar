import {
  DEFAULT_SEGREGATION_OF_DUTIES_POLICY,
  MoneyDecimal,
  SegregationOfDutiesPolicySchema,
  TenantFinancialControlsSettingsSchema,
  type DecimalInput,
  type SegregationOfDutiesDomain,
  type SegregationOfDutiesDomainRule,
} from "@pillar/shared";

export interface TenantSettingsReader {
  tenant?: {
    findUnique?: (args: {
      where: { id: string };
      select: { settings: true };
    }) => PromiseLike<{ settings: unknown } | null>;
  };
}

export interface ResolvedSegregationOfDutiesPolicy {
  enabled: boolean;
  payouts: SegregationOfDutiesDomainRule;
  changeOrders: SegregationOfDutiesDomainRule;
  expenses: SegregationOfDutiesDomainRule;
}

export type SegregationOfDutiesCheckResult =
  | { allowed: true }
  | { allowed: false; code: "SOD_VIOLATION"; message: string };

/**
 * Resolves the effective Segregation of Duties (SoD) policy for a tenant from
 * `Tenant.settings.financialControls.segregationOfDuties` (or top-level
 * `Tenant.settings.segregationOfDuties`). Fails secure to enabled with a $0
 * threshold when unconfigured or malformed.
 */
export async function getTenantSegregationOfDutiesPolicy(
  db: TenantSettingsReader | null | undefined,
  tenantId: string,
): Promise<ResolvedSegregationOfDutiesPolicy> {
  if (typeof db?.tenant?.findUnique !== "function") {
    return DEFAULT_SEGREGATION_OF_DUTIES_POLICY;
  }

  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { settings: true },
  });

  if (
    !tenant ||
    typeof tenant.settings !== "object" ||
    tenant.settings === null
  ) {
    return DEFAULT_SEGREGATION_OF_DUTIES_POLICY;
  }

  const settingsRecord = tenant.settings as Record<string, unknown>;
  const nestedParsed = TenantFinancialControlsSettingsSchema.safeParse(
    settingsRecord.financialControls,
  );
  const directParsed = SegregationOfDutiesPolicySchema.safeParse(
    settingsRecord.segregationOfDuties,
  );

  const policy =
    nestedParsed.success && nestedParsed.data.segregationOfDuties
      ? nestedParsed.data.segregationOfDuties
      : directParsed.success
        ? directParsed.data
        : undefined;

  if (!policy) {
    return DEFAULT_SEGREGATION_OF_DUTIES_POLICY;
  }

  return {
    enabled: policy.enabled,
    payouts: policy.payouts ?? DEFAULT_SEGREGATION_OF_DUTIES_POLICY.payouts,
    changeOrders:
      policy.changeOrders ?? DEFAULT_SEGREGATION_OF_DUTIES_POLICY.changeOrders,
    expenses: policy.expenses ?? DEFAULT_SEGREGATION_OF_DUTIES_POLICY.expenses,
  };
}

/**
 * Enforces Segregation of Duties (`approverId !== creatorId`) for financial
 * approvals according to the tenant's configured policy and monetary threshold.
 *
 * When a domain threshold is `0` (the default), SoD applies to all amounts.
 * When a domain threshold is `> 0`, SoD applies whenever `amount > threshold`.
 */
export async function checkSegregationOfDuties(
  db: TenantSettingsReader | null | undefined,
  params: {
    tenantId: string;
    domain: SegregationOfDutiesDomain;
    creatorId?: string | null;
    approverId: string;
    amount?: DecimalInput;
    entityLabel: string;
  },
): Promise<SegregationOfDutiesCheckResult> {
  if (!params.creatorId || params.creatorId !== params.approverId) {
    return { allowed: true };
  }

  const policy = await getTenantSegregationOfDutiesPolicy(db, params.tenantId);
  if (!policy.enabled) {
    return { allowed: true };
  }

  const domainRules: Record<
    SegregationOfDutiesDomain,
    SegregationOfDutiesDomainRule
  > = {
    payouts: policy.payouts,
    changeOrders: policy.changeOrders,
    expenses: policy.expenses,
  };
  const rule = domainRules[params.domain];

  if (!rule.enabled) {
    return { allowed: true };
  }

  const thresholdDec = MoneyDecimal.from(rule.threshold).round(2);
  if (thresholdDec.gt(0)) {
    const amountDec = MoneyDecimal.from(params.amount ?? 0).round(2);
    if (amountDec.lte(thresholdDec)) {
      return { allowed: true };
    }
  }

  return {
    allowed: false,
    code: "SOD_VIOLATION",
    message: `Segregation of duties violation: the creator/requester of this ${params.entityLabel} cannot approve it.`,
  };
}
