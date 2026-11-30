import {
  ACTION_ITEM_PRIORITIES,
  ACTION_ITEM_STATUSES,
  MEETING_STATUSES,
  MEETING_TYPES,
  PROJECT_MEMBER_ROLES,
  PROJECT_STATUSES,
  PROJECT_TYPES,
  PROJECT_UNARCHIVE_STATUSES,
} from "@pillar/shared";
import { z } from "zod";
import {
  listQuerySchema,
  paginationQuerySchema,
} from "@/common/schemas/common.schema.js";

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

const isValidCalendarDate = (value: string): boolean => {
  const match = DATE_ONLY_REGEX.exec(value);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    );
  }
  return !Number.isNaN(Date.parse(value));
};

const toUtcTimestamp = (value: string): number =>
  DATE_ONLY_REGEX.test(value)
    ? Date.parse(`${value}T00:00:00.000Z`)
    : Date.parse(value);

const booleanQuerySchema = z.preprocess((val) => {
  if (val === "true" || val === true) return true;
  if (val === "false" || val === false) return false;
  return val;
}, z.boolean());

export const projectDateSchema = z
  .string()
  .trim()
  .datetime({ offset: true })
  .or(
    z
      .string()
      .trim()
      .regex(
        DATE_ONLY_REGEX,
        "Invalid date format (expected YYYY-MM-DD or ISO-8601 datetime)",
      ),
  )
  .refine(isValidCalendarDate, { message: "Invalid calendar date" });

// Core Project Schemas

const baseProjectObjectSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(255),
  description: z.string().trim().max(5000).optional(),
  projectType: z.enum(PROJECT_TYPES).optional(),
  address: z.string().trim().max(500).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(20).optional(),
  country: z.string().trim().max(100).optional(),
  timezone: z.string().trim().max(50).optional(),
  startDate: projectDateSchema.optional(),
  estimatedEnd: projectDateSchema.optional(),
  budget: z.number().finite().nonnegative().max(999_999_999_999.99).optional(),
  currency: z.string().trim().min(3).max(3).optional(),
});

const validateProjectDateRange = (
  data: { startDate?: string; estimatedEnd?: string },
  ctx: z.RefinementCtx,
) => {
  if (
    data.startDate &&
    data.estimatedEnd &&
    toUtcTimestamp(data.estimatedEnd) < toUtcTimestamp(data.startDate)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["estimatedEnd"],
      message: "Estimated end date cannot be earlier than start date",
    });
  }
};

export const createProjectSchema = baseProjectObjectSchema.superRefine(
  validateProjectDateRange,
);

export const updateProjectSchema = baseProjectObjectSchema
  .partial()
  .extend({
    status: z.enum(PROJECT_STATUSES).optional(),
    actualEnd: projectDateSchema.optional(),
  })
  .superRefine(validateProjectDateRange);

export const projectListQuerySchema = listQuerySchema.extend({
  status: z.enum(PROJECT_STATUSES).optional(),
  includeArchived: z
    .preprocess((val) => {
      if (val === "true" || val === true) return true;
      if (val === "false" || val === false) return false;
      return undefined;
    }, z.boolean().optional())
    .optional(),
});

export const unarchiveProjectSchema = z.object({
  status: z.enum(PROJECT_UNARCHIVE_STATUSES).optional(),
});

export const bulkImportProjectsSchema = z
  .array(createProjectSchema)
  .min(1, "At least one project is required")
  .max(100, "Cannot import more than 100 projects at once");

export type CreateProjectDTO = z.infer<typeof createProjectSchema>;
export type UpdateProjectDTO = z.infer<typeof updateProjectSchema>;
export type ProjectListQueryDTO = z.infer<typeof projectListQuerySchema>;
export type UnarchiveProjectDTO = z.infer<typeof unarchiveProjectSchema>;
export type BulkImportProjectsDTO = z.infer<typeof bulkImportProjectsSchema>;

// Activity Schemas

