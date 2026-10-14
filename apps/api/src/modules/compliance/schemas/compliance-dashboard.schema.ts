import { z } from "zod";
import { paginationQuerySchema } from "@/common/schemas/common.schema.js";

export const listComplianceAlertsQuerySchema = paginationQuerySchema.extend({
  entityType: z.string().optional(),
  severity: z.string().optional(),
  status: z.string().optional(),
  projectId: z.string().uuid().optional(),
});

export type ListComplianceAlertsQuery = z.infer<
  typeof listComplianceAlertsQuerySchema
>;
