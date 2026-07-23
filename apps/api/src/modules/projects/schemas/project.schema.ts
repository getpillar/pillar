import { z } from "zod";

export const createProjectSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  projectType: z
    .enum([
      "residential",
      "commercial",
      "renovation",
      "land_development",
      "mixed_use",
    ])
    .optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
  startDate: z.string().optional(),
  estimatedEnd: z.string().optional(),
  budget: z.number().optional(),
  currency: z.string().optional(),
});

export const updateProjectSchema = createProjectSchema.partial().extend({
  status: z
    .enum(["planning", "active", "on_hold", "completed", "cancelled"])
    .optional(),
});

export type CreateProjectDTO = z.infer<typeof createProjectSchema>;
export type UpdateProjectDTO = z.infer<typeof updateProjectSchema>;
