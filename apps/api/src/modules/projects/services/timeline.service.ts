import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import {
  detectDependencyCycle,
  generateTimelineData,
  extractCriticalPath,
  type CriticalTaskInput,
} from "@/modules/projects/domain/timeline.rules.js";
import {
  calculateCPM,
  calculateScheduleFloat,
} from "@/modules/tasks/domain/cpm.engine.js";
import {
  buildPaginationMeta,
  findActiveProject,
  normalizePagination,
} from "@/modules/projects/services/projects.util.js";

export const getTimelineData = async (
  projectId: string,
  tenantId: string,
  options?: {
    page?: number;
    limit?: number;
    includeCompleted?: boolean;
    status?: string;
  },
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true, name: true, startDate: true, estimatedEnd: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const { page, limit, skip } = normalizePagination(options, { limit: 50 });

  const where: Prisma.TaskWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(options?.status
      ? { status: options.status }
      : options?.includeCompleted === false
        ? { status: { not: "completed" } }
        : {}),
  };

  const [tasks, total] = await Promise.all([
    prisma.task.findMany({
      where,
      select: {
        id: true,
        parentId: true,
        title: true,
        status: true,
        startDate: true,
        dueDate: true,
        estimatedHours: true,
        progressPercent: true,
        dependsOn: true,
        color: true,
        assignee: { select: { id: true, name: true } },
        subcontractor: { select: { id: true, companyName: true } },
        subtasks: { select: { id: true }, where: { deletedAt: null } },
      },
      orderBy: [{ sortOrder: "asc" }, { startDate: "asc" }],
      skip,
      take: limit,
    }),
    prisma.task.count({ where }),
  ]);

  const cpmFloatMap = calculateScheduleFloat(
    tasks.map((t) => ({
      id: t.id,
      title: t.title,
      startDate: t.startDate,
      dueDate: t.dueDate,
      estimatedHours: t.estimatedHours,
      dependsOn: Array.isArray(t.dependsOn) ? (t.dependsOn as string[]) : [],
    })),
  );

  const formattedTasks = tasks.map((t) => {
    const floatInfo = cpmFloatMap.get(t.id);
    return {
      id: t.id,
      parentId: t.parentId,
      title: t.title,
      status: t.status,
      startDate: t.startDate,
      dueDate: t.dueDate,
      progressPercent: t.progressPercent,
      dependsOn: Array.isArray(t.dependsOn) ? (t.dependsOn as string[]) : [],
      color: t.color,
      assigneeName: t.assignee?.name || null,
      subcontractorName: t.subcontractor?.companyName || null,
      hasChildren: t.subtasks.length > 0,
      estimatedHours: t.estimatedHours,
      isCritical: floatInfo?.isCritical ?? false,
      totalFloatDays: floatInfo?.totalFloatDays ?? 0,
      freeFloatDays: floatInfo?.freeFloatDays ?? 0,
    };
  });

  return {
    data: {
      ...generateTimelineData(project, formattedTasks),
      meta: buildPaginationMeta(page, limit, total),
    },
  };
};

export const getTaskById = async (taskId: string, tenantId: string) => {
  const task = await prisma.task.findFirst({
    where: { id: taskId, tenantId, deletedAt: null },
    select: { id: true, projectId: true },
  });

  if (!task) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: task };
};

