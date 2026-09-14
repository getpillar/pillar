import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import type { UpdateProjectDTO } from "@/modules/projects/schemas/project.schema.js";
import { cacheService } from "@/plugins/cache.plugin.js";

export const getProjects = async (params: {
  tenantId: string;
  status?: string;
  search?: string;
  includeArchived?: boolean;
  page: number;
  limit: number;
}) => {
  const { tenantId, status, search, includeArchived, page, limit } = params;

  const cacheKey = cacheService.generateListCacheKey("projects", tenantId, {
    status,
    search,
    includeArchived,
    page,
    limit,
  });
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return cached;
  }

  const where: Prisma.ProjectWhereInput = {
    tenantId,
    deletedAt: null,
    ...(status
      ? { status }
      : !includeArchived
        ? { status: { not: "archived" } }
        : {}),
    ...(search && {
      name: { contains: search, mode: "insensitive" },
    }),
  };

  const [items, total] = await Promise.all([
    prisma.project.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.project.count({ where }),
  ]);

  const result = {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };

  await cacheService.set(cacheKey, result, 60);

  return result;
};

export const getProjectById = async (id: string, tenantId: string) => {
  const cacheKey = `project:${tenantId}:${id}`;
  const cachedProject = await cacheService.get(cacheKey);
  if (cachedProject) {
    return cachedProject as Record<string, unknown>;
  }

  const project = await prisma.project.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      tasks: {
        where: { parentId: null, deletedAt: null },
        orderBy: { sortOrder: "asc" },
        take: 50,
      },
      _count: { select: { tasks: true, documents: true, permits: true } },
    },
  });

  if (project) {
    await cacheService.set(cacheKey, project);
  }

  return project;
};

export const createProject = async (params: {
  tenantId: string;
  userId?: string;
  name: string;
  description?: string;
  projectType?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  startDate?: string;
  estimatedEnd?: string;
  budget?: number;
  currency?: string;
}) => {
  const { tenantId, userId, startDate, estimatedEnd, ...rest } = params;

  const project = await prisma.project.create({
    data: {
      ...rest,
      tenantId,
      createdBy: userId,
      startDate: startDate ? new Date(startDate) : undefined,
      estimatedEnd: estimatedEnd ? new Date(estimatedEnd) : undefined,
      ...(userId && {
        members: {
          create: {
            tenantId,
            userId,
            role: "lead",
          },
        },
      }),
    },
  });

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `projects:${tenantId}:list:*`,
  );

  return project;
};

export const updateProject = async (
  id: string,
  tenantId: string,
  data: UpdateProjectDTO,
) => {
  const existing = await prisma.project.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  const { startDate, estimatedEnd, ...rest } = data;

  const project = await prisma.project.update({
    where: { id },
    data: {
      ...rest,
      startDate: startDate ? new Date(startDate as string) : undefined,
      estimatedEnd: estimatedEnd ? new Date(estimatedEnd as string) : undefined,
    },
  });

  await cacheService.del(`project:${tenantId}:${id}`);
  await cacheService.del(`tenant:${tenantId}:project:${id}:dashboard`);
  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `projects:${tenantId}:list:*`,
  );

  return { data: project };
};

