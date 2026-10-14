import { z } from "zod";
import { paginationQuerySchema } from "@/common/schemas/common.schema.js";

export const categoryEnum = z.enum([
  "osha",
  "crane",
  "welding",
  "electrical",
  "plumbing",
  "cdl",
  "first_aid",
  "forklift",
  "rigging",
  "scaffold",
  "confined_space",
  "hazmat",
  "other",
]);

export const workerCertificationStatusEnum = z.enum([
  "valid",
  "expiring_soon",
  "expired",
  "revoked",
  "pending_renewal",
]);

export const createCertSchema = z.object({
  workerId: z.string().uuid(),
  certName: z.string().min(1),
  certNumber: z.string().optional(),
  issuingBody: z.string().optional(),
  category: categoryEnum,
  issuedAt: z.string(),
  expiresAt: z.string().optional(),
  documentUrl: z.string().url().optional(),
  fileName: z.string().optional(),
  reminderDays: z.number().int().min(1).max(365).optional(),
  notes: z.string().optional(),
});

export const updateCertSchema = createCertSchema
  .partial()
  .omit({ workerId: true })
  .extend({
    status: workerCertificationStatusEnum.optional(),
  });

export const workerIdParamSchema = z.object({
  workerId: z.string().uuid("Invalid worker ID"),
});

export const listWorkerCertificationsQuerySchema = paginationQuerySchema.extend(
  {
    status: workerCertificationStatusEnum.optional(),
    category: categoryEnum.optional(),
  },
);

export type CreateCertSchema = z.infer<typeof createCertSchema>;
export type UpdateCertSchema = z.infer<typeof updateCertSchema>;
export type ListWorkerCertificationsQuery = z.infer<
  typeof listWorkerCertificationsQuerySchema
>;
