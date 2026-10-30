import { z } from "zod";

/**
 * Worker skill route parameter validation schema for compound /:id/skills/:skillId.
 */
export const workerSkillParamsSchema = z.object({
  id: z.string().uuid("Invalid worker ID"),
  skillId: z.string().uuid("Invalid skill ID"),
});
export type WorkerSkillParams = z.infer<typeof workerSkillParamsSchema>;

/**
 * Shift route parameter validation schema for /workers/:workerId.
 */
export const workerIdParamSchema = z.object({
  workerId: z.string().uuid("Invalid worker ID"),
});
export type WorkerIdParam = z.infer<typeof workerIdParamSchema>;

/**
 * Timecard route parameter validation schema for /clock-out/:entryId.
 */
export const entryIdParamSchema = z.object({
  entryId: z.string().uuid("Invalid entry ID"),
});
export type EntryIdParam = z.infer<typeof entryIdParamSchema>;
