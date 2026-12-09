import crypto from "node:crypto";
import path from "node:path";
import type { Readable } from "node:stream";
import { prisma, dbEventEmitter } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { storageService } from "@/common/services/storage.service.js";
import {
  prepareValidatedUploadStream,
  UploadSecurityError,
} from "@/common/utils/upload-security.util.js";

const ALLOWED_BIM_EXTENSIONS = new Set([".glb", ".gltf", ".ifc"]);

async function resolveBimModelFileUrl<T extends { fileUrl?: string }>(
  model: T,
): Promise<T> {
  if (!model.fileUrl) {
    return model;
  }
  const storageKey = storageService.extractStorageKey(model.fileUrl);
  if (!storageKey) {
    return model;
  }
  const signedUrl = await storageService.resolveDocumentUrl(model.fileUrl);
  return { ...model, fileUrl: signedUrl };
}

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

  const resolvedModels = await Promise.all(
    models.map((m) => resolveBimModelFileUrl(m)),
  );

  return {
    data: resolvedModels,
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

  return { data: await resolveBimModelFileUrl(model) };
};

export const createBimModel = async (
  projectId: string,
  tenantId: string,
  userId: string,
  data: {
    name: string;
    fileUrl: string;
    version: number;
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

  return { data: await resolveBimModelFileUrl(model) };
};

export const uploadBimModelFile = async (params: {
  projectId: string;
  tenantId: string;
  userId: string;
  name?: string;
  version?: number;
  urn?: string | null;
  filename: string;
  mimetype?: string;
  stream: Readable;
}) => {
  const {
    projectId,
    tenantId,
    userId,
    name,
    version = 1,
    urn,
    filename,
    mimetype,
    stream,
  } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_BIM_EXTENSIONS.has(ext)) {
    throw new UploadSecurityError(
      "UNSUPPORTED_FILE_TYPE",
      `BIM model upload "${ext || filename}" must use .glb, .gltf, or .ifc format`,
      400,
    );
  }

  const { validatedStream, resolvedMimeType } =
    await prepareValidatedUploadStream({
      stream,
      filename,
      contentType: mimetype,
      tenantId,
    });

  const modelId = crypto.randomUUID();
  const saved = await storageService.saveFile({
    tenantId,
    projectId,
    documentId: `bim-${modelId}`,
    versionNumber: version,
    fileName: filename,
    stream: validatedStream,
    mimeType: resolvedMimeType,
  });

  const persistedFileUrl = `storage://${saved.storagePath}`;

  let model;
  try {
    model = await prisma.bimModel.create({
      data: {
        id: modelId,
        tenantId,
        projectId,
        name: name?.trim() || path.basename(filename, ext) || filename,
        fileUrl: persistedFileUrl,
        version,
        urn: urn ?? null,
        uploadedBy: userId,
      },
      include: {
        uploader: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });
  } catch (err) {
    await storageService.deleteFile(saved.storagePath).catch(() => undefined);
    throw err;
  }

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

  return { data: await resolveBimModelFileUrl(model) };
};

export const getBimModelFileStream = async (id: string, tenantId: string) => {
  const model = await prisma.bimModel.findFirst({
    where: { id, tenantId, deletedAt: null },
    select: { id: true, name: true, fileUrl: true },
  });

  if (!model) {
    return { error: "NOT_FOUND" as const };
  }

  const storageKey = storageService.extractStorageKey(model.fileUrl);
  if (!storageKey) {
    return {
      error: "EXTERNAL_URL" as const,
      externalUrl: model.fileUrl,
    };
  }

  const exists = await storageService.fileExists(storageKey);
  if (!exists) {
    return { error: "PHYSICAL_FILE_MISSING" as const };
  }

  const metadata = await storageService.getFileMetadata(storageKey);
  const stream = await storageService.getFileStream(storageKey);
  const ext = path.extname(storageKey).toLowerCase();
  const fallbackMime =
    ext === ".glb"
      ? "model/gltf-binary"
      : ext === ".gltf"
        ? "model/gltf+json"
        : ext === ".ifc"
          ? "application/x-step"
          : "application/octet-stream";

  return {
    data: {
      stream,
      filename: path.basename(storageKey),
      mimeType: metadata.mimeType || fallbackMime,
      sizeBytes: metadata.sizeBytes,
    },
  };
};

export const createBimClash = async (
  bimModelId: string,
  tenantId: string,
  userId: string,
  data: {
    title: string;
    description?: string | null;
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