export const activityEntityParamSchema = z.object({
  entityType: z.string().trim().min(1, "Entity type is required").max(100),
  entityId: z.string().uuid("Invalid entity ID"),
});
export type ActivityEntityParam = z.infer<typeof activityEntityParamSchema>;

export const projectActivityQuerySchema = paginationQuerySchema.extend({
  entityType: z.string().trim().max(100).optional(),
  action: z.string().trim().max(100).optional(),
});
export type ProjectActivityQueryDTO = z.infer<
  typeof projectActivityQuerySchema
>;

export const recentActivityQuerySchema = paginationQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type RecentActivityQueryDTO = z.infer<typeof recentActivityQuerySchema>;

export const entityActivityQuerySchema = paginationQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type EntityActivityQueryDTO = z.infer<typeof entityActivityQuerySchema>;

export const activityStatsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(7),
});
export type ActivityStatsQueryDTO = z.infer<typeof activityStatsQuerySchema>;

// Directory & Member Schemas

export const DIRECTORY_FILTER_TYPES = [
  "all",
  "project_contact",
  "subcontractor",
  "team_member",
] as const;

export const projectDirectoryQuerySchema = paginationQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  type: z.enum(DIRECTORY_FILTER_TYPES).optional(),
  search: z.string().trim().max(200).optional(),
});
export type ProjectDirectoryQueryDTO = z.infer<
  typeof projectDirectoryQuerySchema
>;

export const projectMemberListQuerySchema = paginationQuerySchema;
export type ProjectMemberListQueryDTO = z.infer<
  typeof projectMemberListQuerySchema
>;

export const projectMemberParamSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  userId: z.string().uuid("Invalid user ID"),
});
export type ProjectMemberParam = z.infer<typeof projectMemberParamSchema>;

export const addProjectMemberSchema = z.object({
  userId: z.string().uuid("Invalid user ID"),
  role: z.enum(PROJECT_MEMBER_ROLES).default("member"),
});
export type AddProjectMemberDTO = z.infer<typeof addProjectMemberSchema>;

export const createProjectContactSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  name: z.string().trim().min(1, "Contact name is required").max(255),
  company: z.string().trim().max(255).optional().nullable(),
  role: z.string().trim().min(1, "Role is required").max(100),
  email: z.preprocess(
    (val) => (val === "" ? null : val),
    z.string().trim().email("Invalid email").max(255).optional().nullable(),
  ),
  phone: z.string().trim().max(50).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(5000).optional().nullable(),
  isPrimary: z.boolean().default(false),
});
export type CreateProjectContactDTO = z.infer<
  typeof createProjectContactSchema
>;

export const updateProjectContactSchema = createProjectContactSchema
  .omit({ projectId: true })
  .partial();
export type UpdateProjectContactDTO = z.infer<
  typeof updateProjectContactSchema
>;

// Meeting Minutes & Action Item Schemas

export const meetingListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(MEETING_STATUSES).optional(),
  meetingType: z.enum(MEETING_TYPES).optional(),
  search: z.string().trim().max(200).optional(),
});
export type MeetingListQueryDTO = z.infer<typeof meetingListQuerySchema>;

export const meetingActionParamSchema = z.object({
  id: z.string().uuid("Invalid meeting ID"),
  actionId: z.string().uuid("Invalid action item ID"),
});
export type MeetingActionParam = z.infer<typeof meetingActionParamSchema>;

export const meetingAttendeeSchema = z.object({
  name: z.string().trim().min(1, "Attendee name is required").max(255),
  company: z.string().trim().max(255).optional(),
  role: z.string().trim().max(100).optional(),
  email: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().trim().email("Invalid attendee email").max(255).optional(),
  ),
  isPresent: z.boolean().default(true),
});
export type MeetingAttendeeDTO = z.infer<typeof meetingAttendeeSchema>;

