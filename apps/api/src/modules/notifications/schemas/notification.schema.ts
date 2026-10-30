import { z } from "zod";

/**
 * Route parameter validation schema for endpoints expecting :userId (Point 5.2).
 */
export const userIdParamSchema = z.object({
  userId: z.string().uuid("Invalid user ID"),
});
export type UserIdParam = z.infer<typeof userIdParamSchema>;
