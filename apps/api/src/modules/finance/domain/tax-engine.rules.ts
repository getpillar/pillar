import {
  MoneyDecimal,
  percentOfMoney,
  sumMoney,
  type ComputedTaxSummaryDTO,
  type DecimalInput,
  type RetainageTaxRule,
  type TaxComponentDTO,
  type TaxEntityType,
  type TaxLineDTO,
  type WithholdingBase,
} from "@pillar/shared";

export interface TaxProfileRuleInput {
  id: string;
  code: string;
  name: string;
  regime: string;
  indirectTaxRate: DecimalInput;
  components?: unknown;
  withholdingRate: DecimalInput;
  withholdingCode?: string | null;
  withholdingBase?: string | null;
  retainageTaxRule?: string | null;
  isRecoverableInputCredit?: boolean;
}

export interface ComputeTaxSummaryParams {
  entityType: TaxEntityType;
  subtotal: DecimalInput;
  retainageAmount?: DecimalInput;
  shippingCost?: DecimalInput;
  profile?: TaxProfileRuleInput | null;
  explicitTaxAmount?: DecimalInput;
  overrideIndirectTaxRate?: DecimalInput;
  overrideWithholdingRate?: DecimalInput;
}

export interface TaxDbClient {
  taxProfile?: {
    findFirst?: (args: {
      where: Record<string, unknown>;
      select?: Record<string, boolean>;
    }) => Promise<TaxProfileRuleInput | null>;
  };
  taxLine?: {
    deleteMany?: (args: { where: Record<string, unknown> }) => Promise<unknown>;
    createMany?: (args: { data: unknown[] }) => Promise<unknown>;
  };
}

function parseTaxComponents(raw: unknown): TaxComponentDTO[] {
  if (!Array.isArray(raw)) return [];
  const parsed: TaxComponentDTO[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const code =
      typeof obj.code === "string" ? obj.code.trim().toUpperCase() : "";
    const label = typeof obj.label === "string" ? obj.label.trim() : "";
    const rate = MoneyDecimal.from(obj.ratePercent as DecimalInput).toNumber(4);
    if (code && label && rate >= 0) {
      parsed.push({ code, label, ratePercent: rate });
    }
  }
  return parsed;
}

function normalizeWithholdingBase(raw?: string | null): WithholdingBase {
  return raw === "SUBTOTAL_PLUS_TAX" ? "SUBTOTAL_PLUS_TAX" : "SUBTOTAL";
}

function normalizeRetainageTaxRule(raw?: string | null): RetainageTaxRule {
  if (raw === "ON_NET_AFTER_RETAINAGE" || raw === "EXEMPT_ON_RETAINAGE") {
    return raw;
  }
  return "ON_GROSS";
}

/**
 * Pure base-10 Decimal tax & withholding calculation engine supporting:
 * - Multi-component indirect taxes (GST splits CGST+SGST/IGST, VAT, Sales Tax)
 * - Retainage-aware tax base selection (`ON_GROSS`, `ON_NET_AFTER_RETAINAGE`, `EXEMPT_ON_RETAINAGE`)
 * - Withholding tax (`TDS`) on `SUBTOTAL` or `SUBTOTAL_PLUS_TAX`
 * - Exact gross total and net payable balances with zero IEEE-754 drift
 */
