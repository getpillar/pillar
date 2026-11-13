import { z } from "zod";

// ==========================================
// 1. Weather Delay Types & Schemas
// ==========================================

export const WEATHER_TYPES = [
  "rain",
  "snow",
  "ice",
  "extreme_heat",
  "extreme_cold",
  "wind",
  "flooding",
  "lightning",
  "hurricane",
  "other",
] as const;

export const WeatherTypeSchema = z.enum(WEATHER_TYPES);
export type WeatherType = (typeof WEATHER_TYPES)[number];

export interface WeatherDelay {
  id: string;
  tenantId: string;
  projectId: string;
  delayDate: Date;
  weatherType: string;
  hoursLost: number;
  fullDayLost: boolean;
  description?: string | null;
  impactedTrades?: string | null;
  reportedToOwner: boolean;
  dailyReportId?: string | null;
  documentedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

export const CreateWeatherDelaySchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  delayDate: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: "delayDate must be a valid ISO date string",
  }),
  weatherType: WeatherTypeSchema.or(z.string().min(1)),
  hoursLost: z.number().positive("hoursLost must be greater than 0").max(24),
  fullDayLost: z.boolean().optional().default(false),
  description: z.string().optional(),
  impactedTrades: z.string().optional(),
  reportedToOwner: z.boolean().optional().default(false),
  dailyReportId: z.string().uuid("Invalid daily report ID").optional(),
});
export type CreateWeatherDelayInput = {
  projectId: string;
  delayDate: string;
  weatherType: WeatherType | string;
  hoursLost: number;
  fullDayLost?: boolean;
  description?: string;
  impactedTrades?: string;
  reportedToOwner?: boolean;
  dailyReportId?: string;
};

export const UpdateWeatherDelaySchema = z.object({
  delayDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "delayDate must be a valid ISO date string",
    })
    .optional(),
  weatherType: WeatherTypeSchema.or(z.string().min(1)).optional(),
  hoursLost: z
    .number()
    .positive("hoursLost must be greater than 0")
    .max(24)
    .optional(),
  fullDayLost: z.boolean().optional(),
  description: z.string().optional(),
  impactedTrades: z.string().optional(),
  reportedToOwner: z.boolean().optional(),
  dailyReportId: z.string().uuid("Invalid daily report ID").optional(),
});
export type UpdateWeatherDelayInput = Partial<CreateWeatherDelayInput>;

export const WeatherDelayQuerySchema = z.object({
  weatherType: WeatherTypeSchema.or(z.string()).optional(),
  startDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "startDate must be a valid ISO date string",
    })
    .optional(),
  endDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "endDate must be a valid ISO date string",
    })
    .optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50).optional(),
});
export type WeatherDelayQuery = z.infer<typeof WeatherDelayQuerySchema>;

// ==========================================
// 2. Daily Report Types & Schemas
// ==========================================

export interface DailyReport {
  id: string;
  tenantId: string;
  projectId: string;
  reportDate: Date;
  weather?: string | null;
  temperature?: number | null;
  humidity?: number | null;
  workSummary?: string | null;
  issues?: string | null;
  safetyNotes?: string | null;
  workersCount?: number | null;
  equipmentUsed?: string | null;
  materialsUsed?: string | null;
  supervisorSignOff?: boolean;
  signedOffBy?: string | null;
  signedOffAt?: Date | null;
  photos?: Array<{ id: string; url: string; thumbnailUrl?: string | null }>;
  createdBy?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export const CreateDailyReportSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  reportDate: z.string().refine((s) => !isNaN(Date.parse(s)), {
    message: "reportDate must be a valid ISO date string",
  }),
  weather: z.string().max(50).optional(),
  temperature: z.number().int().optional(),
  humidity: z.number().int().min(0).max(100).optional(),
  workSummary: z.string().optional(),
  issues: z.string().optional(),
  safetyNotes: z.string().optional(),
  workersCount: z.number().int().min(0).optional(),
  equipmentUsed: z.string().optional(),
  materialsUsed: z.string().optional(),
});
export type CreateDailyReportInput = {
  projectId: string;
  reportDate: string;
  weather?: string;
  temperature?: number;
  humidity?: number;
  workSummary?: string;
  issues?: string;
  safetyNotes?: string;
  workersCount?: number;
  equipmentUsed?: string;
  materialsUsed?: string;
};

