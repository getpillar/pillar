import { prisma } from "@pillar/database";
import { notifyUsers } from "@/common/integrations/notifications.js";

export const getProjectTasks = async (projectId: string, tenantId: string) => {
  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId, deletedAt: null },
    include: {
      assignee: { select: { id: true, name: true, avatarUrl: true } },
      subcontractor: { select: { id: true, companyName: true, trade: true } },
      subtasks: {
        select: { id: true, title: true, status: true, progressPercent: true },
        where: { deletedAt: null },
      },
    },
    orderBy: [{ sortOrder: "asc" }, { startDate: "asc" }],
  });

  return { data: tasks };
};

export const createTask = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  title: string;
  description?: string;
  parentId?: string;
  priority?: string;
  status?: string;
  startDate?: string;
  dueDate?: string;
  assignedTo?: string;
  subcontractorId?: string;
  dependsOn?: string[];
  progressPercent?: number;
  color?: string;
  estimatedHours?: number;
  actualHours?: number;
  wbsNumber?: string;
}) => {
  const { tenantId, userId, ...body } = params;

  // 1. Validate project exists in the caller's tenant
  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const, resource: "Project" };
  }

  // 2. Validate assignee belongs to the caller's tenant
  if (body.assignedTo) {
    const membership = await prisma.tenantMembership.findFirst({
      where: { userId: body.assignedTo, tenantId },
    });
    if (!membership) {
      return {
        error: "NOT_FOUND" as const,
        resource: "Assignee user not found in tenant",
      };
    }
  }

  // 3. Validate subcontractor belongs to the caller's tenant
  if (body.subcontractorId) {
    const sub = await prisma.subcontractor.findFirst({
      where: { id: body.subcontractorId, tenantId, deletedAt: null },
    });
    if (!sub) {
      return {
        error: "NOT_FOUND" as const,
        resource: "Subcontractor not found in tenant",
      };
    }
  }

  // 4. Validate parent task belongs to the same project and tenant
  if (body.parentId) {
    const parentTask = await prisma.task.findFirst({
      where: {
        id: body.parentId,
        projectId: body.projectId,
        tenantId,
        deletedAt: null,
      },
    });
    if (!parentTask) {
      return {
        error: "NOT_FOUND" as const,
        resource: "Parent task not found in project",
      };
    }
  }

  // Auto-Assignment Engine
  if (!body.subcontractorId && !body.assignedTo) {
    const titleLower = body.title.toLowerCase();
    const descLower = (body.description || "").toLowerCase();

    // Fetch available subcontractors for this tenant
    const availableSubs = await prisma.subcontractor.findMany({
      where: { tenantId, deletedAt: null, isActive: true },
      select: { id: true, trade: true, rating: true, onTimePercent: true },
    });

    const matchedSubs = availableSubs.filter((sub) => {
      if (!sub.trade) return false;
      const tradeLower = sub.trade.toLowerCase();
      return titleLower.includes(tradeLower) || descLower.includes(tradeLower);
    });

    if (matchedSubs.length > 0) {
      // Sort by performance (rating * onTimePercent)
      matchedSubs.sort((a, b) => {
        const scoreA = (Number(a.rating) || 0) * (Number(a.onTimePercent) || 0);
        const scoreB = (Number(b.rating) || 0) * (Number(b.onTimePercent) || 0);
        return scoreB - scoreA;
      });

      // Auto-assign to the best matched subcontractor
      const bestMatch = matchedSubs[0];
      if (bestMatch) {
        body.subcontractorId = bestMatch.id;
      }
    }
  }

  const initialProgress = body.progressPercent ?? 0;
  let initialStatus = body.status || "pending";
  let completedAt: Date | undefined;

  if (initialProgress === 100 || initialStatus === "completed") {
    initialStatus = "completed";
    completedAt = new Date();
  } else if (initialProgress > 0 && initialStatus === "pending") {
    initialStatus = "in_progress";
  }

  const task = await prisma.task.create({
    data: {
      ...body,
      tenantId,
      status: initialStatus,
      progressPercent: initialProgress,
      completedAt,
      startDate: body.startDate ? new Date(body.startDate) : undefined,
      dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
    },
    include: {
      assignee: { select: { id: true, name: true, avatarUrl: true } },
      subcontractor: { select: { id: true, companyName: true } },
    },
  });

  if (task.assignedTo) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: [task.assignedTo],
      type: "task_assigned",
      title: `Task assigned: ${task.title}`,
      message: `You were assigned to "${task.title}".`,
      link: `/projects/${task.projectId}`,
      preferenceKey: "notifyTaskAssigned",
    });
  }

  return { data: task };
};

