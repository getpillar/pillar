import { z } from "zod";

// ── Performance Log ──────────────────────────────────────────────────────────

export const performanceCategorySchema = z.enum([
  "delivery_on_time",
  "delivery_late",
  "delivery_early",
  "delivery_incomplete",
  "quality_pass",
  "quality_fail",
  "quality_incident",
  "price_competitive",
  "price_above_market",
  "price_below_market",
  "communication_responsive",
  "communication_unresponsive",
]);

export const vendorPerformanceLogSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  vendorId: z.string().uuid(),
  purchaseOrderId: z.string().uuid().nullable().optional(),
  category: performanceCategorySchema,
  score: z.number().int().min(0).max(100),
  weight: z
    .number()
    .min(0.1)
    .max(10)
    .or(z.string().transform(Number).pipe(z.number().min(0.1).max(10))),
  notes: z.string().trim().max(5000).nullable().optional(),
  daysVariance: z.number().int().min(-3650).max(3650).nullable().optional(),
  amountVariance: z
    .number()
    .or(z.string().transform(Number))
    .nullable()
    .optional(),
  loggedBy: z.string(),
  loggedAt: z.string().or(z.date()),
});

export const createVendorPerformanceLogSchema = vendorPerformanceLogSchema.pick(
  {
    vendorId: true,
    purchaseOrderId: true,
    category: true,
    score: true,
    weight: true,
    notes: true,
    daysVariance: true,
    amountVariance: true,
  },
);

// ── Risk Profile ─────────────────────────────────────────────────────────────

export const vendorRiskProfileSchema = z.object({
  vendorId: z.string().uuid(),
  companyName: z.string(),
  category: z.string().nullable().optional(),
  deliveryScore: z.number().nullable(),
  qualityScore: z.number().nullable(),
  priceScore: z.number().nullable(),
  overallScore: z.number(),
  riskCategory: z.enum(["low", "medium", "high", "critical"]),
  totalLogs: z.number(),
  lastLoggedAt: z.string().or(z.date()).nullable().optional(),
});

// ── Concentration Risk ───────────────────────────────────────────────────────

export const concentrationVendorSchema = z.object({
  vendorId: z.string().uuid().nullable(),
  vendorName: z.string().nullable(),
  totalSpend: z.number(),
  poCount: z.number(),
  concentrationPct: z.number(),
  isHighRisk: z.boolean(), // true if > 40%
});

export const concentrationRiskSchema = z.object({
  projectId: z.string().uuid(),
  totalProjectSpend: z.number(),
  vendors: z.array(concentrationVendorSchema),
  hasHighRisk: z.boolean(),
});

// ── Leaderboard entry ────────────────────────────────────────────────────────

export const vendorLeaderboardEntrySchema = z.object({
  vendorId: z.string().uuid(),
  companyName: z.string(),
  category: z.string().nullable().optional(),
  overallScore: z.number(),
  deliveryScore: z.number().nullable(),
  qualityScore: z.number().nullable(),
  priceScore: z.number().nullable(),
  riskCategory: z.enum(["low", "medium", "high", "critical"]),
  totalLogs: z.number(),
  lastScoredAt: z.string().or(z.date()).nullable().optional(),
});

// ── Inferred Types ───────────────────────────────────────────────────────────

export type PerformanceCategory = z.infer<typeof performanceCategorySchema>;
export type VendorPerformanceLog = z.infer<typeof vendorPerformanceLogSchema>;
export type CreateVendorPerformanceLogInput = z.infer<
  typeof createVendorPerformanceLogSchema
>;
export type VendorRiskProfile = z.infer<typeof vendorRiskProfileSchema>;
export type ConcentrationRisk = z.infer<typeof concentrationRiskSchema>;
export type ConcentrationVendor = z.infer<typeof concentrationVendorSchema>;
export type VendorLeaderboardEntry = z.infer<
  typeof vendorLeaderboardEntrySchema
>;
