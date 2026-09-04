import { prisma } from "@pillar/database";

export const getUtilityLocates = async (
  projectId: string,
  tenantId: string,
) => {
  const locates = await prisma.utilityLocate.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
    },
    include: {
      requestedBy: { select: { id: true, name: true } },
    },
    orderBy: [{ createdAt: "desc" }],
    take: 50,
  });

  return { data: locates };
};

export const getUtilityLocateById = async (id: string, tenantId: string) => {
  const locate = await prisma.utilityLocate.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      requestedBy: { select: { id: true, name: true } },
    },
  });

  if (!locate) {
    return { error: "NOT_FOUND" };
  }

  return { data: locate };
};

export const createUtilityLocate = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  ticketNumber: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const locate = await prisma.utilityLocate.create({
    data: {
      ...body,
      tenantId,
      ticketNumber: params.ticketNumber,
      requestedById: userId,
      requestedAt: body.requestedAt
        ? new Date(body.requestedAt as string)
        : null,
      expiresAt: body.expiresAt ? new Date(body.expiresAt as string) : null,
    },
    include: {
      requestedBy: { select: { id: true, name: true } },
    },
  });

  return { data: locate };
};

export const updateUtilityLocate = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...data };
  if (data.requestedAt !== undefined) {
    updateData.requestedAt = data.requestedAt
      ? new Date(data.requestedAt as string)
      : null;
  }
  if (data.expiresAt !== undefined) {
    updateData.expiresAt = data.expiresAt
      ? new Date(data.expiresAt as string)
      : null;
  }

  const result = await prisma.utilityLocate.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.utilityLocate.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      requestedBy: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const deleteUtilityLocate = async (id: string, tenantId: string) => {
  const result = await prisma.utilityLocate.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
