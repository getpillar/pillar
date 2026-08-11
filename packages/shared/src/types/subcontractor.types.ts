// Subcontractor Types
export interface Subcontractor {
  id: string;
  tenantId: string;
  companyName: string;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  trade?: string | null;
  licenseNumber?: string | null;
  insuranceExpiry?: Date | null;
  rating?: number | null;
  notes?: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateSubcontractorInput {
  companyName: string;
  contactName?: string;
  email?: string;
  phone?: string;
  address?: string;
  trade?: string;
  licenseNumber?: string;
  licenseExpiry?: string;
  insuranceNumber?: string;
  insuranceExpiry?: string;
  notes?: string;
}

export type UpdateSubcontractorInput = Partial<CreateSubcontractorInput>;

export interface PrequalificationDataPayload {
  emrRating: number; // e.g. 0.85
  safetyIncidentsCount: number;
  workingCapital: number; // e.g. 500000
  singleProjectBondingLimit: number; // e.g. 2000000
  aggregateBondingLimit: number; // e.g. 5000000
  yearsInBusiness: number;
}

export interface PrequalificationResult {
  score: number; // 0-100
  status: "APPROVED" | "CONDITIONAL" | "REJECTED";
  breakdown: {
    emrScore: number;
    safetyScore: number;
    financialScore: number;
    bondingScore: number;
  };
}

export interface VendorScorecard {
  subcontractorId: string;
  companyName: string;
  trade: string | null;
  overallRating: number;
  completedJobsCount: number;
  onTimePercent: number;
  inspectionPassRate: number;
  openSafetyIncidents: number;
  complianceStatus: {
    insuranceValid: boolean;
    licenseValid: boolean;
    prequalificationStatus: "APPROVED" | "CONDITIONAL" | "REJECTED";
  };
}
