import { prisma, dbEventEmitter } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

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
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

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

  await prisma.activityLog.create({
    data: {
      tenantId,
      projectId,
      userId,
      action: "created",
      entityType: "bim_model",
      entityId: model.id,
      entityName: model.name,
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*bim*");

  dbEventEmitter.emit("mutation", {
    model: "BimModel",
    operation: "CREATE",
    tenantId,
    userId,
    newData: model,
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
    select: { id: true, projectId: true },
  });

  if (!bimModel) {
    return { error: "NOT_FOUND" };
  }

  const clash = await prisma.bimClash.create({
    data: {
      ...data,
      tenantId,
      bimModelId,
      reportedBy: userId,
    },
    include: {
      reporter: {
        select: { id: true, name: true, avatarUrl: true },
      },
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      projectId: bimModel.projectId,
      userId,
      action: "created",
      entityType: "bim_clash",
      entityId: clash.id,
      entityName: clash.title,
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*bim*");

  dbEventEmitter.emit("mutation", {
    model: "BimClash",
    operation: "CREATE",
    tenantId,
    userId,
    newData: clash,
  });

  return { data: clash };
};

export const updateBimModel = async (
  id: string,
  tenantId: string,
  userId: string,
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
    select: { id: true, projectId: true, name: true },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const model = await prisma.bimModel.update({
    where: { id, tenantId },
    data,
    include: {
      uploader: {
        select: { id: true, name: true, avatarUrl: true },
      },
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      projectId: existing.projectId,
      userId,
      action: "updated",
      entityType: "bim_model",
      entityId: model.id,
      entityName: model.name,
      changes: JSON.parse(JSON.stringify(data)),
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*bim*");

  dbEventEmitter.emit("mutation", {
    model: "BimModel",
    operation: "UPDATE",
    tenantId,
    userId,
    oldData: existing,
    newData: model,
  });

  return { data: model };
};

export const deleteBimModel = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const existing = await prisma.bimModel.findFirst({
    where: { id, tenantId, deletedAt: null },
    select: { id: true, projectId: true, name: true },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  await prisma.bimModel.update({
    where: { id, tenantId },
    data: { deletedAt: new Date() },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      projectId: existing.projectId,
      userId,
      action: "deleted",
      entityType: "bim_model",
      entityId: id,
      entityName: existing.name,
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*bim*");

  dbEventEmitter.emit("mutation", {
    model: "BimModel",
    operation: "DELETE",
    tenantId,
    userId,
    oldData: existing,
  });

  return { data: true };
};

export const updateBimClash = async (
  bimModelId: string,
  clashId: string,
  tenantId: string,
  userId: string,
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
    select: { id: true, projectId: true },
  });

  if (!bimModel) {
    return { error: "NOT_FOUND" };
  }

  const existingClash = await prisma.bimClash.findFirst({
    where: { id: clashId, bimModelId, tenantId, deletedAt: null },
    select: { id: true, title: true },
  });

  if (!existingClash) {
    return { error: "NOT_FOUND" };
  }

  const clash = await prisma.bimClash.update({
    where: { id: clashId, tenantId },
    data,
    include: {
      reporter: {
        select: { id: true, name: true, avatarUrl: true },
      },
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      projectId: bimModel.projectId,
      userId,
      action: "updated",
      entityType: "bim_clash",
      entityId: clash.id,
      entityName: clash.title,
      changes: JSON.parse(JSON.stringify(data)),
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*bim*");

  dbEventEmitter.emit("mutation", {
    model: "BimClash",
    operation: "UPDATE",
    tenantId,
    userId,
    oldData: existingClash,
    newData: clash,
  });

  return { data: clash };
};

export const deleteBimClash = async (
  bimModelId: string,
  clashId: string,
  tenantId: string,
  userId: string,
) => {
  const bimModel = await prisma.bimModel.findFirst({
    where: { id: bimModelId, tenantId, deletedAt: null },
    select: { id: true, projectId: true },
  });

  if (!bimModel) {
    return { error: "NOT_FOUND" };
  }

  const existingClash = await prisma.bimClash.findFirst({
    where: { id: clashId, bimModelId, tenantId, deletedAt: null },
    select: { id: true, title: true },
  });

  if (!existingClash) {
    return { error: "NOT_FOUND" };
  }

  await prisma.bimClash.update({
    where: { id: clashId, tenantId },
    data: { deletedAt: new Date() },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      projectId: bimModel.projectId,
      userId,
      action: "deleted",
      entityType: "bim_clash",
      entityId: clashId,
      entityName: existingClash.title,
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*bim*");

  dbEventEmitter.emit("mutation", {
    model: "BimClash",
    operation: "DELETE",
    tenantId,
    userId,
    oldData: existingClash,
  });

  return { data: true };
};
