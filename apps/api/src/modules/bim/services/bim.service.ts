import { prisma } from "@pillar/database";

export const getProjectBimModels = async (
  projectId: string,
  tenantId: string,
) => {
  const models = await prisma.bimModel.findMany({
    where: { projectId, tenantId },
    include: {
      uploader: {
        select: { id: true, name: true, avatarUrl: true },
      },
      _count: {
        select: { clashes: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return { data: models };
};

export const getBimModelById = async (id: string, tenantId: string) => {
  const model = await prisma.bimModel.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      uploader: {
        select: { id: true, name: true, avatarUrl: true },
      },
      clashes: {
        include: {
          reporter: {
            select: { id: true, name: true, avatarUrl: true },
          },
        },
        orderBy: { createdAt: "desc" },
        where: { deletedAt: null },
      },
    },
  });

  if (!model) {
    return { error: "NOT_FOUND" };
  }

  return { data: model };
};

export const createBimModel = async (
  projectId: string,
  tenantId: string,
  userId: string,
  data: {
    name: string;
    fileUrl: string;
    version: number;
    description?: string | null;
    urn?: string | null;
  },
) => {
  const model = await prisma.bimModel.create({
    data: {
      ...data,
      projectId,
      tenantId,
      uploadedBy: userId,
    },
    include: {
      uploader: {
        select: { id: true, name: true, avatarUrl: true },
      },
    },
  });

  return { data: model };
};

export const createBimClash = async (
  bimModelId: string,
  tenantId: string,
  userId: string,
  data: {
    title: string;
    description?: string | null;
    priority?: string;
    status?: string;
    x?: number | null;
    y?: number | null;
    z?: number | null;
  },
) => {
  const bimModel = await prisma.bimModel.findFirst({
    where: { id: bimModelId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!bimModel) {
    return { error: "NOT_FOUND" };
  }

  const clash = await prisma.bimClash.create({
    data: {
      ...data,
      bimModelId,
      reportedBy: userId,
    },
    include: {
      reporter: {
        select: { id: true, name: true, avatarUrl: true },
      },
    },
  });

  return { data: clash };
};
