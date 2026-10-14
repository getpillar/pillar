import { z } from "zod";
import { paginationQuerySchema } from "@/common/schemas/common.schema.js";

export const topicEnum = z.enum([
  "fall_protection",
  "scaffolding",
  "trenching",
  "electrical_safety",
  "ppe",
  "heat_illness",
  "cold_stress",
  "crane_safety",
  "confined_space",
  "fire_prevention",
  "housekeeping",
  "ladder_safety",
  "hand_tool_safety",
  "power_tool_safety",
  "hazard_communication",
  "lockout_tagout",
  "silica_exposure",
  "noise_exposure",
  "back_injury_prevention",
  "struck_by_hazards",
  "caught_in_between",
  "custom",
]);

export const toolBoxTalkStatusEnum = z.enum([
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
]);

export const createTalkSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1),
  topic: topicEnum,
  content: z.string().min(1),
  durationMins: z.number().int().min(1).max(120).optional(),
  scheduledDate: z.string(),
  scheduledTime: z.string().optional(),
  location: z.string().optional(),
  conductedBy: z.string().uuid().optional(),
  conductorName: z.string().optional(),
  notes: z.string().optional(),
});

export const updateTalkSchema = createTalkSchema
  .partial()
  .omit({ projectId: true });

export const addAttendeeSchema = z.object({
  workerId: z.string().uuid().optional(),
  attendeeName: z.string().min(1),
  company: z.string().optional(),
  trade: z.string().optional(),
  signatureData: z.string().optional(),
  acknowledged: z.boolean().optional(),
});

export const bulkAttendeeSchema = z.object({
  attendees: z.array(addAttendeeSchema).min(1).max(200),
});

export const listToolBoxTalksQuerySchema = paginationQuerySchema.extend({
  status: toolBoxTalkStatusEnum.optional(),
  topic: topicEnum.optional(),
});

export const attendeeIdParamSchema = z.object({
  id: z.string().uuid("Invalid talk ID"),
  attendeeId: z.string().uuid("Invalid attendee ID"),
});

export const templateTopicParamSchema = z.object({
  templateTopic: topicEnum,
});

export const createTalkFromTemplateSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  scheduledDate: z.string().min(1, "Scheduled date is required"),
  scheduledTime: z.string().optional(),
  location: z.string().optional(),
});

export type CreateTalkSchema = z.infer<typeof createTalkSchema>;
export type UpdateTalkSchema = z.infer<typeof updateTalkSchema>;
export type AddAttendeeSchema = z.infer<typeof addAttendeeSchema>;
export type BulkAttendeeSchema = z.infer<typeof bulkAttendeeSchema>;
export type ListToolBoxTalksQuery = z.infer<typeof listToolBoxTalksQuerySchema>;
export type TemplateTopicParamSchema = z.infer<typeof templateTopicParamSchema>;
export type CreateTalkFromTemplateSchema = z.infer<
  typeof createTalkFromTemplateSchema
>;
