import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import { BadRequestError } from "@/common/errors.js";
import type {
  CreateProjectDTO,
  UpdateProjectDTO,
} from "@/modules/projects/schemas/project.schema.js";
import { cacheService } from "@/plugins/cache.plugin.js";
import {
  getScopeCacheSuffix,
  resolveRestrictedProjectIds,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";

const TERMINAL_PO_STATUSES = ["closed", "void"];

export interface ProjectDashboardSummary {
  id: string;
  name: string;
  status: string;
  progress: number;
  budgetSpent: number;
  budgetTotal: number;
  tasksCompleted: number;
  tasksTotal: number;
}

const toValidDate = (value: Date | string | null | undefined): Date | null => {
  if (!value) return null;
  return value instanceof Date ? value : new Date(value);
};

const hasInvalidDateRange = (
  startDate?: Date | string | null,
  estimatedEnd?: Date | string | null,
): boolean => {
  const start = toValidDate(startDate);
  const end = toValidDate(estimatedEnd);
  return Boolean(start && end && end.getTime() < start.getTime());
};

const buildProjectCreateData = (params: {
  tenantId: string;
  userId?: string;
  data: CreateProjectDTO;
}) => {
  const { tenantId, userId, data } = params;
  const { startDate, estimatedEnd, ...rest } = data;
  return {
    ...rest,
    tenantId,
    createdBy: userId,
    startDate: startDate ? new Date(startDate) : undefined,
    estimatedEnd: estimatedEnd ? new Date(estimatedEnd) : undefined,
    ...(userId && {
      members: {
        create: {
          userId,
          role: "lead",
        },
      },
    }),
  };
};

const invalidateProjectListAndDashboardCaches = async (tenantId: string) => {
  await Promise.all([
    cacheService.invalidateByTenantAndPattern(
      tenantId,
      `projects:${tenantId}:*`,
    ),
    cacheService.invalidateByTenantAndPattern(
      tenantId,
      `dashboard:*:${tenantId}:*`,
    ),
  ]);
};

const invalidateProjectCaches = async (tenantId: string, projectId: string) => {
  await Promise.all([
    cacheService.del(`project:${tenantId}:${projectId}`),
    cacheService.del(`tenant:${tenantId}:project:${projectId}`),
    cacheService.del(`tenant:${tenantId}:project:${projectId}:dashboard`),
    cacheService.del(`tenant:${tenantId}:project:${projectId}:health`),
    invalidateProjectListAndDashboardCaches(tenantId),
  ]);
};

export const getProjects = async (params: {
  tenantId: string;
  status?: string;
  search?: string;
  includeArchived?: boolean;
  page: number;
  limit: number;
  userId?: string;
  userRole?: ProjectAccessScope["userRole"];
  allowedProjectIds?: string[];
}) => {
  const {
    tenantId,
    status,
    search,
    includeArchived,
    page,
    limit,
    userId,
    userRole,
    allowedProjectIds: explicitAllowedProjectIds,
  } = params;

  const accessScope: ProjectAccessScope | undefined =
    userId !== undefined ||
    userRole !== undefined ||
    explicitAllowedProjectIds !== undefined
      ? { userId, userRole, allowedProjectIds: explicitAllowedProjectIds }
      : undefined;

  const cacheKey = cacheService.generateListCacheKey("projects", tenantId, {
    status,
    search,
    includeArchived,
    page,
    limit,
    scope: getScopeCacheSuffix(accessScope),
  });
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return cached;
  }

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );

  const where: Prisma.ProjectWhereInput = {
    tenantId,
    deletedAt: null,
    ...(allowedProjectIds !== undefined && {
      id: { in: allowedProjectIds },
    }),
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
      _count: {
        select: {
          tasks: { where: { deletedAt: null } },
          documents: { where: { deletedAt: null } },
          permits: { where: { deletedAt: null } },
        },
      },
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
  const { tenantId, userId, ...data } = params;

  if (hasInvalidDateRange(data.startDate, data.estimatedEnd)) {
    throw new BadRequestError(
      "Estimated end date cannot be earlier than start date",
      "INVALID_DATE_RANGE",
    );
  }

  const project = await prisma.project.create({
    data: buildProjectCreateData({
      tenantId,
      userId,
      data: data as CreateProjectDTO,
    }),
  });

  await invalidateProjectListAndDashboardCaches(tenantId);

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
  const effectiveStart =
    startDate !== undefined ? new Date(startDate) : existing.startDate;
  const effectiveEnd =
    estimatedEnd !== undefined ? new Date(estimatedEnd) : existing.estimatedEnd;

  if (hasInvalidDateRange(effectiveStart, effectiveEnd)) {
    return {
      error: "INVALID_DATE_RANGE" as const,
      message: "Estimated end date cannot be earlier than start date",
    };
  }

  const project = await prisma.project.update({
    where: { id, tenantId, deletedAt: null },
    data: {
      ...rest,
      startDate: startDate ? new Date(startDate) : undefined,
      estimatedEnd: estimatedEnd ? new Date(estimatedEnd) : undefined,
    },
  });

  await invalidateProjectCaches(tenantId, id);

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
  const [
    approvedPayApps,
    activeRetainage,
    approvedChangeOrders,
    openPurchaseOrders,
  ] = await Promise.all([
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
    prisma.purchaseOrder.count({
      where: {
        projectId: id,
        tenantId,
        deletedAt: null,
        status: { notIn: TERMINAL_PO_STATUSES },
      },
    }),
  ]);

  if (
    approvedPayApps > 0 ||
    activeRetainage > 0 ||
    approvedChangeOrders > 0 ||
    openPurchaseOrders > 0
  ) {
    return {
      error: "ACTIVE_FINANCIAL_OBLIGATIONS" as const,
      message:
        "Cannot delete project with approved payment applications, active retainage balances, approved change orders, or open purchase orders. Please archive or void them first.",
    };
  }

  const now = new Date();
  const childWhere = { projectId: id, tenantId, deletedAt: null };
  const softDeleteData = { deletedAt: now };

  await prisma.$transaction(async (tx) => {
    await tx.project.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: softDeleteData,
    });

    await Promise.all([
      tx.budgetItem.updateMany({ where: childWhere, data: softDeleteData }),
      tx.budgetTransfer.updateMany({ where: childWhere, data: softDeleteData }),
      tx.expense.updateMany({ where: childWhere, data: softDeleteData }),
      tx.task.updateMany({ where: childWhere, data: softDeleteData }),
      tx.changeOrder.updateMany({ where: childWhere, data: softDeleteData }),
      tx.paymentApplication.updateMany({
        where: childWhere,
        data: softDeleteData,
      }),
      tx.retainageRecord.updateMany({
        where: childWhere,
        data: softDeleteData,
      }),
      tx.rFI.updateMany({ where: childWhere, data: softDeleteData }),
      tx.dailyReport.updateMany({ where: childWhere, data: softDeleteData }),
      tx.permit.updateMany({ where: childWhere, data: softDeleteData }),
      tx.document.updateMany({ where: childWhere, data: softDeleteData }),
      tx.photo.updateMany({ where: childWhere, data: softDeleteData }),
      tx.inspection.updateMany({ where: childWhere, data: softDeleteData }),
      tx.punchListItem.updateMany({ where: childWhere, data: softDeleteData }),
      tx.safetyIncident.updateMany({ where: childWhere, data: softDeleteData }),
      tx.submittal.updateMany({ where: childWhere, data: softDeleteData }),
      tx.purchaseOrder.updateMany({ where: childWhere, data: softDeleteData }),
      tx.vendorInvoice.updateMany({ where: childWhere, data: softDeleteData }),
      tx.receivingDiscrepancy.updateMany({
        where: childWhere,
        data: softDeleteData,
      }),
      tx.projectUpdate.updateMany({ where: childWhere, data: softDeleteData }),
      tx.projectContact.updateMany({ where: childWhere, data: softDeleteData }),
      tx.weatherDelay.updateMany({ where: childWhere, data: softDeleteData }),
      tx.projectMember.updateMany({ where: childWhere, data: softDeleteData }),
      tx.meetingMinutes.updateMany({ where: childWhere, data: softDeleteData }),
      tx.scheduleBaseline.updateMany({
        where: childWhere,
        data: softDeleteData,
      }),
      tx.fipChecklist.updateMany({ where: childWhere, data: softDeleteData }),
      tx.utilityLocate.updateMany({ where: childWhere, data: softDeleteData }),
      tx.siteLogisticsPlan.updateMany({
        where: childWhere,
        data: softDeleteData,
      }),
      tx.concretePour.updateMany({ where: childWhere, data: softDeleteData }),
      tx.bimModel.updateMany({ where: childWhere, data: softDeleteData }),
      tx.timecard.updateMany({ where: childWhere, data: softDeleteData }),
      tx.shiftAssignment.updateMany({
        where: childWhere,
        data: softDeleteData,
      }),
      tx.perDiemRecord.updateMany({ where: childWhere, data: softDeleteData }),
      tx.lienWaiver.updateMany({ where: childWhere, data: softDeleteData }),
      tx.ownerWeeklyReport.updateMany({
        where: childWhere,
        data: softDeleteData,
      }),
      tx.toolBoxTalk.updateMany({ where: childWhere, data: softDeleteData }),
    ]);
  });

  await invalidateProjectCaches(tenantId, id);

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
    where: { id, tenantId, deletedAt: null },
    data: { status: "archived" },
  });

  await invalidateProjectCaches(tenantId, id);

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
    where: { id, tenantId, deletedAt: null },
    data: { status: targetStatus },
  });

  await invalidateProjectCaches(tenantId, id);

  return { data: project };
};

