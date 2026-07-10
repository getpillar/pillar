import { prisma } from "@pillar/database";

function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    pending: "#9CA3AF",
    in_progress: "#3B82F6",
    completed: "#10B981",
    blocked: "#EF4444",
    on_hold: "#F59E0B",
  };
  // eslint-disable-next-line security/detect-object-injection
  return colors[status] || "#6B7280";
}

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

  const ganttData = tasks.map((task) => {
    const start = task.startDate || project.startDate;
    const end = task.dueDate || project.estimatedEnd;

    return {
      id: task.id,
      parentId: task.parentId,
      name: task.title,
      start: start?.toISOString().split("T")[0] || null,
      end: end?.toISOString().split("T")[0] || null,
      progress: task.progressPercent,
      dependencies: task.dependsOn,
      color: task.color || getStatusColor(task.status),
      status: task.status,
      assignee: task.assignee?.name || task.subcontractor?.companyName || null,
      hasChildren: task.subtasks.length > 0,
    };
  });

  const allDates = tasks
    .flatMap((t) => [t.startDate, t.dueDate])
    .filter(Boolean)
    .map((d) => new Date(d!).getTime());

  const projectStart =
    allDates.length > 0 ? new Date(Math.min(...allDates)) : project.startDate;
  const projectEnd =
    allDates.length > 0
      ? new Date(Math.max(...allDates))
      : project.estimatedEnd;

  return {
    data: {
      project: {
        id: project.id,
        name: project.name,
        startDate: projectStart?.toISOString().split("T")[0],
        endDate: projectEnd?.toISOString().split("T")[0],
      },
      tasks: ganttData,
      summary: {
        totalTasks: tasks.length,
        completed: tasks.filter((t) => t.status === "completed").length,
        inProgress: tasks.filter((t) => t.status === "in_progress").length,
        pending: tasks.filter((t) => t.status === "pending").length,
        overdue: tasks.filter(
          (t) =>
            t.dueDate &&
            new Date(t.dueDate) < new Date() &&
            t.status !== "completed",
        ).length,
      },
    },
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
    where: { id: taskId },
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
    where: { id: taskId },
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
  }

  const result = await prisma.task.updateMany({
    where: { id: taskId, tenantId, status: { not: "completed" } },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.task.findFirst({
    where: { id: taskId },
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

  const criticalTasks = tasks
    .filter(
      (t) =>
        t.dependsOn.length > 0 ||
        tasks.some((other) => other.dependsOn.includes(t.id)),
    )
    .slice(0, 10);

  return {
    data: {
      criticalPath: criticalTasks.map((t) => ({
        id: t.id,
        title: t.title,
        dueDate: t.dueDate?.toISOString().split("T")[0],
        status: t.status,
        dependsOn: t.dependsOn,
      })),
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
