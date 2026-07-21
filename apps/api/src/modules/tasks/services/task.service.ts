import { prisma } from "@pillar/database";
import { notifyUsers } from "@/common/integrations/notifications.js";

export const createTask = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  title: string;
  description?: string;
  parentId?: string;
  priority?: string;
  startDate?: string;
  dueDate?: string;
  assignedTo?: string;
  subcontractorId?: string;
}) => {
  const { tenantId, userId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  // Auto-Assignment Engine
  if (!body.subcontractorId && !body.assignedTo) {
    const titleLower = body.title.toLowerCase();
    const descLower = (body.description || "").toLowerCase();

    // Fetch available subcontractors for this tenant
    const availableSubs = await prisma.subcontractor.findMany({
      where: { tenantId },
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

  const task = await prisma.task.create({
    data: {
      ...body,
      tenantId,
      startDate: body.startDate ? new Date(body.startDate) : undefined,
      dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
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
    where: { id, tenantId },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const updateData: Record<string, unknown> = { ...data };
  if (typeof data.startDate === "string")
    updateData.startDate = new Date(data.startDate);
  if (typeof data.dueDate === "string")
    updateData.dueDate = new Date(data.dueDate);
  if (data.status === "completed") updateData.completedAt = new Date();

  const task = await prisma.task.update({
    where: { id },
    data: updateData,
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
  const result = await prisma.task.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const completeTask = async (id: string, tenantId: string) => {
  const result = await prisma.task.updateMany({
    where: { id, tenantId },
    data: { status: "completed", completedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const task = await prisma.task.findFirst({
    where: { id, tenantId },
  });

  return { data: task };
};

export const bulkCreateTasks = async (
  tenantId: string,
  projectId: string,
  tasks: Record<string, unknown>[],
) => {
  const data = tasks.map((t) => ({
    tenantId,
    projectId,
    title: String(t.title || ""),
    description: t.description ? String(t.description) : null,
    priority: t.priority ? String(t.priority) : "medium",
    status: t.status ? String(t.status) : "todo",
    startDate: t.startDate ? new Date(t.startDate as string) : undefined,
    dueDate: t.dueDate ? new Date(t.dueDate as string) : undefined,
  }));
  return prisma.task.createMany({
    data,
    skipDuplicates: true,
  });
};