export const updateTask = async (
  id: string,
  tenantId: string,
  userId: string,
  data: Record<string, unknown>,
) => {
  const existing = await prisma.task.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const, resource: "Task" };
  }

  // 1. Validate assignee belongs to tenant if updated
  if (data.assignedTo !== undefined && data.assignedTo !== null) {
    const membership = await prisma.tenantMembership.findFirst({
      where: { userId: data.assignedTo as string, tenantId },
    });
    if (!membership) {
      return {
        error: "NOT_FOUND" as const,
        resource: "Assignee user not found in tenant",
      };
    }
  }

  // 2. Validate subcontractor belongs to tenant if updated
  if (data.subcontractorId !== undefined && data.subcontractorId !== null) {
    const sub = await prisma.subcontractor.findFirst({
      where: { id: data.subcontractorId as string, tenantId, deletedAt: null },
    });
    if (!sub) {
      return {
        error: "NOT_FOUND" as const,
        resource: "Subcontractor not found in tenant",
      };
    }
  }

  // 3. Validate parentId belongs to same project and tenant, and prevent circular ancestry
  if (data.parentId !== undefined && data.parentId !== null) {
    const parentId = data.parentId as string;
    if (parentId === id) {
      return {
        error: "BAD_REQUEST" as const,
        message: "Task cannot be its own parent",
      };
    }

    const parentTask = await prisma.task.findFirst({
      where: {
        id: parentId,
        projectId: existing.projectId,
        tenantId,
        deletedAt: null,
      },
    });
    if (!parentTask) {
      return {
        error: "NOT_FOUND" as const,
        resource: "Parent task not found in project",
      };
    }

    // Circular parent hierarchy detection
    let currentAncestorId: string | null = parentTask.parentId;
    const visited = new Set<string>([id, parentId]);
    while (currentAncestorId) {
      if (currentAncestorId === id) {
        return {
          error: "BAD_REQUEST" as const,
          message: "Circular parent hierarchy detected",
        };
      }
      if (visited.has(currentAncestorId)) {
        break;
      }
      visited.add(currentAncestorId);
      const ancestor = await prisma.task.findFirst({
        where: { id: currentAncestorId, tenantId, deletedAt: null },
        select: { parentId: true },
      });
      currentAncestorId = ancestor?.parentId || null;
    }
  }

  const updateData: Record<string, unknown> = { ...data };
  if (typeof data.startDate === "string")
    updateData.startDate = new Date(data.startDate);
  if (typeof data.dueDate === "string")
    updateData.dueDate = new Date(data.dueDate);

  if (typeof data.progressPercent === "number") {
    const p = Math.max(0, Math.min(100, data.progressPercent));
    updateData.progressPercent = p;

    if (p === 100) {
      updateData.status = "completed";
      updateData.completedAt = new Date();
    } else if (
      p > 0 &&
      (existing.status === "pending" || data.status === "pending")
    ) {
      updateData.status = "in_progress";
    }
  }

  if (data.status === "completed") {
    updateData.progressPercent = 100;
    updateData.completedAt = new Date();
  }

  const task = await prisma.task.update({
    where: { id: existing.id },
    data: updateData,
    include: {
      assignee: { select: { id: true, name: true, avatarUrl: true } },
      subcontractor: { select: { id: true, companyName: true } },
    },
  });

  if (data.assignedTo && data.assignedTo !== existing.assignedTo) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: [data.assignedTo as string],
      type: "task_assigned",
      title: `Task assigned: ${task.title}`,
      message: `You were assigned to "${task.title}".`,
      link: `/projects/${task.projectId}`,
      preferenceKey: "notifyTaskAssigned",
    });
  }

  return { data: task };
};

export const deleteTask = async (id: string, tenantId: string) => {
  const result = await prisma.task.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const, resource: "Task" };
  }

  return { data: true };
};

export const completeTask = async (id: string, tenantId: string) => {
  const result = await prisma.task.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: {
      status: "completed",
      progressPercent: 100,
      completedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const, resource: "Task" };
  }

  const task = await prisma.task.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  return { data: task };
};

export const bulkCreateTasks = async (
  tenantId: string,
  projectId: string,
  tasks: Record<string, unknown>[],
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const, resource: "Project", count: 0 };
  }

  const data = tasks.map((t) => ({
    tenantId,
    projectId,
    title: String(t.title || ""),
    description: t.description ? String(t.description) : null,
    priority: t.priority ? String(t.priority) : "medium",
    status: t.status ? String(t.status) : "pending",
    progressPercent:
      typeof t.progressPercent === "number" ? t.progressPercent : 0,
    startDate: t.startDate ? new Date(t.startDate as string) : undefined,
    dueDate: t.dueDate ? new Date(t.dueDate as string) : undefined,
  }));

  const result = await prisma.task.createMany({
    data,
    skipDuplicates: true,
  });

  return { count: result.count };
};
