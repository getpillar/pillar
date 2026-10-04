import { z } from "zod";

// Task Types
export type TaskStatus = "pending" | "in_progress" | "completed" | "blocked";
export type TaskPriority = "low" | "medium" | "high" | "urgent";

export const taskSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  projectId: z.string().uuid(),
  parentId: z.string().uuid().nullable().optional(),
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  status: z.enum(["pending", "in_progress", "completed", "blocked"]),
  priority: z.enum(["low", "medium", "high", "urgent"]),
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
});

export type Task = z.infer<typeof taskSchema>;

export const createTaskSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().optional(),
  parentId: z.string().uuid().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
  assignedTo: z.string().uuid().optional(),
  subcontractorId: z.string().uuid().optional(),
  dependsOn: z.array(z.string().uuid()).optional(),
  progressPercent: z.number().int().min(0).max(100).optional(),
  color: z.string().optional(),
  estimatedHours: z.number().optional(),
  actualHours: z.number().optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = createTaskSchema
  .partial()
  .omit({ projectId: true })
  .extend({
    status: z
      .enum(["pending", "in_progress", "completed", "blocked"])
      .optional(),
  });

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const updateTaskProgressSchema = z.object({
  progressPercent: z.number().int().min(0).max(100),
});

export type UpdateTaskProgressInput = z.infer<typeof updateTaskProgressSchema>;

export const updateTaskDependenciesSchema = z.object({
  dependsOn: z.array(z.string().uuid()),
});

export type UpdateTaskDependenciesInput = z.infer<
  typeof updateTaskDependenciesSchema
>;

export const createScheduleBaselineSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
});

export type CreateScheduleBaselineInput = z.infer<
  typeof createScheduleBaselineSchema
>;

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
