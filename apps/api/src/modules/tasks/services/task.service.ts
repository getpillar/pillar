import { prisma } from "@pillar/database";
import { Role, type TaskQuery } from "@pillar/shared";
import { notifyUsers } from "@/common/integrations/notifications.js";
import { validateNoCyclesRule } from "@/modules/tasks/domain/dependency.rules.js";
import { dependencyService } from "@/modules/tasks/services/dependency.service.js";

export const getProjectTasks = async (
  projectId: string,
  tenantId: string,
  options?: TaskQuery,
) => {
  // 1. Verify project exists in the caller's tenant
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const, resource: "Project" };
  }

  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(200, Math.max(1, options?.limit ?? 50));
  const skip = (page - 1) * limit;

  const where = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(options?.status && { status: options.status }),
    ...(options?.priority && { priority: options.priority }),
    ...(options?.assignedTo && { assignedTo: options.assignedTo }),
    ...(options?.subcontractorId && {
      subcontractorId: options.subcontractorId,
    }),
    ...(options?.parentId && { parentId: options.parentId }),
    ...(options?.search && {
      OR: [
        { title: { contains: options.search, mode: "insensitive" as const } },
        {
          description: {
            contains: options.search,
            mode: "insensitive" as const,
          },
        },
      ],
    }),
  };

  const sortBy = options?.sortBy || "sortOrder";
  const sortOrder = options?.sortOrder || "asc";
  const orderBy: Array<Record<string, "asc" | "desc">> = [
    { [sortBy]: sortOrder },
  ];
  if (sortBy !== "startDate") {
    orderBy.push({ startDate: "asc" });
  }

  const [tasks, total] = await Promise.all([
    prisma.task.findMany({
      where,
      skip,
      take: limit,
      include: {
        assignee: { select: { id: true, name: true, avatarUrl: true } },
        subcontractor: {
          select: { id: true, companyName: true, trade: true },
        },
        parent: { select: { id: true, title: true, status: true } },
        subtasks: {
          select: {
            id: true,
            title: true,
            status: true,
            progressPercent: true,
          },
          where: { deletedAt: null },
        },
      },
      orderBy,
    }),
    prisma.task.count({ where }),
  ]);

  const totalPages = Math.ceil(total / limit);
  const pagination = {
    page,
    limit,
    total,
    totalPages: totalPages === 0 ? 1 : totalPages,
  };

  return {
    data: tasks,
    items: tasks,
    pagination,
    meta: pagination,
  };
};

