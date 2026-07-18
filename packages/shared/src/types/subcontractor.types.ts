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

export type CreateSubcontractorInput = Omit<
  Subcontractor,
  "id" | "tenantId" | "createdAt" | "updatedAt"
>;

export type UpdateSubcontractorInput = Partial<CreateSubcontractorInput>;
