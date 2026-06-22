import { z } from "zod";

export const UtilityLocateSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  projectId: z.string().uuid(),
  ticketNumber: z.string().min(1, "Ticket number is required"),
  utilityCompany: z.string().nullable().optional(),
  requestedAt: z.string().nullable().optional(), // ISO date string
  expiresAt: z.string().nullable().optional(), // ISO date string
  status: z.enum(["pending", "marked", "cleared", "expired"]),
  notes: z.string().nullable().optional(),
  requestedById: z.string().uuid().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type UtilityLocate = z.infer<typeof UtilityLocateSchema>;

export const CreateUtilityLocateSchema = UtilityLocateSchema.pick({
  projectId: true,
  ticketNumber: true,
  utilityCompany: true,
  requestedAt: true,
  expiresAt: true,
  notes: true,
}).extend({
  status: z.enum(["pending", "marked", "cleared", "expired"]).optional(),
});

export type CreateUtilityLocateInput = z.infer<
  typeof CreateUtilityLocateSchema
>;

export const UpdateUtilityLocateSchema =
  CreateUtilityLocateSchema.partial().omit({ projectId: true });

export type UpdateUtilityLocateInput = z.infer<
  typeof UpdateUtilityLocateSchema
>;
