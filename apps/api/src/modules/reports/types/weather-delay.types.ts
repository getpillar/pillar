export interface WeatherDelay {
  id: string;
  tenantId: string;
  projectId: string;
  delayDate: string;
  weatherType: string;
  hoursLost: number;
  fullDayLost: boolean;
  description?: string;
  impactedTrades?: string;
  reportedToOwner: boolean;
  dailyReportId?: string;
  documentedBy: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
  documenter?: { id: string; name: string };
  dailyReport?: { id: string; reportDate: string };
}

export type WeatherType =
  | "rain"
  | "snow"
  | "ice"
  | "extreme_heat"
  | "extreme_cold"
  | "wind"
  | "flooding"
  | "lightning"
  | "hurricane"
  | "other";

export interface WeatherDelaySummary {
  totalDelays: number;
  totalHoursLost: number;
  totalFullDaysLost: number;
  byType: Record<string, { count: number; hoursLost: number }>;
}
