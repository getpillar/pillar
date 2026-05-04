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
