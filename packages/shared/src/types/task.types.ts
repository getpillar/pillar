import { z } from "zod";

// ==========================================
// 1. Canonical Constants & Enums
// ==========================================

export const TASK_STATUSES = [
  "pending",
  "in_progress",
  "completed",
  "blocked",
] as const;
export const TaskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TaskStatusInputSchema = z
  .enum(["pending", "in_progress", "completed", "blocked", "todo"])
  .transform((val) => (val === "todo" ? ("pending" as const) : val));
export type TaskStatusInput = z.infer<typeof TaskStatusInputSchema>;

export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const TaskPrioritySchema = z.enum(TASK_PRIORITIES);
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_SORT_FIELDS = [
  "sortOrder",
  "startDate",
  "dueDate",
  "createdAt",
  "title",
  "priority",
  "status",
] as const;
export const TaskSortFieldSchema = z.enum(TASK_SORT_FIELDS);
export type TaskSortField = (typeof TASK_SORT_FIELDS)[number];

// ==========================================
// 2. Route Parameter Schemas
// ==========================================

export const TaskIdParamSchema = z.object({
  id: z.string().uuid("Invalid task ID"),
});
export type TaskIdParam = z.infer<typeof TaskIdParamSchema>;
export const taskIdParamSchema = TaskIdParamSchema;

export const TaskProjectIdParamSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
});
export type TaskProjectIdParam = z.infer<typeof TaskProjectIdParamSchema>;
export const taskProjectIdParamSchema = TaskProjectIdParamSchema;

export const TaskDelaySimulationParamsSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  taskId: z.string().uuid("Invalid task ID"),
});
export type TaskDelaySimulationParams = z.infer<
  typeof TaskDelaySimulationParamsSchema
>;
export const taskDelaySimulationParamsSchema = TaskDelaySimulationParamsSchema;

export const TaskDelaySimulationBodySchema = z.object({
  additionalDays: z.coerce
    .number()
    .min(0, "Additional days must be non-negative"),
});
export type TaskDelaySimulationBody = z.infer<
  typeof TaskDelaySimulationBodySchema
>;
export const taskDelaySimulationBodySchema = TaskDelaySimulationBodySchema;

export const BaselineParamsSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  baselineId: z.string().uuid("Invalid baseline ID"),
});
export type BaselineParams = z.infer<typeof BaselineParamsSchema>;
export const baselineParamsSchema = BaselineParamsSchema;

// ==========================================
// 3. Query Schemas
// ==========================================

export const TaskQuerySchema = z.object({
  status: TaskStatusInputSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  assignedTo: z.string().uuid("Invalid user ID").optional(),
  subcontractorId: z.string().uuid("Invalid subcontractor ID").optional(),
  parentId: z.string().uuid("Invalid parent task ID").optional(),
  search: z.string().max(255).optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50).optional(),
  sortBy: TaskSortFieldSchema.default("sortOrder").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("asc").optional(),
});
export type TaskQuery = z.infer<typeof TaskQuerySchema>;
export const taskQuerySchema = TaskQuerySchema;

// ==========================================
// 4. Entity Schemas
// ==========================================

export const taskSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  projectId: z.string().uuid(),
  parentId: z.string().uuid().nullable().optional(),
  title: z.string().min(1).max(255),
  description: z.string().nullable().optional(),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  startDate: z.coerce.date().nullable().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  completedAt: z.coerce.date().nullable().optional(),
  estimatedHours: z.number().nullable().optional(),
  actualHours: z.number().nullable().optional(),
  assignedTo: z.string().uuid().nullable().optional(),
  subcontractorId: z.string().uuid().nullable().optional(),
  sortOrder: z.number().int().default(0),
  dependsOn: z.array(z.string().uuid()).default([]),
  progressPercent: z.number().int().min(0).max(100).default(0),
  color: z.string().nullable().optional(),
  wbsNumber: z.string().nullable().optional(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable().optional(),
});

export type Task = z.infer<typeof taskSchema>;
export const TaskSchema = taskSchema;

// ==========================================
// 5. Create & Update Schemas
// ==========================================

export const createTaskSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  title: z
    .string()
    .min(1, "Task title is required")
    .max(255, "Task title too long"),
  description: z.string().max(2000, "Description too long").optional(),
  parentId: z.string().uuid("Invalid parent task ID").optional(),
  priority: TaskPrioritySchema.optional(),
  status: TaskStatusInputSchema.optional(),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
  assignedTo: z.string().uuid("Invalid assignee user ID").optional(),
  subcontractorId: z.string().uuid("Invalid subcontractor ID").optional(),
  dependsOn: z.array(z.string().uuid("Invalid dependency task ID")).optional(),
  progressPercent: z
    .number()
    .int()
    .min(0, "Progress cannot be negative")
    .max(100, "Progress cannot exceed 100")
    .optional(),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Color must be a valid 6-character hex code")
    .optional(),
  estimatedHours: z
    .number()
    .min(0, "Estimated hours cannot be negative")
    .max(10000, "Estimated hours cannot exceed 10,000")
    .optional(),
  actualHours: z
    .number()
    .min(0, "Actual hours cannot be negative")
    .max(10000, "Actual hours cannot exceed 10,000")
    .optional(),
  wbsNumber: z.string().max(50, "WBS number too long").optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export const CreateTaskSchema = createTaskSchema;

