import { prisma } from "@pillar/database";

export const getProjectBimModels = async (
  projectId: string,
  tenantId: string,
  pagination?: { page?: number; limit?: number },
) => {
  const page = Math.max(1, pagination?.page ?? 1);
  const limit = Math.min(100, Math.max(1, pagination?.limit ?? 50));
  const skip = (page - 1) * limit;

  const where = { projectId, tenantId, deletedAt: null };

  const [models, total] = await Promise.all([
    prisma.bimModel.findMany({
      where,
      include: {
        uploader: {
          select: { id: true, name: true, avatarUrl: true },
        },
        _count: {
          select: { clashes: { where: { deletedAt: null } } },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.bimModel.count({ where }),
  ]);

  return {
    data: models,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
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

export const updateBimModel = async (
  id: string,
  tenantId: string,
  data: {
    name?: string;
    fileUrl?: string;
    version?: number;
    description?: string | null;
    urn?: string | null;
  },
) => {
  const existing = await prisma.bimModel.findFirst({
    where: { id, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const model = await prisma.bimModel.update({
    where: { id },
    data,
    include: {
      uploader: {
        select: { id: true, name: true, avatarUrl: true },
      },
    },
  });

  return { data: model };
};

export const deleteBimModel = async (id: string, tenantId: string) => {
  const existing = await prisma.bimModel.findFirst({
    where: { id, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  await prisma.bimModel.update({
    where: { id },
    data: { deletedAt: new Date() },
  });

  return { data: true };
};

export const updateBimClash = async (
  bimModelId: string,
  clashId: string,
  tenantId: string,
  data: {
    title?: string;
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

  const existingClash = await prisma.bimClash.findFirst({
    where: { id: clashId, bimModelId, deletedAt: null },
    select: { id: true },
  });

  if (!existingClash) {
    return { error: "NOT_FOUND" };
  }

  const clash = await prisma.bimClash.update({
    where: { id: clashId },
    data,
    include: {
      reporter: {
        select: { id: true, name: true, avatarUrl: true },
      },
    },
  });

  return { data: clash };
};

export const deleteBimClash = async (
  bimModelId: string,
  clashId: string,
  tenantId: string,
) => {
  const bimModel = await prisma.bimModel.findFirst({
    where: { id: bimModelId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!bimModel) {
    return { error: "NOT_FOUND" };
  }

  const existingClash = await prisma.bimClash.findFirst({
    where: { id: clashId, bimModelId, deletedAt: null },
    select: { id: true },
  });

  if (!existingClash) {
    return { error: "NOT_FOUND" };
  }

  await prisma.bimClash.update({
    where: { id: clashId },
    data: { deletedAt: new Date() },
  });

  return { data: true };
};