export const deleteProject = async (id: string, tenantId: string) => {
  const project = await prisma.project.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  // Safeguards: Check for active financial or contractual commitments
  const [approvedPayApps, activeRetainage, approvedChangeOrders] =
    await Promise.all([
      prisma.paymentApplication.count({
        where: {
          projectId: id,
          tenantId,
          deletedAt: null,
          status: { in: ["approved", "paid"] },
        },
      }),
      prisma.retainageRecord.count({
        where: {
          projectId: id,
          tenantId,
          deletedAt: null,
          balanceHeld: { gt: 0 },
        },
      }),
      prisma.changeOrder.count({
        where: {
          projectId: id,
          tenantId,
          deletedAt: null,
          status: "approved",
        },
      }),
    ]);

  if (approvedPayApps > 0 || activeRetainage > 0 || approvedChangeOrders > 0) {
    return {
      error: "ACTIVE_FINANCIAL_OBLIGATIONS" as const,
      message:
        "Cannot delete project with approved payment applications, active retainage balances, or approved change orders. Please archive or void them first.",
    };
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.project.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { deletedAt: now },
    });

    await Promise.all([
      tx.budgetItem.updateMany({
        where: { projectId: id, tenantId, deletedAt: null },
        data: { deletedAt: now },
      }),
      tx.expense.updateMany({
        where: { projectId: id, tenantId, deletedAt: null },
        data: { deletedAt: now },
      }),
      tx.task.updateMany({
        where: { projectId: id, tenantId, deletedAt: null },
        data: { deletedAt: now },
      }),
      tx.changeOrder.updateMany({
        where: { projectId: id, tenantId, deletedAt: null },
        data: { deletedAt: now },
      }),
      tx.paymentApplication.updateMany({
        where: { projectId: id, tenantId, deletedAt: null },
        data: { deletedAt: now },
      }),
      tx.retainageRecord.updateMany({
        where: { projectId: id, tenantId, deletedAt: null },
        data: { deletedAt: now },
      }),
      tx.rFI.updateMany({
        where: { projectId: id, tenantId, deletedAt: null },
        data: { deletedAt: now },
      }),
      tx.dailyReport.updateMany({
        where: { projectId: id, tenantId, deletedAt: null },
        data: { deletedAt: now },
      }),
      tx.permit.updateMany({
        where: { projectId: id, tenantId, deletedAt: null },
        data: { deletedAt: now },
      }),
    ]);
  });

  await cacheService.del(`project:${tenantId}:${id}`);
  await cacheService.del(`tenant:${tenantId}:project:${id}:dashboard`);
  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `projects:${tenantId}:list:*`,
  );

  return { data: true };
};

export const archiveProject = async (id: string, tenantId: string) => {
  const existing = await prisma.project.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (existing.status === "archived") {
    return { data: existing };
  }

  const project = await prisma.project.update({
    where: { id },
    data: { status: "archived" },
  });

  await cacheService.del(`project:${tenantId}:${id}`);
  await cacheService.del(`tenant:${tenantId}:project:${id}:dashboard`);
  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `projects:${tenantId}:*`,
  );
  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `dashboard:*:${tenantId}:*`,
  );

  return { data: project };
};

export const unarchiveProject = async (
  id: string,
  tenantId: string,
  targetStatus: string = "active",
) => {
  const existing = await prisma.project.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (existing.status !== "archived") {
    return { data: existing };
  }

  const project = await prisma.project.update({
    where: { id },
    data: { status: targetStatus },
  });

  await cacheService.del(`project:${tenantId}:${id}`);
  await cacheService.del(`tenant:${tenantId}:project:${id}:dashboard`);
  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `projects:${tenantId}:*`,
  );
  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `dashboard:*:${tenantId}:*`,
  );

  return { data: project };
};

export const getProjectDashboard = async (id: string, tenantId: string) => {
  const cacheKey = `tenant:${tenantId}:project:${id}:dashboard`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return cached as Record<string, unknown>[];
  }

  const [project, totalTasks, completedTasks, budgetAgg] = await Promise.all([
    prisma.project.findFirst({
      where: { id, tenantId },
    }),
    prisma.task.count({
      where: { projectId: id, tenantId },
    }),
    prisma.task.count({
      where: { projectId: id, tenantId, status: "completed" },
    }),
    prisma.budgetItem.aggregate({
      where: { projectId: id, tenantId },
      _sum: { estimatedCost: true, actualCost: true },
    }),
  ]);

  if (!project) {
    return null;
  }

  const budgetSpent = Number(budgetAgg._sum.actualCost || 0);
  const budgetTotal = Number(budgetAgg._sum.estimatedCost || 0);

  const summary = {
    id: project.id,
    name: project.name,
    status: project.status,
    progress:
      totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
    budgetSpent,
    budgetTotal: budgetTotal || Number(project.budget) || 0,
    tasksCompleted: completedTasks,
    tasksTotal: totalTasks,
  };

  await cacheService.set(cacheKey, summary, 60);

  return summary;
};

export const bulkCreateProjects = async (
  tenantId: string,
  userId: string | undefined,
  projects: Record<string, unknown>[],
) => {
  const data = projects.map((p) => ({
    tenantId,
    createdBy: userId,
    name: String(p.name || ""),
    description: p.description ? String(p.description) : null,
    status: p.status ? String(p.status) : "planning",
    startDate: p.startDate ? new Date(p.startDate as string) : undefined,
    estimatedEnd: p.estimatedEnd
      ? new Date(p.estimatedEnd as string)
      : undefined,
  }));
  const result = await prisma.project.createMany({
    data,
    skipDuplicates: true,
  });

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `projects:${tenantId}:*`,
  );

  return result;
};
