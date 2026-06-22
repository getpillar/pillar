import { z } from "zod";

export const SiteLogisticsMarkerTypeSchema = z.enum([
  "first_aid",
  "muster_point",
  "dumpster",
  "restroom",
]);

export type SiteLogisticsMarkerType = z.infer<
  typeof SiteLogisticsMarkerTypeSchema
>;

export const SiteLogisticsMarkerSchema = z.object({
  id: z.string(),
  type: SiteLogisticsMarkerTypeSchema,
  x: z.number(),
  y: z.number(),
  label: z.string().optional(),
});

export type SiteLogisticsMarker = z.infer<typeof SiteLogisticsMarkerSchema>;

export const SiteLogisticsPlanSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  projectId: z.string().uuid(),
  name: z.string().min(1, "Name is required").max(255),
  mapUrl: z.string().nullable().optional(),
  markers: z.array(SiteLogisticsMarkerSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type SiteLogisticsPlan = z.infer<typeof SiteLogisticsPlanSchema>;

export const CreateSiteLogisticsPlanSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().min(1, "Name is required").max(255),
});

export type CreateSiteLogisticsPlanInput = z.infer<
  typeof CreateSiteLogisticsPlanSchema
>;

export const UpdateSiteLogisticsPlanSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  mapUrl: z.string().nullable().optional(),
  markers: z.array(SiteLogisticsMarkerSchema).optional(),
});

export type UpdateSiteLogisticsPlanInput = z.infer<
  typeof UpdateSiteLogisticsPlanSchema
>;