export function computeTaxSummary(
  params: ComputeTaxSummaryParams,
): ComputedTaxSummaryDTO {
  const subtotalDec = MoneyDecimal.from(params.subtotal).round(2);
  const retainageDec = MoneyDecimal.from(params.retainageAmount ?? 0).round(2);
  const shippingDec = MoneyDecimal.from(params.shippingCost ?? 0).round(2);
  const profile = params.profile ?? null;

  const retainageTaxRule = normalizeRetainageTaxRule(profile?.retainageTaxRule);
  const withholdingBaseMode = normalizeWithholdingBase(
    profile?.withholdingBase,
  );
  const isRecoverable = profile?.isRecoverableInputCredit ?? true;

  // For payment applications, `subtotal` passed is period earned less retainage;
  // ON_GROSS taxes pre-retainage progress value, while ON_NET_AFTER_RETAINAGE /
  // EXEMPT_ON_RETAINAGE tax only the net progress billing after retainage held.
  const taxableBaseDec =
    params.entityType === "PAYMENT_APPLICATION" &&
    retainageTaxRule === "ON_GROSS"
      ? subtotalDec.plus(retainageDec).round(2)
      : subtotalDec;

  const lines: TaxLineDTO[] = [];
  const components = parseTaxComponents(profile?.components);

  const overrideRate =
    params.overrideIndirectTaxRate !== undefined &&
    params.overrideIndirectTaxRate !== null
      ? MoneyDecimal.from(params.overrideIndirectTaxRate)
      : null;

  let indirectTaxRateDec =
    overrideRate ?? MoneyDecimal.from(profile?.indirectTaxRate ?? 0);

  let taxAmountDec = MoneyDecimal.zero();

  if (overrideRate === null && components.length > 0) {
    const componentAmounts: MoneyDecimal[] = [];
    for (const comp of components) {
      const compRate = MoneyDecimal.from(comp.ratePercent);
      const compAmount = percentOfMoney(taxableBaseDec, compRate, 2);
      componentAmounts.push(compAmount);
      lines.push({
        taxProfileId: profile?.id ?? null,
        entityType: params.entityType,
        lineType: "INDIRECT_TAX",
        taxCode: comp.code,
        label: comp.label,
        ratePercent: compRate.toNumber(4),
        taxableBase: taxableBaseDec.toNumber(2),
        taxAmount: compAmount.toNumber(2),
        isWithholding: false,
        isRecoverable,
      });
    }
    taxAmountDec = sumMoney(componentAmounts, 2);
    indirectTaxRateDec = sumMoney(
      components.map((c) => c.ratePercent),
      4,
    );
  } else if (indirectTaxRateDec.gt(0)) {
    taxAmountDec = percentOfMoney(taxableBaseDec, indirectTaxRateDec, 2);
    lines.push({
      taxProfileId: profile?.id ?? null,
      entityType: params.entityType,
      lineType: "INDIRECT_TAX",
      taxCode: profile?.regime ?? "TAX",
      label: profile?.name ?? "Indirect Tax",
      ratePercent: indirectTaxRateDec.toNumber(4),
      taxableBase: taxableBaseDec.toNumber(2),
      taxAmount: taxAmountDec.toNumber(2),
      isWithholding: false,
      isRecoverable,
    });
  } else if (
    params.explicitTaxAmount !== undefined &&
    params.explicitTaxAmount !== null &&
    MoneyDecimal.from(params.explicitTaxAmount).gt(0)
  ) {
    taxAmountDec = MoneyDecimal.from(params.explicitTaxAmount).round(2);
    indirectTaxRateDec = taxableBaseDec.gt(0)
      ? taxAmountDec.times(100).div(taxableBaseDec, 4)
      : MoneyDecimal.zero();
    lines.push({
      taxProfileId: profile?.id ?? null,
      entityType: params.entityType,
      lineType: "INDIRECT_TAX",
      taxCode: "MANUAL_TAX",
      label: "Manual Tax Amount",
      ratePercent: indirectTaxRateDec.toNumber(4),
      taxableBase: taxableBaseDec.toNumber(2),
      taxAmount: taxAmountDec.toNumber(2),
      isWithholding: false,
      isRecoverable,
    });
  }

  const withholdingRateDec =
    params.overrideWithholdingRate !== undefined &&
    params.overrideWithholdingRate !== null
      ? MoneyDecimal.from(params.overrideWithholdingRate)
      : MoneyDecimal.from(profile?.withholdingRate ?? 0);

  const withholdingBaseDec =
    withholdingBaseMode === "SUBTOTAL_PLUS_TAX"
      ? taxableBaseDec.plus(taxAmountDec).round(2)
      : taxableBaseDec;

  const withholdingAmountDec = withholdingRateDec.gt(0)
    ? percentOfMoney(withholdingBaseDec, withholdingRateDec, 2)
    : MoneyDecimal.zero();

  if (withholdingAmountDec.gt(0)) {
    lines.push({
      taxProfileId: profile?.id ?? null,
      entityType: params.entityType,
      lineType: "WITHHOLDING_TDS",
      taxCode: profile?.withholdingCode || "TDS",
      label: profile?.withholdingCode
        ? `Withholding (${profile.withholdingCode})`
        : "Withholding Tax (TDS)",
      ratePercent: withholdingRateDec.toNumber(4),
      taxableBase: withholdingBaseDec.toNumber(2),
      taxAmount: withholdingAmountDec.toNumber(2),
      isWithholding: true,
      isRecoverable: false,
    });
  }

  const grossTotalDec = subtotalDec
    .plus(taxAmountDec)
    .plus(shippingDec)
    .round(2);
  const netPayableDec = grossTotalDec.minus(withholdingAmountDec).round(2);

  return {
    taxProfileId: profile?.id ?? null,
    taxProfileCode: profile?.code ?? null,
    subtotal: subtotalDec.toNumber(2),
    retainageAmount: retainageDec.toNumber(2),
    shippingCost: shippingDec.toNumber(2),
    taxableBase: taxableBaseDec.toNumber(2),
    indirectTaxRate: indirectTaxRateDec.toNumber(4),
    taxAmount: taxAmountDec.toNumber(2),
    recoverableTaxAmount: isRecoverable ? taxAmountDec.toNumber(2) : 0,
    withholdingRate: withholdingRateDec.toNumber(4),
    withholdingBaseAmount: withholdingBaseDec.toNumber(2),
    withholdingAmount: withholdingAmountDec.toNumber(2),
    grossTotal: grossTotalDec.toNumber(2),
    netPayable: netPayableDec.toNumber(2),
    lines,
  };
}

