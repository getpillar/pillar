import { z } from "zod";

export const ResourceBookingTypeSchema = z.enum([
  "crane",
  "loading_dock",
  "hoist",
  "other",
]);
export type ResourceBookingType = z.infer<typeof ResourceBookingTypeSchema>;

export const ResourceBookingStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
]);
export type ResourceBookingStatus = z.infer<typeof ResourceBookingStatusSchema>;

export const ResourceBookingSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  projectId: z.string().uuid(),
  resourceType: ResourceBookingTypeSchema,
  title: z.string().min(1).max(255),
  description: z.string().nullable().optional(),
  startTime: z.string(),
  endTime: z.string(),
  status: ResourceBookingStatusSchema,
  requestedById: z.string().uuid(),
  subcontractorId: z.string().uuid().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),

  // Optional relations
  subcontractor: z
    .object({
      id: z.string(),
      companyName: z.string(),
    })
    .optional()
    .nullable(),
  requestedBy: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .optional()
    .nullable(),
});

export type ResourceBooking = z.infer<typeof ResourceBookingSchema>;

export const CreateResourceBookingSchema = z
  .object({
    projectId: z.string().uuid(),
    resourceType: ResourceBookingTypeSchema,
    title: z.string().min(1, "Title is required").max(255),
    description: z.string().optional(),
    startTime: z.string().datetime(),
    endTime: z.string().datetime(),
    subcontractorId: z.string().uuid().optional(),
  })
  .refine((data) => new Date(data.endTime) > new Date(data.startTime), {
    message: "End time must be after start time",
    path: ["endTime"],
  });

export type CreateResourceBookingInput = z.infer<
  typeof CreateResourceBookingSchema
>;

export const UpdateResourceBookingSchema = z.object({
  resourceType: ResourceBookingTypeSchema.optional(),
  title: z.string().min(1).max(255).optional(),
  description: z.string().nullable().optional(),
  startTime: z.string().datetime().optional(),
  endTime: z.string().datetime().optional(),
  status: ResourceBookingStatusSchema.optional(),
  subcontractorId: z.string().uuid().nullable().optional(),
});

export type UpdateResourceBookingInput = z.infer<
  typeof UpdateResourceBookingSchema
>;