export const UpdateDailyReportSchema = CreateDailyReportSchema.partial().omit({
  projectId: true,
  reportDate: true,
});
export type UpdateDailyReportInput = Partial<CreateDailyReportInput>;

export const DailyReportsQuerySchema = z.object({
  startDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "startDate must be a valid ISO date string",
    })
    .optional(),
  endDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "endDate must be a valid ISO date string",
    })
    .optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20).optional(),
});
export type DailyReportsQuery = z.infer<typeof DailyReportsQuerySchema>;

export const DailyReportCalendarQuerySchema = z.object({
  year: z
    .string()
    .regex(/^\d{4}$/, "year must be a 4-digit number")
    .optional(),
  month: z
    .string()
    .regex(/^(0?[1-9]|1[0-2])$/, "month must be between 1 and 12")
    .optional(),
});
export type DailyReportCalendarQuery = z.infer<
  typeof DailyReportCalendarQuerySchema
>;

export const FieldIntelligenceQuerySchema = z.object({
  startDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "startDate must be a valid ISO date string",
    })
    .optional(),
  endDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "endDate must be a valid ISO date string",
    })
    .optional(),
});
export type FieldIntelligenceQuery = z.infer<
  typeof FieldIntelligenceQuerySchema
>;

export const ExecutiveSummaryBodySchema = z.object({
  startDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "startDate must be a valid ISO date string",
    })
    .optional(),
  endDate: z
    .string()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "endDate must be a valid ISO date string",
    })
    .optional(),
});
export type ExecutiveSummaryBody = z.infer<typeof ExecutiveSummaryBodySchema>;

export interface FieldIntelligenceRollup {
  projectId: string;
  startDate: string;
  endDate: string;
  totalReportsLogged: number;
  signedOffCount: number;
  signOffCompliancePercent: number;
  totalWorkerHeadcount: number;
  estimatedLaborHours: number;
  weatherDelayDays: number;
  totalHoursLostToWeather: number;
  concretePoursVolumeCY: number;
  safetyIncidentsCount: number;
  majorIssuesLogged: string[];
}

export interface ExecutiveSummaryReport {
  projectId: string;
  reportDateRange: { startDate: string; endDate: string };
  generatedAt: string;
  executiveSummary: string;
  highlights: string[];
  fieldIntelligence: FieldIntelligenceRollup;
  coReadinessScore: number;
  activeRiskFlags: string[];
}

// ==========================================
// 3. Owner Weekly Report Types & Schemas
// ==========================================

export const OWNER_REPORT_STATUSES = [
  "GENERATING",
  "COMPLETED",
  "FAILED",
  "DRAFT_PENDING",
] as const;

export const OwnerReportStatusSchema = z.enum(OWNER_REPORT_STATUSES);
export type OwnerReportStatus = (typeof OWNER_REPORT_STATUSES)[number];

export interface OwnerWeeklyReportDTO {
  id: string;
  tenantId: string;
  projectId: string;
  status: OwnerReportStatus;
  documentUrl: string | null;
  startDate: string | Date;
  endDate: string | Date;
  createdAt: string | Date;
  updatedAt: string | Date;
  deletedAt?: string | Date | null;
}

export const CreateOwnerReportSchema = z.object({
  startDate: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: "startDate must be a valid ISO date string",
  }),
  endDate: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: "endDate must be a valid ISO date string",
  }),
});
export type CreateOwnerReportInput = {
  startDate: string;
  endDate: string;
};

export interface CreateOwnerReportResponse {
  id: string;
  status: string;
}

export const OwnerReportsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20).optional(),
  status: OwnerReportStatusSchema.optional(),
});
export type OwnerReportsQuery = z.infer<typeof OwnerReportsQuerySchema>;

// ==========================================
// 4. Progress Report Types & Schemas
// ==========================================

export const WeeklyProgressReportQuerySchema = z.object({
  weekStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format, expected YYYY-MM-DD")
    .optional(),
});
export type WeeklyProgressReportQuery = z.infer<
  typeof WeeklyProgressReportQuerySchema
>;

export const MonthlyProgressReportQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Invalid month format, expected YYYY-MM")
    .optional(),
});
export type MonthlyProgressReportQuery = z.infer<
  typeof MonthlyProgressReportQuerySchema
>;
