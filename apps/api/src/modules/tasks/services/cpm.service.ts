import { prisma } from "@pillar/database";
import type {
  CreateScheduleBaselineInput,
  ScheduleBaselineDiff,
  ScheduleBaselineTaskSnapshot,
} from "@pillar/shared";
import { calculateCPM } from "@/modules/tasks/domain/cpm.engine.js";

export const getProjectCPM = async (projectId: string, tenantId: string) => {
  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId, deletedAt: null },
    orderBy: { sortOrder: "asc" },
  });

  const analysis = calculateCPM(tasks);

  return { data: analysis };
};

export const captureScheduleBaseline = async (
  projectId: string,
  tenantId: string,
  userId: string,
  data: CreateScheduleBaselineInput,
) => {
  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId, deletedAt: null },
    orderBy: { sortOrder: "asc" },
  });

  const snapshot: ScheduleBaselineTaskSnapshot[] = tasks.map((t) => ({
    taskId: t.id,
    title: t.title,
    startDate: t.startDate ? t.startDate.toISOString() : null,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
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
) => {
  const baselines = await prisma.scheduleBaseline.findMany({
    where: { projectId, tenantId, deletedAt: null },
    orderBy: { createdAt: "desc" },
  });

  return { data: baselines };
};

export const compareScheduleBaseline = async (
  projectId: string,
  tenantId: string,
  baselineId: string,
) => {
  const baseline = await prisma.scheduleBaseline.findFirst({
    where: { id: baselineId, projectId, tenantId, deletedAt: null },
  });

  if (!baseline) {
    return { error: "NOT_FOUND" };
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
      currentStartDate: ct.startDate ? ct.startDate.toISOString() : null,
      startVarianceDays,
      baselineDueDate: baseTask?.dueDate || null,
      currentDueDate: ct.dueDate ? ct.dueDate.toISOString() : null,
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
