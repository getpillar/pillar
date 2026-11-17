import { prisma } from "@pillar/database";
import type { ScheduleBaseline } from "@pillar/database";
import type {
  CpmAnalysisResult,
  CpmDelaySimulationResult,
  CpmTaskMetrics,
  CreateScheduleBaselineInput,
  ScheduleBaselineDiff,
  ScheduleBaselineTaskSnapshot,
} from "@pillar/shared";
import {
  calculateCPM,
  calculateScheduleFloat,
} from "@/modules/tasks/domain/cpm.engine.js";

export { calculateCPM, calculateScheduleFloat };

export const getProjectCPM = async (
  projectId: string,
  tenantId: string,
): Promise<
  { data: CpmAnalysisResult } | { error: "NOT_FOUND"; resource: string }
> => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND", resource: "Project" };
  }

  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId, deletedAt: null },
    orderBy: { sortOrder: "asc" },
  });

  const analysis = calculateCPM(tasks);

  return { data: analysis };
};

/**
 * Checks whether a specific task is on the project critical path.
 * Used by submittal lead-time sentinels, weather delay adjusters, and risk analysis.
 */
export const isTaskOnCriticalPath = async (
  projectId: string,
  tenantId: string,
  taskId: string,
): Promise<boolean> => {
  const result = await getProjectCPM(projectId, tenantId);
  if ("error" in result) {
    return false;
  }
  return result.data.criticalPathTaskIds.includes(taskId);
};

/**
 * Retrieves only the critical path tasks and overall project duration.
 */
export const getProjectCriticalPath = async (
  projectId: string,
  tenantId: string,
): Promise<
  | {
      data: {
        criticalPathTaskIds: string[];
        totalDurationDays: number;
        criticalTasks: CpmTaskMetrics[];
        projectStartDate: string | null;
        projectFinishDate: string | null;
      };
    }
  | { error: "NOT_FOUND"; resource: string }
> => {
  const result = await getProjectCPM(projectId, tenantId);
  if ("error" in result) {
    return result;
  }
  const { data } = result;
  const criticalTasks = data.tasks.filter((t) => t.isCritical);
  return {
    data: {
      criticalPathTaskIds: data.criticalPathTaskIds,
      totalDurationDays: data.totalDurationDays,
      criticalTasks,
      projectStartDate: data.projectStartDate || null,
      projectFinishDate: data.projectFinishDate || null,
    },
  };
};

/**
 * Simulates a schedule slip or duration extension on a task and evaluates cascading project impact.
 * Computes:
 * - Net project duration shift (slippage days)
 * - Whether the task was or became critical
 * - All tasks that now form the post-delay critical path
 */
export const simulateTaskDelay = async (
  projectId: string,
  tenantId: string,
  taskId: string,
  additionalDays: number,
): Promise<
  { data: CpmDelaySimulationResult } | { error: "NOT_FOUND"; resource: string }
> => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND", resource: "Project" };
  }

  const targetTask = await prisma.task.findFirst({
    where: { id: taskId, projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!targetTask) {
    return { error: "NOT_FOUND", resource: "Task" };
  }

  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId, deletedAt: null },
    orderBy: { sortOrder: "asc" },
  });

  const baselineAnalysis = calculateCPM(tasks);
  const wasCritical = baselineAnalysis.criticalPathTaskIds.includes(taskId);

  // Simulate duration change on the targeted task
  const simulatedTasks = tasks.map((t) => {
    if (t.id !== taskId) return t;

    // Calculate current effective duration in days
    let currentDays = 1;
    if (t.estimatedHours && t.estimatedHours > 0) {
      currentDays = Math.ceil(t.estimatedHours / 8);
    } else if (t.startDate && t.dueDate) {
      const s = new Date(t.startDate).getTime();
      const d = new Date(t.dueDate).getTime();
      const diff = Math.ceil((d - s) / (1000 * 60 * 60 * 24));
      currentDays = diff > 0 ? diff : 1;
    }

    const newDays = currentDays + Math.max(0, additionalDays);

    return {
      ...t,
      estimatedHours: newDays * 8,
    };
  });

  const simulatedAnalysis = calculateCPM(simulatedTasks);
  const isCriticalAfter =
    simulatedAnalysis.criticalPathTaskIds.includes(taskId);
  const projectSlipDays = Math.max(
    0,
    simulatedAnalysis.totalDurationDays - baselineAnalysis.totalDurationDays,
  );

  return {
    data: {
      originalDurationDays: baselineAnalysis.totalDurationDays,
      newDurationDays: simulatedAnalysis.totalDurationDays,
      projectSlipDays,
      isCriticalBefore: wasCritical,
      isCriticalAfter,
      affectedCriticalTaskIds: simulatedAnalysis.criticalPathTaskIds,
    },
  };
};

export const captureScheduleBaseline = async (
  projectId: string,
  tenantId: string,
  userId: string,
  data: CreateScheduleBaselineInput,
): Promise<
  { data: ScheduleBaseline } | { error: "NOT_FOUND"; resource: string }
> => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND", resource: "Project" };
  }

  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId, deletedAt: null },
    orderBy: { sortOrder: "asc" },
  });

  const snapshot: ScheduleBaselineTaskSnapshot[] = tasks.map((t) => ({
    taskId: t.id,
    title: t.title,
    startDate: t.startDate
      ? t.startDate instanceof Date
        ? t.startDate.toISOString()
        : new Date(t.startDate).toISOString()
      : null,
    dueDate: t.dueDate
      ? t.dueDate instanceof Date
        ? t.dueDate.toISOString()
        : new Date(t.dueDate).toISOString()
      : null,
    estimatedHours: t.estimatedHours,
    progressPercent: t.progressPercent,
  }));

  const baseline = await prisma.scheduleBaseline.create({
    data: {
      tenantId,
      projectId,
      name: data.name,
      description: data.description || null,
      capturedBy: userId,
      snapshotData: snapshot as unknown as object,
    },
  });

  return { data: baseline };
};

export const getScheduleBaselines = async (
  projectId: string,
  tenantId: string,
): Promise<
  { data: ScheduleBaseline[] } | { error: "NOT_FOUND"; resource: string }
> => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND", resource: "Project" };
  }

  const baselines = await prisma.scheduleBaseline.findMany({
    where: { projectId, tenantId, deletedAt: null },
    orderBy: { createdAt: "desc" },
  });

  return { data: baselines };
};

export const getScheduleBaselineById = async (
  projectId: string,
  tenantId: string,
  baselineId: string,
): Promise<
  { data: ScheduleBaseline } | { error: "NOT_FOUND"; resource: string }
> => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND", resource: "Project" };
  }

  const baseline = await prisma.scheduleBaseline.findFirst({
    where: { id: baselineId, projectId, tenantId, deletedAt: null },
  });

  if (!baseline) {
    return { error: "NOT_FOUND", resource: "Schedule baseline" };
  }

  return { data: baseline };
};

export const deleteScheduleBaseline = async (
  projectId: string,
  tenantId: string,
  baselineId: string,
): Promise<{ success: true } | { error: "NOT_FOUND"; resource: string }> => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND", resource: "Project" };
  }

  const baseline = await prisma.scheduleBaseline.findFirst({
    where: { id: baselineId, projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!baseline) {
    return { error: "NOT_FOUND", resource: "Schedule baseline" };
  }

  await prisma.scheduleBaseline.update({
    where: { id: baseline.id },
    data: { deletedAt: new Date() },
  });

  return { success: true };
};

export const compareScheduleBaseline = async (
  projectId: string,
  tenantId: string,
  baselineId: string,
): Promise<
  { data: ScheduleBaselineDiff } | { error: "NOT_FOUND"; resource: string }
> => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND", resource: "Project" };
  }

  const baseline = await prisma.scheduleBaseline.findFirst({
    where: { id: baselineId, projectId, tenantId, deletedAt: null },
  });

  if (!baseline) {
    return { error: "NOT_FOUND", resource: "Schedule baseline" };
  }

  const currentTasks = await prisma.task.findMany({
    where: { projectId, tenantId, deletedAt: null },
  });

  const snapshotTasks =
    (baseline.snapshotData as unknown as ScheduleBaselineTaskSnapshot[]) || [];
  const snapshotMap = new Map<string, ScheduleBaselineTaskSnapshot>();
  for (const st of snapshotTasks) {
    snapshotMap.set(st.taskId, st);
  }

  let delayedCount = 0;
  let acceleratedCount = 0;
  let unchangedCount = 0;

  const taskVariances = currentTasks.map((ct) => {
    const baseTask = snapshotMap.get(ct.id);

    let startVarianceDays = 0;
    let finishVarianceDays = 0;

    if (baseTask?.startDate && ct.startDate) {
      const bDate = new Date(baseTask.startDate).getTime();
      const cDate = new Date(ct.startDate).getTime();
      startVarianceDays = Math.round((cDate - bDate) / (1000 * 60 * 60 * 24));
    }

    if (baseTask?.dueDate && ct.dueDate) {
      const bDate = new Date(baseTask.dueDate).getTime();
      const cDate = new Date(ct.dueDate).getTime();
      finishVarianceDays = Math.round((cDate - bDate) / (1000 * 60 * 60 * 24));
    }

    let status: "delayed" | "accelerated" | "on_schedule" = "on_schedule";
    if (finishVarianceDays > 0) {
      status = "delayed";
      delayedCount++;
    } else if (finishVarianceDays < 0) {
      status = "accelerated";
      acceleratedCount++;
    } else {
      unchangedCount++;
    }

    return {
      taskId: ct.id,
      title: ct.title,
      baselineStartDate: baseTask?.startDate || null,
      currentStartDate: ct.startDate
        ? ct.startDate instanceof Date
          ? ct.startDate.toISOString()
          : new Date(ct.startDate).toISOString()
        : null,
      startVarianceDays,
      baselineDueDate: baseTask?.dueDate || null,
      currentDueDate: ct.dueDate
        ? ct.dueDate instanceof Date
          ? ct.dueDate.toISOString()
          : new Date(ct.dueDate).toISOString()
        : null,
      finishVarianceDays,
      status,
    };
  });

  const diff: ScheduleBaselineDiff = {
    baselineId: baseline.id,
    baselineName: baseline.name,
    capturedAt: baseline.createdAt.toISOString(),
    totalTasks: currentTasks.length,
    delayedTasksCount: delayedCount,
    acceleratedTasksCount: acceleratedCount,
    unchangedTasksCount: unchangedCount,
    taskVariances,
  };

  return { data: diff };
};