export const updateTaskSchema = createTaskSchema
  .partial()
  .omit({ projectId: true })
  .extend({
    status: TaskStatusInputSchema.optional(),
  });

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export const UpdateTaskSchema = updateTaskSchema;

export const bulkCreateTaskSchema = z
  .array(createTaskSchema)
  .min(1, "At least one task required")
  .max(500, "Maximum 500 tasks per bulk import");

export type BulkCreateTaskInput = z.infer<typeof bulkCreateTaskSchema>;
export const BulkCreateTaskSchema = bulkCreateTaskSchema;

export const updateTaskProgressSchema = z.object({
  progressPercent: z
    .number()
    .int()
    .min(0, "Progress cannot be negative")
    .max(100, "Progress cannot exceed 100"),
});

export type UpdateTaskProgressInput = z.infer<typeof updateTaskProgressSchema>;
export const UpdateTaskProgressSchema = updateTaskProgressSchema;

export const updateTaskDependenciesSchema = z.object({
  dependsOn: z.array(z.string().uuid("Invalid task dependency ID")),
});

export type UpdateTaskDependenciesInput = z.infer<
  typeof updateTaskDependenciesSchema
>;
export const UpdateTaskDependenciesSchema = updateTaskDependenciesSchema;

// ==========================================
// 6. Baselines & CPM Schemas
// ==========================================

export const createScheduleBaselineSchema = z.object({
  name: z
    .string()
    .min(1, "Baseline name is required")
    .max(255, "Baseline name too long"),
  description: z.string().max(2000, "Description too long").optional(),
});

export type CreateScheduleBaselineInput = z.infer<
  typeof createScheduleBaselineSchema
>;
export const CreateScheduleBaselineSchema = createScheduleBaselineSchema;

export const scheduleBaselineSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  projectId: z.string().uuid(),
  name: z.string().min(1).max(255),
  description: z.string().nullable().optional(),
  capturedBy: z.string().nullable().optional(),
  snapshotData: z.array(z.record(z.unknown())),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable().optional(),
});

export type ScheduleBaseline = z.infer<typeof scheduleBaselineSchema>;
export const ScheduleBaselineSchema = scheduleBaselineSchema;

export interface CpmTaskMetrics {
  taskId: string;
  title: string;
  durationDays: number;
  earlyStartDays: number;
  earlyFinishDays: number;
  lateStartDays: number;
  lateFinishDays: number;
  totalFloatDays: number;
  freeFloatDays: number;
  isCritical: boolean;
  earlyStartDate?: string | null;
  earlyFinishDate?: string | null;
  lateStartDate?: string | null;
  lateFinishDate?: string | null;
}

export interface CpmAnalysisResult {
  totalDurationDays: number;
  projectStartDate?: string | null;
  projectFinishDate?: string | null;
  criticalPathTaskIds: string[];
  tasks: CpmTaskMetrics[];
  hasCycle?: boolean;
}

export interface CpmDelaySimulationResult {
  originalDurationDays: number;
  newDurationDays: number;
  projectSlipDays: number;
  isCriticalBefore: boolean;
  isCriticalAfter: boolean;
  affectedCriticalTaskIds: string[];
}

export interface ScheduleBaselineTaskSnapshot {
  taskId: string;
  title: string;
  startDate?: string | null;
  dueDate?: string | null;
  estimatedHours?: number | null;
  progressPercent: number;
}

export interface ScheduleBaselineDiff {
  baselineId: string;
  baselineName: string;
  capturedAt: string;
  totalTasks: number;
  delayedTasksCount: number;
  acceleratedTasksCount: number;
  unchangedTasksCount: number;
  taskVariances: Array<{
    taskId: string;
    title: string;
    baselineStartDate?: string | null;
    currentStartDate?: string | null;
    startVarianceDays: number;
    baselineDueDate?: string | null;
    currentDueDate?: string | null;
    finishVarianceDays: number;
    status: "delayed" | "accelerated" | "on_schedule";
  }>;
}

// ==========================================
// 7. Pagination & Envelope Types
// ==========================================

export interface TaskPaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedTasksResponse {
  data: Task[];
  pagination: TaskPaginationMeta;
}
