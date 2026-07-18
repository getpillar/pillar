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

export type CreateDailyReportInput = Omit<
  DailyReport,
  "id" | "tenantId" | "createdAt" | "updatedAt"
>;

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

export type CreateWeatherDelayInput = Omit<
  WeatherDelay,
  "id" | "tenantId" | "createdAt" | "updatedAt"
>;

export type UpdateWeatherDelayInput = Partial<CreateWeatherDelayInput>;
