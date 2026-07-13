export interface ScoreEntry {
  score: number;
  weight: number;
}

export const calculateWeightedAvg = (entries: ScoreEntry[]): number | null => {
  if (entries.length === 0) return null;
  const total = entries.reduce((s, e) => s + e.weight, 0);
  if (total === 0) return null;
  const sum = entries.reduce((s, e) => s + e.score * e.weight, 0);
  return sum / total;
};

export const determineRiskCategory = (
  overall: number,
): "low" | "medium" | "high" | "critical" => {
  if (overall >= 80) return "low";
  if (overall >= 60) return "medium";
  if (overall >= 40) return "high";
  return "critical";
};

export interface VendorRiskResult {
  deliveryScore: number | null;
  qualityScore: number | null;
  priceScore: number | null;
  overall: number;
  riskCategory: "low" | "medium" | "high" | "critical";
  totalLogs: number;
  lastLoggedAt: Date | null;
}

export const computeVendorScoreRule = (
  logs: { category: string; score: number; weight: number; loggedAt: Date }[],
): VendorRiskResult => {
  const delivery = logs.filter((l) => l.category.startsWith("delivery_"));
  const quality = logs.filter((l) => l.category.startsWith("quality_"));
  const price = logs.filter((l) => l.category.startsWith("price_"));

  const deliveryScore = calculateWeightedAvg(delivery);
  const qualityScore = calculateWeightedAvg(quality);
  const priceScore = calculateWeightedAvg(price);

  const overall =
    (deliveryScore ?? 50) * 0.4 +
    (qualityScore ?? 50) * 0.35 +
    (priceScore ?? 50) * 0.25;

  return {
    deliveryScore,
    qualityScore,
    priceScore,
    overall,
    riskCategory: determineRiskCategory(overall),
    totalLogs: logs.length,
    lastLoggedAt: logs[0]?.loggedAt ?? null,
  };
};

export interface VendorConcentrationInput {
  vendorId: string | null;
  vendorName: string | null;
  totalAmount: number;
}

export interface ConcentrationRiskResult {
  projectId: string;
  totalProjectSpend: number;
  vendors: Array<{
    vendorId: string | null;
    vendorName: string | null;
    totalSpend: number;
    poCount: number;
    concentrationPct: number;
    isHighRisk: boolean;
  }>;
  hasHighRisk: boolean;
}

export const calculateProjectConcentrationRisk = (
  projectId: string,
  purchaseOrders: VendorConcentrationInput[],
): ConcentrationRiskResult => {
  const vendorMap = new Map<
    string,
    {
      vendorId: string | null;
      vendorName: string | null;
      totalSpend: number;
      poCount: number;
    }
  >();

  for (const po of purchaseOrders) {
    const key = po.vendorId ?? "__unassigned__";
    const existing = vendorMap.get(key) ?? {
      vendorId: po.vendorId,
      vendorName: po.vendorName,
      totalSpend: 0,
      poCount: 0,
    };
    existing.totalSpend += po.totalAmount;
    existing.poCount += 1;
    vendorMap.set(key, existing);
  }

  const totalProjectSpend = Array.from(vendorMap.values()).reduce(
    (s, v) => s + v.totalSpend,
    0,
  );

  const vendors = Array.from(vendorMap.values()).map((v) => {
    const concentrationPct =
      totalProjectSpend > 0 ? (v.totalSpend / totalProjectSpend) * 100 : 0;
    return {
      ...v,
      concentrationPct: Math.round(concentrationPct * 10) / 10,
      isHighRisk: concentrationPct > 40,
    };
  });

  vendors.sort((a, b) => b.totalSpend - a.totalSpend);

  return {
    projectId,
    totalProjectSpend,
    vendors,
    hasHighRisk: vendors.some((v) => v.isHighRisk),
  };
};
