import { z } from "zod";

export const PerDiemStatusSchema = z.enum([
  "calculated",
  "submitted",
  "approved",
  "paid",
  "void",
]);
export type PerDiemStatus = z.infer<typeof PerDiemStatusSchema>;

export interface GsaPerDiemRate {
  lodging: number;
  meals: number;
  incidentals: number;
  city: string;
  state: string;
  county: string;
  fiscalYear: number;
}

export interface PerDiemRecordDTO {
  id: string;
  tenantId: string;
  projectId: string;
  workerId: string;
  startDate: string | Date;
  endDate: string | Date;
  totalDays: number;
  jobSiteZip: string;
  homeZip: string | null;
  city: string | null;
  state: string | null;
  county: string | null;
  lodgingRate: number | string;
  mealsRate: number | string;
  incidentalRate: number | string;
  totalDailyRate: number | string;
  fiscalYear: number;
  firstLastDayRate: number | string | null;
  totalLodging: number | string;
  totalMeals: number | string;
  totalIncidentals: number | string;
  totalAmount: number | string;
  status: PerDiemStatus;
  submittedAt: string | Date | null;
  approvedBy: string | null;
  approvedAt: string | Date | null;
  paidAt: string | Date | null;
  checkRunItemId: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export const CalculatePerDiemSchema = z.object({
  jobSiteZip: z.string().min(5),
  startDate: z.string(),
  endDate: z.string(),
});
export type CalculatePerDiemPayload = z.infer<typeof CalculatePerDiemSchema>;

export const CreatePerDiemRecordSchema = z.object({
  projectId: z.string().uuid(),
  workerId: z.string().uuid(),
  startDate: z.string(),
  endDate: z.string(),
  jobSiteZip: z.string().min(5),
  homeZip: z.string().optional(),
  notes: z.string().optional(),
});
export type CreatePerDiemRecordPayload = z.infer<
  typeof CreatePerDiemRecordSchema
>;

export const BulkCreatePerDiemSchema = z.object({
  records: z.array(CreatePerDiemRecordSchema),
});
export type BulkCreatePerDiemPayload = z.infer<typeof BulkCreatePerDiemSchema>;