export const updateTaskDates = async (params: {
  taskId: string;
  tenantId: string;
  startDate?: string;
  dueDate?: string;
}) => {
  const { taskId, tenantId, startDate, dueDate } = params;

  if (!startDate && !dueDate) {
    return {
      error: "INVALID_INPUT" as const,
      message: "Provide startDate or dueDate",
    };
  }

  const existing = await prisma.task.findFirst({
    where: { id: taskId, tenantId, deletedAt: null },
    select: { id: true, startDate: true, dueDate: true },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  const effectiveStart = startDate ? new Date(startDate) : existing.startDate;
  const effectiveDue = dueDate ? new Date(dueDate) : existing.dueDate;

  if (
    effectiveStart &&
    effectiveDue &&
    effectiveDue.getTime() < effectiveStart.getTime()
  ) {
    return {
      error: "INVALID_INPUT" as const,
      message: "Due date cannot be earlier than start date",
    };
  }

  const result = await prisma.task.updateMany({
    where: { id: taskId, tenantId, deletedAt: null },
    data: {
      ...(startDate && { startDate: new Date(startDate) }),
      ...(dueDate && { dueDate: new Date(dueDate) }),
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.task.findFirst({
    where: { id: taskId, tenantId, deletedAt: null },
  });

  return { data: updated };
};

export const updateTaskDependencies = async (params: {
  taskId: string;
  tenantId: string;
  dependsOn: string[];
}) => {
  const { taskId, tenantId, dependsOn } = params;

  if (!Array.isArray(dependsOn)) {
    return { error: "INVALID_INPUT" as const };
  }

  const uniqueDependsOn = Array.from(new Set(dependsOn));

  const task = await prisma.task.findFirst({
    where: { id: taskId, tenantId, deletedAt: null },
    select: { id: true, projectId: true },
  });

  if (!task) {
    return { error: "NOT_FOUND" as const };
  }

  if (uniqueDependsOn.includes(taskId)) {
    return {
      error: "CIRCULAR_DEPENDENCY" as const,
      message: "Task cannot depend on itself",
    };
  }

  if (uniqueDependsOn.length > 0) {
    const existing = await prisma.task.findMany({
      where: {
        id: { in: uniqueDependsOn },
        projectId: task.projectId,
        tenantId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (existing.length !== uniqueDependsOn.length) {
      return { error: "INVALID_DEPENDENCIES" as const };
    }

    const projectTasks = await prisma.task.findMany({
      where: {
        projectId: task.projectId,
        tenantId,
        deletedAt: null,
      },
      select: { id: true, dependsOn: true },
    });

    const graphTasks = projectTasks.map((t) => ({
      id: t.id,
      dependsOn: Array.isArray(t.dependsOn) ? (t.dependsOn as string[]) : [],
    }));

    if (detectDependencyCycle(graphTasks, taskId, uniqueDependsOn)) {
      return {
        error: "CIRCULAR_DEPENDENCY" as const,
        message: "Dependency assignment creates a cycle",
      };
    }
  }

  const result = await prisma.task.updateMany({
    where: { id: taskId, tenantId, deletedAt: null },
    data: { dependsOn: uniqueDependsOn },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.task.findFirst({
    where: { id: taskId, tenantId, deletedAt: null },
  });

  return { data: updated };
};

export const updateTaskProgress = async (params: {
  taskId: string;
  tenantId: string;
  progress: number;
}) => {
  const { taskId, tenantId, progress } = params;

  if (
    typeof progress !== "number" ||
    !Number.isFinite(progress) ||
    progress < 0 ||
    progress > 100
  ) {
    return { error: "INVALID_INPUT" as const };
  }

  const updateData: Prisma.TaskUpdateManyMutationInput = {
    progressPercent: progress,
  };

  if (progress === 100) {
    updateData.status = "completed";
    updateData.completedAt = new Date();
  } else if (progress > 0) {
    updateData.status = "in_progress";
    updateData.completedAt = null;
  } else {
    updateData.status = "pending";
    updateData.completedAt = null;
  }

  const result = await prisma.task.updateMany({
    where: { id: taskId, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.task.findFirst({
    where: { id: taskId, tenantId, deletedAt: null },
  });

  return { data: updated };
};

export const getCriticalPath = async (
  projectId: string,
  tenantId: string,
  options?: {
    includeCompleted?: boolean;
  },
) => {
  const project = await findActiveProject(projectId, tenantId);
  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  // Fetch all non-deleted project tasks to construct the full topological dependency graph
  const tasks = await prisma.task.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
    },
    select: {
      id: true,
      title: true,
      startDate: true,
      dueDate: true,
      estimatedHours: true,
      dependsOn: true,
      status: true,
      sortOrder: true,
    },
    orderBy: [{ sortOrder: "asc" }, { startDate: "asc" }, { dueDate: "asc" }],
  });

  const formattedTasks: CriticalTaskInput[] = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    startDate: t.startDate,
    dueDate: t.dueDate,
    estimatedHours: t.estimatedHours,
    dependsOn: Array.isArray(t.dependsOn) ? (t.dependsOn as string[]) : [],
    status: t.status,
  }));

  const cpmAnalysis = calculateCPM(formattedTasks);
  let criticalPath = extractCriticalPath(formattedTasks);

  if (options?.includeCompleted === false) {
    criticalPath = criticalPath.filter((t) => t.status !== "completed");
  }

  return {
    data: {
      criticalPath,
      criticalPathTaskIds:
        options?.includeCompleted === false
          ? criticalPath.map((t) => t.id)
          : cpmAnalysis.criticalPathTaskIds,
      totalDurationDays: cpmAnalysis.totalDurationDays,
      projectStartDate: cpmAnalysis.projectStartDate ?? null,
      projectFinishDate: cpmAnalysis.projectFinishDate ?? null,
      hasCycle: cpmAnalysis.hasCycle ?? false,
    },
  };
};

export const getOverdueTasks = async (projectId: string, tenantId: string) => {
  const project = await findActiveProject(projectId, tenantId);
  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const now = new Date();

  const overdue = await prisma.task.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      status: { not: "completed" },
      dueDate: { lt: now },
    },
    select: {
      id: true,
      title: true,
      dueDate: true,
      status: true,
      assignee: { select: { name: true } },
    },
    orderBy: { dueDate: "asc" },
    take: 50,
  });

  return {
    data: overdue.map((t) => ({
      ...t,
      daysOverdue: Math.ceil(
        (now.getTime() - new Date(t.dueDate!).getTime()) /
          (1000 * 60 * 60 * 24),
      ),
    })),
  };
};
