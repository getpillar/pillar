import { prisma } from "@pillar/database";

export const getSiteLogisticsPlans = async (
  projectId: string,
  tenantId: string,
) => {
  const plans = await prisma.siteLogisticsPlan.findMany({
    where: { projectId, tenantId, deletedAt: null },
    orderBy: [{ createdAt: "asc" }],
    take: 50,
  });

  return { data: plans };
};

export const getSiteLogisticsPlanById = async (
  id: string,
  tenantId: string,
) => {
  const plan = await prisma.siteLogisticsPlan.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!plan) {
    return { error: "NOT_FOUND" };
  }

  return { data: plan };
};

export const createSiteLogisticsPlan = async (params: {
  tenantId: string;
  projectId: string;
  name: string;
}) => {
  const { tenantId, projectId, name } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const plan = await prisma.siteLogisticsPlan.create({
    data: {
      tenantId,
      projectId,
      name,
    },
  });

  return { data: plan };
};

export const updateSiteLogisticsPlan = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.mapUrl !== undefined) updateData.mapUrl = data.mapUrl;
  if (data.markers !== undefined) updateData.markers = data.markers;

  const result = await prisma.siteLogisticsPlan.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.siteLogisticsPlan.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  return { data: updated };
};

export const deleteSiteLogisticsPlan = async (id: string, tenantId: string) => {
  const result = await prisma.siteLogisticsPlan.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