export const createMeetingSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  title: z.string().trim().min(1, "Meeting title is required").max(255),
  meetingType: z.enum(MEETING_TYPES),
  date: projectDateSchema,
  startTime: z.string().trim().max(20).optional(),
  endTime: z.string().trim().max(20).optional(),
  location: z.string().trim().max(255).optional(),
  attendees: z.array(meetingAttendeeSchema).max(200).optional(),
  agenda: z.string().trim().max(20_000).optional(),
  notes: z.string().trim().max(20_000).optional(),
  status: z.enum(MEETING_STATUSES).default("draft"),
});
export type CreateMeetingDTO = z.infer<typeof createMeetingSchema>;

export const updateMeetingSchema = createMeetingSchema
  .omit({ projectId: true })
  .partial();
export type UpdateMeetingDTO = z.infer<typeof updateMeetingSchema>;

export const createActionItemSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, "Action item description is required")
    .max(5000),
  assignedTo: z.string().uuid("Invalid assignee user ID").optional(),
  assigneeName: z.string().trim().max(255).optional(),
  dueDate: projectDateSchema.optional(),
  status: z.enum(ACTION_ITEM_STATUSES).default("open"),
  priority: z.enum(ACTION_ITEM_PRIORITIES).default("medium"),
  notes: z.string().trim().max(5000).optional(),
});
export type CreateActionItemDTO = z.infer<typeof createActionItemSchema>;

export const updateActionItemSchema = createActionItemSchema.partial();
export type UpdateActionItemDTO = z.infer<typeof updateActionItemSchema>;

// Project Updates Schemas

export const PROJECT_UPDATE_AUDIENCES = ["internal", "client"] as const;

export const createProjectUpdateSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters")
    .max(255),
  body: z
    .string()
    .trim()
    .min(3, "Body must be at least 3 characters")
    .max(20_000),
  audience: z.enum(PROJECT_UPDATE_AUDIENCES).optional(),
});
export type CreateProjectUpdateDTO = z.infer<typeof createProjectUpdateSchema>;

export const projectUpdatesQuerySchema = paginationQuerySchema.extend({
  audience: z.enum(PROJECT_UPDATE_AUDIENCES).optional(),
});
export type ProjectUpdatesQueryDTO = z.infer<typeof projectUpdatesQuerySchema>;

// Timeline Schemas

export const taskIdParamSchema = z.object({
  taskId: z.string().uuid("Invalid task ID"),
});
export type TaskIdParam = z.infer<typeof taskIdParamSchema>;

export const timelineQuerySchema = paginationQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  includeCompleted: booleanQuerySchema.optional(),
  status: z.string().trim().max(50).optional(),
});
export type TimelineQueryDTO = z.infer<typeof timelineQuerySchema>;

export const criticalPathQuerySchema = z.object({
  includeCompleted: booleanQuerySchema.optional(),
});
export type CriticalPathQueryDTO = z.infer<typeof criticalPathQuerySchema>;

export const updateTaskDatesSchema = z
  .object({
    startDate: projectDateSchema.optional(),
    dueDate: projectDateSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.startDate === undefined && data.dueDate === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide startDate or dueDate",
      });
      return;
    }

    if (
      data.startDate &&
      data.dueDate &&
      toUtcTimestamp(data.dueDate) < toUtcTimestamp(data.startDate)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dueDate"],
        message: "Due date cannot be earlier than start date",
      });
    }
  });
export type UpdateTaskDatesDTO = z.infer<typeof updateTaskDatesSchema>;

export const updateTaskDependenciesSchema = z.object({
  dependsOn: z.array(z.string().uuid("Invalid dependency task ID")).max(100),
});
export type UpdateTaskDependenciesDTO = z.infer<
  typeof updateTaskDependenciesSchema
>;

export const updateTaskProgressSchema = z.object({
  progress: z
    .number({ required_error: "Progress is required" })
    .finite()
    .min(0, "Progress must be at least 0")
    .max(100, "Progress cannot exceed 100"),
});
export type UpdateTaskProgressDTO = z.infer<typeof updateTaskProgressSchema>;
