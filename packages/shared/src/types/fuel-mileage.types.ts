import { z } from "zod";

// ── Emission Factors (EPA standard) ─────────────────────────────────────────
export const EMISSION_FACTORS = {
  diesel: 22.38, // lbs CO₂ per gallon
  gasoline: 19.64, // lbs CO₂ per gallon
  propane: 12.68, // lbs CO₂ per gallon
  electric: 0,
  hybrid: 9.82, // approximate for hybrid at half diesel rate
} as const;

export const DEFAULT_IRS_RATE = 0.67; // 2024 IRS standard mileage rate ($/mile)

// ── Fuel Log ─────────────────────────────────────────────────────────────────

export const fuelSourceSchema = z.enum([
  "on_site",
  "gas_station",
  "mobile_fueling",
  "bulk_delivery",
]);

export const createFuelLogSchema = z.object({
  equipmentId: z.string().uuid(),
  projectId: z.string().uuid().optional(),
  fuelDate: z.string(), // ISO date string
  fuelType: z.enum(["diesel", "gasoline", "propane", "electric", "hybrid"]),
  gallons: z.number().positive(),
  costPerGallon: z.number().positive().optional(),
  totalCost: z.number().positive().optional(),
  receiptUrl: z.string().url().optional(),
  meterReading: z.number().optional(),
  meterUnit: z.enum(["hours", "miles"]).optional(),
  fuelSource: fuelSourceSchema.default("on_site"),
  vendorName: z.string().max(255).optional(),
  notes: z.string().optional(),
});

export const updateFuelLogSchema = createFuelLogSchema
  .partial()
  .omit({ equipmentId: true });

export const fuelLogSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  equipmentId: z.string().uuid(),
  projectId: z.string().uuid().nullable().optional(),
  fuelDate: z.string().or(z.date()),
  fuelType: z.string(),
  gallons: z.number().or(z.string().transform(Number)),
  costPerGallon: z
    .number()
    .or(z.string().transform(Number))
    .nullable()
    .optional(),
  totalCost: z.number().or(z.string().transform(Number)).nullable().optional(),
  receiptUrl: z.string().nullable().optional(),
  meterReading: z
    .number()
    .or(z.string().transform(Number))
    .nullable()
    .optional(),
  meterUnit: z.string().nullable().optional(),
  fuelSource: z.string(),
  vendorName: z.string().nullable().optional(),
  co2Pounds: z.number().or(z.string().transform(Number)).nullable().optional(),
  notes: z.string().nullable().optional(),
  loggedBy: z.string(),
  createdAt: z.string().or(z.date()),
  updatedAt: z.string().or(z.date()),
});

export const fuelSummarySchema = z.object({
  totalGallons: z.number(),
  totalCost: z.number(),
  totalCo2Pounds: z.number(),
  logCount: z.number(),
  byFuelType: z.array(
    z.object({
      fuelType: z.string(),
      gallons: z.number(),
      co2Pounds: z.number(),
      cost: z.number(),
    }),
  ),
});

// ── Mileage Log ──────────────────────────────────────────────────────────────

export const tripTypeSchema = z.enum(["business", "commute", "personal"]);

export const createMileageLogSchema = z.object({
  equipmentId: z.string().uuid(),
  projectId: z.string().uuid().optional(),
  tripDate: z.string(), // ISO date
  purpose: z.string().max(500),
  odometerStart: z.number().nonnegative(),
  odometerEnd: z.number().nonnegative(),
  fromLocation: z.string().max(255).optional(),
  toLocation: z.string().max(255).optional(),
  isRoundTrip: z.boolean().default(false),
  irsRate: z.number().default(DEFAULT_IRS_RATE),
  tripType: tripTypeSchema.default("business"),
  notes: z.string().optional(),
});

export const updateMileageLogSchema = createMileageLogSchema
  .partial()
  .omit({ equipmentId: true });

export const mileageLogSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  equipmentId: z.string().uuid(),
  projectId: z.string().uuid().nullable().optional(),
  tripDate: z.string().or(z.date()),
  purpose: z.string(),
  odometerStart: z.number().or(z.string().transform(Number)),
  odometerEnd: z.number().or(z.string().transform(Number)),
  totalMiles: z.number().or(z.string().transform(Number)),
  fromLocation: z.string().nullable().optional(),
  toLocation: z.string().nullable().optional(),
  isRoundTrip: z.boolean(),
  irsRate: z.number().or(z.string().transform(Number)),
  deductionAmount: z
    .number()
    .or(z.string().transform(Number))
    .nullable()
    .optional(),
  tripType: z.string(),
  notes: z.string().nullable().optional(),
  loggedBy: z.string(),
  createdAt: z.string().or(z.date()),
  updatedAt: z.string().or(z.date()),
});

export const mileageSummarySchema = z.object({
  totalMiles: z.number(),
  businessMiles: z.number(),
  totalDeduction: z.number(),
  tripCount: z.number(),
  byMonth: z.array(
    z.object({
      month: z.string(), // "2024-01"
      miles: z.number(),
      deduction: z.number(),
      trips: z.number(),
    }),
  ),
});

// ── Inferred Types ────────────────────────────────────────────────────────────

export type FuelSource = z.infer<typeof fuelSourceSchema>;
export type CreateFuelLogInput = z.infer<typeof createFuelLogSchema>;
export type UpdateFuelLogInput = z.infer<typeof updateFuelLogSchema>;
export type FuelLog = z.infer<typeof fuelLogSchema>;
export type FuelSummary = z.infer<typeof fuelSummarySchema>;

export type TripType = z.infer<typeof tripTypeSchema>;
export type CreateMileageLogInput = z.infer<typeof createMileageLogSchema>;
export type UpdateMileageLogInput = z.infer<typeof updateMileageLogSchema>;
export type MileageLog = z.infer<typeof mileageLogSchema>;
export type MileageSummary = z.infer<typeof mileageSummarySchema>;
