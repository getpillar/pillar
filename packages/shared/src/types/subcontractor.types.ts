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
