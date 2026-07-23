import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import { logger } from "@/common/logger.js";
import type { UpdateProjectDTO } from "@/modules/projects/schemas/project.schema.js";

export const getProjects = async (params: {
  tenantId: string;
  status?: string;
  search?: string;
  page: number;
  limit: number;
}) => {
  const { tenantId, status, search, page, limit } = params;

  const where: Prisma.ProjectWhereInput = {
    tenantId,
    ...(status && { status }),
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

  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getProjectById = async (id: string, tenantId: string) => {
  return prisma.project.findFirst({
    where: { id, tenantId },
    include: {
      tasks: {
        where: { parentId: null, deletedAt: null },
        orderBy: { sortOrder: "asc" },
      },
      _count: { select: { tasks: true, documents: true, permits: true } },
    },
  });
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

  return prisma.project.create({
    data: {
      ...rest,
      tenantId,
      createdBy: userId,
      startDate: startDate ? new Date(startDate) : undefined,
      estimatedEnd: estimatedEnd ? new Date(estimatedEnd) : undefined,
    },
  });
};

export const updateProject = async (
  id: string,
  tenantId: string,
  data: UpdateProjectDTO,
) => {
  const { startDate, estimatedEnd, ...rest } = data;

  try {
    return await prisma.project.update({
      where: { id, tenantId },
      data: {
        ...rest,
        startDate: startDate ? new Date(startDate as string) : undefined,
        estimatedEnd: estimatedEnd
          ? new Date(estimatedEnd as string)
          : undefined,
      },
    });
  } catch (error) {
    logger.error(error, "Failed to update project");
    return null;
  }
};

export const deleteProject = async (id: string, tenantId: string) => {
  const result = await prisma.project.deleteMany({
    where: { id, tenantId },
  });

  return result.count > 0;
};

export const getProjectDashboard = async (id: string, tenantId: string) => {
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

  return {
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
  return prisma.project.createMany({
    data,
    skipDuplicates: true,
  });
};
