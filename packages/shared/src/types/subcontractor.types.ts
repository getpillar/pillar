import { z } from "zod";

export const SUBCONTRACTOR_TRADES = [
  "General",
  "Electrical",
  "Plumbing",
  "HVAC",
  "Concrete",
  "Framing",
  "Drywall",
  "Painting",
  "Roofing",
  "Masonry",
  "Flooring",
  "Landscaping",
  "Steel",
  "Demolition",
  "Glazing",
  "Fire Protection",
  "Excavation",
  "Other",
] as const;
export const SubcontractorTradeSchema = z.string();
export type SubcontractorTrade = string;

export const PREQUALIFICATION_STATUSES = [
  "APPROVED",
  "CONDITIONAL",
  "REJECTED",
] as const;
export const PrequalificationStatusSchema = z.enum(PREQUALIFICATION_STATUSES);
export type PrequalificationStatus = (typeof PREQUALIFICATION_STATUSES)[number];

export const SubcontractorIdParamSchema = z.object({
  id: z.string().uuid("Invalid subcontractor ID"),
});
export type SubcontractorIdParam = z.infer<typeof SubcontractorIdParamSchema>;
export const subcontractorIdParamSchema = SubcontractorIdParamSchema;

export const SubcontractorTaskIdParamSchema = z.object({
  taskId: z.string().uuid("Invalid task ID"),
});
export type SubcontractorTaskIdParam = z.infer<
  typeof SubcontractorTaskIdParamSchema
>;
export const subcontractorTaskIdParamSchema = SubcontractorTaskIdParamSchema;

export const SubcontractorQuerySchema = z.object({
  trade: z.string().optional(),
  search: z.string().optional(),
  active: z
    .enum(["true", "false"])
    .or(z.boolean())
    .transform((val) => (typeof val === "boolean" ? String(val) : val))
    .optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25).optional(),
});
export type SubcontractorQuery = z.infer<typeof SubcontractorQuerySchema>;
export const subcontractorQuerySchema = SubcontractorQuerySchema;

export const CreateSubcontractorSchema = z
  .object({
    companyName: z.string().min(1, "Company name cannot be empty").optional(),
    name: z.string().min(1, "Name cannot be empty").optional(),
    contactName: z.string().optional(),
    email: z
      .string()
      .email("Invalid email format")
      .optional()
      .or(z.literal("")),
    contactEmail: z
      .string()
      .email("Invalid email format")
      .optional()
      .or(z.literal("")),
    phone: z.string().optional(),
    contactPhone: z.string().optional(),
    address: z.string().optional(),
    trade: z.string().optional(),
    licenseNumber: z.string().optional(),
    licenseExpiry: z.string().optional(),
    insuranceNumber: z.string().optional(),
    insuranceExpiry: z.string().optional(),
    notes: z.string().optional(),
  })
  .refine((data) => !!(data.companyName || data.name), {
    message: "Company name or name is required",
    path: ["companyName"],
  });
export type CreateSubcontractorInput = z.infer<
  typeof CreateSubcontractorSchema
>;
export const createSubcontractorSchema = CreateSubcontractorSchema;

export const UpdateSubcontractorSchema = z.object({
  companyName: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  contactName: z.string().optional(),
  email: z.string().email("Invalid email format").optional().or(z.literal("")),
  contactEmail: z
    .string()
    .email("Invalid email format")
    .optional()
    .or(z.literal("")),
  phone: z.string().optional(),
  contactPhone: z.string().optional(),
  address: z.string().optional(),
  trade: z.string().optional(),
  licenseNumber: z.string().optional(),
  licenseExpiry: z.string().optional(),
  insuranceNumber: z.string().optional(),
  insuranceExpiry: z.string().optional(),
  notes: z.string().optional(),
  rating: z.number().min(0).max(5).optional(),
  isActive: z.boolean().optional(),
  w9Url: z.string().url("Invalid W-9 URL").optional(),
  insuranceCertUrl: z
    .string()
    .url("Invalid Insurance Certificate URL")
    .optional(),
});
export type UpdateSubcontractorInput = z.infer<
  typeof UpdateSubcontractorSchema
>;
export const updateSubcontractorSchema = UpdateSubcontractorSchema;

export const SubcontractorPrequalificationSchema = z.object({
  emrRating: z.number().min(0, "EMR rating must be positive"),
  safetyIncidentsCount: z
    .number()
    .int()
    .min(0, "Safety incidents count must be >= 0"),
  workingCapital: z.number().min(0, "Working capital must be >= 0"),
  singleProjectBondingLimit: z.number().min(0, "Bonding limit must be >= 0"),
  aggregateBondingLimit: z.number().min(0).optional(),
  yearsInBusiness: z.number().int().min(0).optional(),
});
export type PrequalificationDataPayload = z.infer<
  typeof SubcontractorPrequalificationSchema
>;
export const prequalificationDataSchema = SubcontractorPrequalificationSchema;

export const SubcontractorPortalLoginSchema = z.object({
  tenantId: z.string().uuid("Invalid tenant ID"),
  email: z.string().email("Invalid email format"),
  accessToken: z.string().min(1, "Access token is required"),
});
export type SubcontractorPortalLoginInput = z.infer<
  typeof SubcontractorPortalLoginSchema
>;
export const subcontractorPortalLoginSchema = SubcontractorPortalLoginSchema;

export const SubcontractorTaskProgressSchema = z.object({
  progressPercent: z
    .number()
    .int()
    .min(0)
    .max(100, "Progress must be between 0 and 100"),
  notes: z.string().optional(),
});
export type SubcontractorTaskProgressInput = z.infer<
  typeof SubcontractorTaskProgressSchema
>;
export const subcontractorTaskProgressSchema = SubcontractorTaskProgressSchema;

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

export interface PrequalificationResult {
  score: number; // 0-100
  status: PrequalificationStatus;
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
    prequalificationStatus: PrequalificationStatus;
  };
}

export interface SubcontractorGenomeResult {
  id: string;
  tenantId: string;
  subcontractorId: string;
  overallScore: number;
  onTimeScore: number;
  qualityScore: number;
  safetyScore: number;
  complianceScore: number;
  financialScore: number;
  totalProjects: number;
  totalTasks: number;
  lastCalculatedAt: Date;
}