export const getTaskById = async (id: string, tenantId: string) => {
  const task = await prisma.task.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      assignee: { select: { id: true, name: true, avatarUrl: true } },
      subcontractor: { select: { id: true, companyName: true, trade: true } },
      parent: { select: { id: true, title: true, status: true } },
      subtasks: {
        where: { deletedAt: null },
        select: {
          id: true,
          title: true,
          status: true,
          progressPercent: true,
          startDate: true,
          dueDate: true,
          assignedTo: true,
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!task) {
    return { error: "NOT_FOUND" as const, resource: "Task" };
  }

  return { data: task };
};

/**
 * Validates dependencies for a task:
 * 1. Ensures no self-dependency
 * 2. Ensures all dependency task IDs exist in the same project and tenant
 * 3. Ensures adding these dependencies does not create a cycle
 */
export const validateTaskDependencies = async (
  tenantId: string,
  projectId: string,
  taskId: string | undefined,
  dependsOn: string[],
): Promise<
  | { valid: true }
  | { valid: false; error: "BAD_REQUEST" | "NOT_FOUND"; message: string }
> => {
  if (!dependsOn || dependsOn.length === 0) {
    return { valid: true };
  }

  // 1. Self-dependency check
  if (taskId && dependsOn.includes(taskId)) {
    return {
      valid: false,
      error: "BAD_REQUEST",
      message: "Task cannot depend on itself",
    };
  }

  // 2. Validate all dependency IDs exist in the same project and tenant
  const uniqueDepIds = Array.from(new Set(dependsOn));
  const existingDeps = await prisma.task.findMany({
    where: {
      id: { in: uniqueDepIds },
      tenantId,
      projectId,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (existingDeps.length !== uniqueDepIds.length) {
    const foundIds = new Set(existingDeps.map((d) => d.id));
    const missing = uniqueDepIds.filter((id) => !foundIds.has(id));
    return {
      valid: false,
      error: "NOT_FOUND",
      message: `Dependency task(s) not found in project: ${missing.join(", ")}`,
    };
  }

  // 3. Cycle Detection
  const projectTasks = await prisma.task.findMany({
    where: { tenantId, projectId, deletedAt: null },
    select: { id: true, dependsOn: true },
  });

  const targetId = taskId || "__new_task__";
  const tasksForCycleCheck = projectTasks.map((t) =>
    t.id === targetId ? { id: t.id, dependsOn: uniqueDepIds } : t,
  );
  if (!taskId) {
    tasksForCycleCheck.push({ id: targetId, dependsOn: uniqueDepIds });
  }

  try {
    for (const depId of uniqueDepIds) {
      validateNoCyclesRule(tasksForCycleCheck, targetId, depId);
    }
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Cyclic dependency detected";
    return {
      valid: false,
      error: "BAD_REQUEST",
      message,
    };
  }

  return { valid: true };
};

export const createTask = async (params: {
  tenantId: string;
  userId: string;
  userRole?: Role;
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
  const { tenantId, userId, userRole, ...body } = params;

  // 1. Validate project exists in the caller's tenant
  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId, deletedAt: null },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const, resource: "Project" };
  }

  // Defense-in-depth: Verify project-level membership for non-admin roles
  if (
    userRole &&
    userRole !== Role.Owner &&
    userRole !== Role.Admin &&
    project.createdBy !== userId
  ) {
    const membership = await prisma.projectMember.findFirst({
      where: {
        projectId: body.projectId,
        tenantId,
        userId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!membership) {
      return {
        error: "FORBIDDEN" as const,
        resource: "Project",
        message: "You do not have access to this project",
      };
    }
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

  // 5. Validate dependencies if specified
  if (body.dependsOn && body.dependsOn.length > 0) {
    const validation = await validateTaskDependencies(
      tenantId,
      body.projectId,
      undefined,
      body.dependsOn,
    );
    if (!validation.valid) {
      if (validation.error === "NOT_FOUND") {
        return { error: "NOT_FOUND" as const, resource: validation.message };
      }
      return { error: "BAD_REQUEST" as const, message: validation.message };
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
  let initialStatus =
    body.status === "todo" ? "pending" : body.status || "pending";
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

  // 4. Validate dependencies if updated
  if (data.dependsOn !== undefined && Array.isArray(data.dependsOn)) {
    const validation = await validateTaskDependencies(
      tenantId,
      existing.projectId,
      id,
      data.dependsOn as string[],
    );
    if (!validation.valid) {
      if (validation.error === "NOT_FOUND") {
        return { error: "NOT_FOUND" as const, resource: validation.message };
      }
      return { error: "BAD_REQUEST" as const, message: validation.message };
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

  // If dependencies were updated, cascade dates to downstream tasks
  if (data.dependsOn !== undefined) {
    try {
      await dependencyService.calculateCriticalPath(
        tenantId,
        existing.projectId,
      );
    } catch {
      // Non-blocking critical path date cascade
    }
  }

  return { data: task };
};

export const updateTaskDependencies = async (
  taskId: string,
  tenantId: string,
  _userId: string,
  dependsOn: string[],
) => {
  const task = await prisma.task.findFirst({
    where: { id: taskId, tenantId, deletedAt: null },
  });

  if (!task) {
    return { error: "NOT_FOUND" as const, resource: "Task" };
  }

  const validation = await validateTaskDependencies(
    tenantId,
    task.projectId,
    taskId,
    dependsOn,
  );

  if (!validation.valid) {
    if (validation.error === "NOT_FOUND") {
      return { error: "NOT_FOUND" as const, resource: validation.message };
    }
    return { error: "BAD_REQUEST" as const, message: validation.message };
  }

  const updatedTask = await prisma.task.update({
    where: { id: task.id },
    data: { dependsOn },
    include: {
      assignee: { select: { id: true, name: true, avatarUrl: true } },
      subcontractor: { select: { id: true, companyName: true } },
    },
  });

  try {
    await dependencyService.calculateCriticalPath(tenantId, task.projectId);
  } catch {
    // Non-blocking critical path date cascade
  }

  return { data: updatedTask };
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
    status:
      t.status === "todo" ? "pending" : t.status ? String(t.status) : "pending",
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
