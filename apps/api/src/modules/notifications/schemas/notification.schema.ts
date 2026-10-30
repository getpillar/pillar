import { z } from "zod";

/**
 * Route parameter validation schema for endpoints expecting :userId.
 */
export const userIdParamSchema = z.object({
  userId: z.string().uuid("Invalid user ID"),
});
export type UserIdParam = z.infer<typeof userIdParamSchema>;

/**
 * Query schema for SSE notification stream (/stream) .
 */
export const streamQuerySchema = z.object({
  ticket: z.string().min(1).max(128).optional(),
  lastEventId: z.string().optional(),
});
export type StreamQuery = z.infer<typeof streamQuerySchema>;
