import { z } from "zod";

export const BimModelSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  projectId: z.string(),
  name: z.string().min(1, "Name is required"),
  description: z.string().optional().nullable(),
  fileUrl: z.string().url(),
  version: z.number().int().positive().default(1),
  urn: z.string().optional().nullable(),
  uploadedBy: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export type BimModel = z.infer<typeof BimModelSchema>;

export const CreateBimModelSchema = BimModelSchema.omit({
  id: true,
  tenantId: true,
  projectId: true,
  uploadedBy: true,
  createdAt: true,
  updatedAt: true,
});

export type CreateBimModelPayload = z.infer<typeof CreateBimModelSchema>;

export const UpdateBimModelSchema = CreateBimModelSchema.partial();
export type UpdateBimModelPayload = z.infer<typeof UpdateBimModelSchema>;

export const bimClashPrioritySchema = z.enum([
  "low",
  "medium",
  "high",
  "critical",
]);
export type BimClashPriority = z.infer<typeof bimClashPrioritySchema>;

export const BimClashSchema = z.object({
  id: z.string().uuid(),
  bimModelId: z.string().uuid(),
  title: z.string().min(1, "Title is required"),
  description: z.string().optional().nullable(),
  priority: z.enum(["low", "medium", "high", "critical"]).default("medium"),
  status: z.enum(["open", "resolved", "ignored"]).default("open"),
  x: z.number().optional().nullable(),
  y: z.number().optional().nullable(),
  z: z.number().optional().nullable(),
  reportedBy: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export type BimClash = z.infer<typeof BimClashSchema>;

export const CreateBimClashSchema = BimClashSchema.omit({
  id: true,
  bimModelId: true,
  reportedBy: true,
  createdAt: true,
  updatedAt: true,
});

export type CreateBimClashPayload = z.infer<typeof CreateBimClashSchema>;

export const UpdateBimClashSchema = CreateBimClashSchema.partial();
export type UpdateBimClashPayload = z.infer<typeof UpdateBimClashSchema>;
