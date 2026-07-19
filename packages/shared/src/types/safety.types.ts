// Safety Incident Types
export type SafetyIncidentType =
  | "near_miss"
  | "first_aid"
  | "recordable"
  | "lost_time"
  | "property_damage"
  | "environmental";
export type SafetySeverity = "low" | "medium" | "high" | "critical";
export type SafetyIncidentStatus =
  | "reported"
  | "investigating"
  | "resolved"
  | "closed";

export interface SafetyIncident {
  id: string;
  tenantId: string;
  projectId: string;
  incidentNumber: string;
  title: string;
  description: string;
  incidentType: SafetyIncidentType;
  severity: SafetySeverity;
  status: SafetyIncidentStatus;
  incidentDate: Date;
  incidentTime?: string | null;
  location?: string | null;
  weather?: string | null;
  injuredParty?: string | null;
  witnesses?: string | null;
  workersOnSite?: number | null;
  rootCause?: string | null;
  immediateAction?: string | null;
  correctiveAction?: string | null;
  preventiveAction?: string | null;
  investigatedAt?: Date | null;
  investigationNotes?: string | null;
  resolvedAt?: Date | null;
  closedAt?: Date | null;
  closureNotes?: string | null;
  oshaRecordable: boolean;
  daysLost: number;
  restrictedDays: number;
  photoUrls: string[];
  reportUrl?: string | null;
  reportedBy: string;
  createdAt: Date;
  updatedAt: Date;

  // Relations
  project?: { id: string; name: string } | null;
  reporter?: { id: string; name: string } | null;
}

export interface CreateSafetyIncidentInput {
  projectId: string;
  title: string;
  description: string;
  incidentType: SafetyIncidentType;
  severity?: SafetySeverity;
  incidentDate: string;
  incidentTime?: string;
  location?: string;
  weather?: string;
  injuredParty?: string;
  witnesses?: string;
  workersOnSite?: number;
  immediateAction?: string;
  photoUrls?: string[];
}

export type UpdateSafetyIncidentInput = Partial<CreateSafetyIncidentInput>;
