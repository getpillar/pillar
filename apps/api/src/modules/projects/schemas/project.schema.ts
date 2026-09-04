import { z } from "zod";

import { listQuerySchema } from "@/common/schemas/common.schema.js";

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
    .enum([
      "planning",
      "active",
      "on_hold",
      "completed",
      "cancelled",
      "archived",
    ])
    .optional(),
});

export const projectListQuerySchema = listQuerySchema.extend({
  includeArchived: z
    .preprocess((val) => {
      if (val === "true" || val === true) return true;
      if (val === "false" || val === false) return false;
      return undefined;
    }, z.boolean().optional())
    .optional(),
});

export const unarchiveProjectSchema = z.object({
  status: z.enum(["planning", "active", "on_hold"]).optional(),
});

export type CreateProjectDTO = z.infer<typeof createProjectSchema>;
export type UpdateProjectDTO = z.infer<typeof updateProjectSchema>;
export type ProjectListQueryDTO = z.infer<typeof projectListQuerySchema>;
export type UnarchiveProjectDTO = z.infer<typeof unarchiveProjectSchema>;
