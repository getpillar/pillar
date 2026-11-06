import { z } from "zod";

/**
 * Route parameter validation schema for endpoints expecting :userId.
 */
export const userIdParamSchema = z.object({
  userId: z.string().uuid("Invalid user ID"),
});
export type UserIdParam = z.infer<typeof userIdParamSchema>;

/**
 * Query schema for SSE notification stream (/stream) with optional pagination limit.
 */
export const streamQuerySchema = z.object({
  ticket: z.string().min(1).max(128).optional(),
  lastEventId: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50).optional(),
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
 * Body schema for replacing all notification preferences (PUT).
 * Full replacement semantics require all configurable preference fields.
 */
export const replaceNotificationPreferenceSchema = z.object({
  inAppEnabled: z.boolean({ required_error: "inAppEnabled is required" }),
  emailEnabled: z.boolean({ required_error: "emailEnabled is required" }),
  digestFrequency: z.enum(["immediate", "daily", "weekly", "none"], {
    required_error: "digestFrequency is required",
  }),
  notifyTaskAssigned: z.boolean({
    required_error: "notifyTaskAssigned is required",
  }),
  notifyRfiAssigned: z.boolean({
    required_error: "notifyRfiAssigned is required",
  }),
  notifyRfiResponse: z.boolean({
    required_error: "notifyRfiResponse is required",
  }),
  notifyProjectUpdates: z.boolean({
    required_error: "notifyProjectUpdates is required",
  }),
  notifyBudgetAlerts: z.boolean({
    required_error: "notifyBudgetAlerts is required",
  }),
  notifyDocumentApproval: z.boolean({
    required_error: "notifyDocumentApproval is required",
  }),
  notifyChangeOrder: z.boolean({
    required_error: "notifyChangeOrder is required",
  }),
  notifySafetyIncident: z.boolean({
    required_error: "notifySafetyIncident is required",
  }),
  notifyEquipmentStatus: z.boolean({
    required_error: "notifyEquipmentStatus is required",
  }),
  notifySubmittalWorkflow: z.boolean({
    required_error: "notifySubmittalWorkflow is required",
  }),
});
export type ReplaceNotificationPreference = z.infer<
  typeof replaceNotificationPreferenceSchema
>;
export const replacePreferenceSchema = replaceNotificationPreferenceSchema;

/**
 * Body schema for partially updating notification preferences (PATCH).
 * All fields are optional.
 */
export const patchNotificationPreferenceSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  digestFrequency: z.enum(["immediate", "daily", "weekly", "none"]).optional(),
  notifyTaskAssigned: z.boolean().optional(),
  notifyRfiAssigned: z.boolean().optional(),
  notifyRfiResponse: z.boolean().optional(),
  notifyProjectUpdates: z.boolean().optional(),
  notifyBudgetAlerts: z.boolean().optional(),
  notifyDocumentApproval: z.boolean().optional(),
  notifyChangeOrder: z.boolean().optional(),
  notifySafetyIncident: z.boolean().optional(),
  notifyEquipmentStatus: z.boolean().optional(),
  notifySubmittalWorkflow: z.boolean().optional(),
});
export type PatchNotificationPreference = z.infer<
  typeof patchNotificationPreferenceSchema
>;
export const patchPreferenceSchema = patchNotificationPreferenceSchema;
export const notificationPreferenceSchema = patchNotificationPreferenceSchema;
export const preferenceSchema = patchNotificationPreferenceSchema;
export type NotificationPreference = PatchNotificationPreference;
