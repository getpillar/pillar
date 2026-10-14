import { z } from "zod";
import { paginationQuerySchema } from "@/common/schemas/common.schema.js";

export const certificateTypeEnum = z.enum([
  "general_liability",
  "workers_comp",
  "auto_liability",
  "umbrella",
  "professional_liability",
  "builders_risk",
  "pollution",
  "other",
]);

export const insuranceCertificateStatusEnum = z.enum([
  "active",
  "expiring_soon",
  "expired",
  "renewed",
  "cancelled",
]);

export const createCertificateSchema = z.object({
  subcontractorId: z.string().uuid(),
  projectId: z.string().uuid().optional(),
  certificateType: certificateTypeEnum,
  policyNumber: z.string().min(1),
  insurer: z.string().min(1),
  agentName: z.string().optional(),
  agentPhone: z.string().optional(),
  agentEmail: z.string().email().optional(),
  coverageAmount: z.number().optional(),
  aggregateLimit: z.number().optional(),
  deductible: z.number().optional(),
  effectiveDate: z.string(),
  expirationDate: z.string(),
  holderName: z.string().optional(),
  additionalInsured: z.boolean().optional(),
  certificateUrl: z.string().url().optional(),
  fileName: z.string().optional(),
  reminderDays: z.number().int().min(1).max(365).optional(),
  notes: z.string().optional(),
});

export const updateCertificateSchema = createCertificateSchema
  .partial()
  .omit({ subcontractorId: true })
  .extend({
    status: insuranceCertificateStatusEnum.optional(),
  });

export const subcontractorIdParamSchema = z.object({
  subcontractorId: z.string().uuid("Invalid subcontractor ID"),
});

export const listInsuranceCertificatesQuerySchema =
  paginationQuerySchema.extend({
    status: insuranceCertificateStatusEnum.optional(),
    certificateType: certificateTypeEnum.optional(),
    search: z.string().optional(),
  });

export type CreateCertificateSchema = z.infer<typeof createCertificateSchema>;
export type UpdateCertificateSchema = z.infer<typeof updateCertificateSchema>;
export type ListInsuranceCertificatesQuery = z.infer<
  typeof listInsuranceCertificatesQuerySchema
>;