export const getProjectDashboard = async (
  id: string,
  tenantId: string,
): Promise<ProjectDashboardSummary | null> => {
  const cacheKey = `tenant:${tenantId}:project:${id}:dashboard`;
  const cached = await cacheService.get<ProjectDashboardSummary>(cacheKey);
  if (cached) {
    return cached;
  }

  const [project, totalTasks, completedTasks, budgetAgg] = await Promise.all([
    prisma.project.findFirst({
      where: { id, tenantId, deletedAt: null },
    }),
    prisma.task.count({
      where: { projectId: id, tenantId, deletedAt: null },
    }),
    prisma.task.count({
      where: { projectId: id, tenantId, deletedAt: null, status: "completed" },
    }),
    prisma.budgetItem.aggregate({
      where: { projectId: id, tenantId, deletedAt: null },
      _sum: { estimatedCost: true, actualCost: true },
    }),
  ]);

  if (!project) {
    return null;
  }

  const budgetSpent = Number(budgetAgg._sum.actualCost || 0);
  const budgetTotal = Number(budgetAgg._sum.estimatedCost || 0);

  const summary: ProjectDashboardSummary = {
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
  projects: CreateProjectDTO[],
) => {
  for (const item of projects) {
    if (hasInvalidDateRange(item.startDate, item.estimatedEnd)) {
      throw new BadRequestError(
        "Estimated end date cannot be earlier than start date",
        "INVALID_DATE_RANGE",
      );
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const results = [];
    for (const item of projects) {
      const createdProject = await tx.project.create({
        data: buildProjectCreateData({
          tenantId,
          userId,
          data: item,
        }),
      });
      results.push(createdProject);
    }
    return results;
  });

  await invalidateProjectListAndDashboardCaches(tenantId);

  return { count: created.length };
};
