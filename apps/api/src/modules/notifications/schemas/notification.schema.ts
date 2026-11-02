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

/**
 * Query schema for listing notifications with pagination and status/priority filters.
 */
export const notificationListQuerySchema = z.object({
  status: z.enum(["all", "unread", "read"]).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
export const listQuerySchema = notificationListQuerySchema;

/**
 * Body schema for updating notification preferences.
 */
export const notificationPreferenceSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  digestFrequency: z.enum(["immediate", "daily", "weekly", "none"]).optional(),
  notifyTaskAssigned: z.boolean().optional(),
  notifyRfiAssigned: z.boolean().optional(),
  notifyRfiResponse: z.boolean().optional(),
  notifyProjectUpdates: z.boolean().optional(),
});
export type NotificationPreference = z.infer<
  typeof notificationPreferenceSchema
>;
export const preferenceSchema = notificationPreferenceSchema;
