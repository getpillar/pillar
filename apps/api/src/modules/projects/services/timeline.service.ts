import { prisma } from "@pillar/database";
import {
  generateTimelineData,
  extractCriticalPath,
} from "@/modules/projects/domain/timeline.rules.js";

export const getTimelineData = async (projectId: string, tenantId: string) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
    select: { id: true, name: true, startDate: true, estimatedEnd: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId },
    select: {
      id: true,
      parentId: true,
      title: true,
      status: true,
      startDate: true,
      dueDate: true,
      progressPercent: true,
      dependsOn: true,
      color: true,
      assignee: { select: { id: true, name: true } },
      subcontractor: { select: { id: true, companyName: true } },
      subtasks: { select: { id: true }, where: { deletedAt: null } },
    },
    orderBy: [{ sortOrder: "asc" }, { startDate: "asc" }],
    take: 50,
  });

  const formattedTasks = tasks.map((t) => ({
    id: t.id,
    parentId: t.parentId,
    title: t.title,
    status: t.status,
    startDate: t.startDate,
    dueDate: t.dueDate,
    progressPercent: t.progressPercent,
    dependsOn: t.dependsOn as string[],
    color: t.color,
    assigneeName: t.assignee?.name || null,
    subcontractorName: t.subcontractor?.companyName || null,
    hasChildren: t.subtasks.length > 0,
  }));

  return {
    data: generateTimelineData(project, formattedTasks),
  };
};

export const updateTaskDates = async (params: {
  taskId: string;
  tenantId: string;
  startDate?: string;
  dueDate?: string;
}) => {
  const { taskId, tenantId, startDate, dueDate } = params;

  if (!startDate && !dueDate) {
    return { error: "INVALID_INPUT" };
  }

  const result = await prisma.task.updateMany({
    where: { id: taskId, tenantId },
    data: {
      ...(startDate && { startDate: new Date(startDate) }),
      ...(dueDate && { dueDate: new Date(dueDate) }),
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.task.findFirst({
    where: { id: taskId, tenantId },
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
    return { error: "INVALID_INPUT" };
  }

  if (dependsOn.length > 0) {
    const existing = await prisma.task.findMany({
      where: { id: { in: dependsOn }, tenantId },
      select: { id: true },
    });

    if (existing.length !== dependsOn.length) {
      return { error: "INVALID_DEPENDENCIES" };
    }

    if (dependsOn.includes(taskId)) {
      return { error: "CIRCULAR_DEPENDENCY" };
    }
  }

  const result = await prisma.task.updateMany({
    where: { id: taskId, tenantId },
    data: { dependsOn },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.task.findFirst({
    where: { id: taskId, tenantId },
  });

  return { data: updated };
};

export const updateTaskProgress = async (params: {
  taskId: string;
  tenantId: string;
  progress: number;
}) => {
  const { taskId, tenantId, progress } = params;

  if (typeof progress !== "number" || progress < 0 || progress > 100) {
    return { error: "INVALID_INPUT" };
  }

  const updateData: Record<string, unknown> = { progressPercent: progress };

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
    where: { id: taskId, tenantId },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.task.findFirst({
    where: { id: taskId, tenantId },
  });

  return { data: updated };
};

export const getCriticalPath = async (projectId: string, tenantId: string) => {
  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId, status: { not: "completed" } },
    select: {
      id: true,
      title: true,
      dueDate: true,
      dependsOn: true,
      status: true,
    },
    orderBy: { dueDate: "asc" },
    take: 50,
  });

  const formattedTasks = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    dueDate: t.dueDate,
    dependsOn: t.dependsOn as string[],
    status: t.status,
  }));

  return {
    data: {
      criticalPath: extractCriticalPath(formattedTasks),
    },
  };
};

export const getOverdueTasks = async (projectId: string, tenantId: string) => {
  const now = new Date();

  const overdue = await prisma.task.findMany({
    where: {
      projectId,
      tenantId,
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