/**
 * Fetches an active tenant-scoped TaxProfile when `taxProfileId` is provided.
 */
export async function resolveTenantTaxProfile(
  db: TaxDbClient | null | undefined,
  tenantId: string,
  taxProfileId?: string | null,
): Promise<
  | { found: true; profile: TaxProfileRuleInput | null }
  | { found: false; error: "TAX_PROFILE_NOT_FOUND"; message: string }
> {
  if (!taxProfileId) {
    return { found: true, profile: null };
  }

  if (typeof db?.taxProfile?.findFirst !== "function") {
    return { found: true, profile: null };
  }

  const profile = await db.taxProfile.findFirst({
    where: {
      id: taxProfileId,
      tenantId,
      isActive: true,
      deletedAt: null,
    },
  });

  if (!profile) {
    return {
      found: false,
      error: "TAX_PROFILE_NOT_FOUND",
      message:
        "Referenced tax profile was not found or is inactive in this tenant.",
    };
  }

  return { found: true, profile };
}

/**
 * Replaces persisted `TaxLine` records for an entity inside the enclosing transaction.
 */
export async function replaceEntityTaxLines(
  db: TaxDbClient | null | undefined,
  params: {
    tenantId: string;
    entityType: TaxEntityType;
    entityId: string;
    lines: TaxLineDTO[];
  },
): Promise<void> {
  if (typeof db?.taxLine?.deleteMany === "function") {
    await db.taxLine.deleteMany({
      where: {
        tenantId: params.tenantId,
        entityType: params.entityType,
        entityId: params.entityId,
      },
    });
  }

  if (
    params.lines.length > 0 &&
    typeof db?.taxLine?.createMany === "function"
  ) {
    await db.taxLine.createMany({
      data: params.lines.map((line) => ({
        tenantId: params.tenantId,
        taxProfileId: line.taxProfileId ?? null,
        entityType: params.entityType,
        entityId: params.entityId,
        lineType: line.lineType,
        taxCode: line.taxCode,
        label: line.label,
        ratePercent: line.ratePercent,
        taxableBase: line.taxableBase,
        taxAmount: line.taxAmount,
        isWithholding: line.isWithholding,
        isRecoverable: line.isRecoverable,
      })),
    });
  }
}
