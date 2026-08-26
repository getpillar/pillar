// Daily Report Types
export interface DailyReport {
  id: string;
  tenantId: string;
  projectId: string;
  reportDate: Date;
  weather?: string | null;
  temperature?: number | null;
  workSummary?: string | null;
  issues?: string | null;
  safetyNotes?: string | null;
  workersCount?: number | null;
  photos: string[];
  createdBy?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateDailyReportInput {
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
}

export type UpdateDailyReportInput = Partial<CreateDailyReportInput>;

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
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateWeatherDelayInput {
  projectId: string;
  delayDate: string;
  weatherType: string;
  hoursLost: number;
  fullDayLost?: boolean;
  description?: string;
  impactedTrades?: string;
  reportedToOwner?: boolean;
  dailyReportId?: string;
}

export type UpdateWeatherDelayInput = Partial<CreateWeatherDelayInput>;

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

// Owner Weekly Report Types
export type OwnerReportStatus =
  | "GENERATING"
  | "COMPLETED"
  | "FAILED"
  | "DRAFT_PENDING";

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

export interface CreateOwnerReportInput {
  startDate: string;
  endDate: string;
}

export interface CreateOwnerReportResponse {
  id: string;
  status: string;
}
