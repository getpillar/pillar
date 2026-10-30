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

/**
 * Query schema for date-filtered shift endpoints.
 */
export const shiftDateQuerySchema = z.object({
  startDate: z
    .string()
    .datetime()
    .or(
      z
        .string()
        .regex(
          /^\d{4}-\d{2}-\d{2}$/,
          "Invalid start date format (expected YYYY-MM-DD or ISO datetime)",
        ),
    )
    .optional(),
  endDate: z
    .string()
    .datetime()
    .or(
      z
        .string()
        .regex(
          /^\d{4}-\d{2}-\d{2}$/,
          "Invalid end date format (expected YYYY-MM-DD or ISO datetime)",
        ),
    )
    .optional(),
});
export type ShiftDateQuery = z.infer<typeof shiftDateQuerySchema>;

/**
 * Query schema for labor availability endpoint.
 */
export const availabilityQuerySchema = z.object({
  date: z
    .string({ required_error: "date is required" })
    .min(1, "date is required")
    .datetime()
    .or(
      z
        .string()
        .regex(
          /^\d{4}-\d{2}-\d{2}$/,
          "Invalid date format (expected YYYY-MM-DD or ISO datetime)",
        ),
    ),
  trade: z.string().optional(),
});
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;

/**
 * Query schema for weekly timecard summary endpoint.
 */
export const weeklySummaryQuerySchema = z.object({
  projectId: z.string().uuid("Invalid project ID").optional(),
});
export type WeeklySummaryQuery = z.infer<typeof weeklySummaryQuerySchema>;
