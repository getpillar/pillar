import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

export const getDocuments = async (params: {
  projectId: string;
  tenantId: string;
  folderId?: string;
}) => {
  const { projectId, tenantId, folderId } = params;

  const where: Record<string, unknown> = {
    projectId,
    tenantId,
  };

  if (folderId !== undefined) {
    where.folderId = folderId || null;
  }

  const cacheKey = cacheService.generateListCacheKey("documents", tenantId, {
    projectId,
    folderId: where.folderId as string,
  });
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached as Record<string, unknown> };
  }

  const documents = await prisma.document.findMany({
    where,
    orderBy: [{ type: "asc" }, { name: "asc" }],
    include: {
      uploader: { select: { id: true, name: true } },
    },
    take: 50,
  });

  await cacheService.set(cacheKey, documents, 60);

  return { data: documents };
};

export const getDocumentById = async (id: string, tenantId: string) => {
  const document = await prisma.document.findFirst({
    where: { id, tenantId },
    include: {
      uploader: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
    },
  });

  if (!document) {
    return { error: "NOT_FOUND" };
  }

  const serializedDocument = {
    ...document,
    sizeBytes: document.sizeBytes ? Number(document.sizeBytes) : null,
  };

  return { data: serializedDocument };
};

export const createDocument = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  folderId?: string | null;
  name: string;
  type: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  storagePath?: string | null;
  version?: number;
  tags?: string[];
}) => {
  const { tenantId, userId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  if (body.folderId) {
    const parentFolder = await prisma.document.findFirst({
      where: { id: body.folderId, tenantId, projectId: body.projectId },
    });
    if (!parentFolder || parentFolder.type !== "folder") {
      return { error: "INVALID_FOLDER" };
    }
  }

  const document = await prisma.document.create({
    data: {
      ...body,
      folderId: body.folderId || null,
      tenantId,
      createdBy: userId,
    },
  });

  const serializedDocument = {
    ...document,
    sizeBytes: document.sizeBytes ? Number(document.sizeBytes) : null,
  };

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `documents:${tenantId}:list:*`,
  );

  return { data: serializedDocument };
};

export const updateDocument = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const existing = await prisma.document.findFirst({
    where: { id, tenantId },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const result = await prisma.document.updateMany({
    where: { id, tenantId },
    data,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.document.findFirst({ where: { id } });

  const serializedDocument = {
    ...updated,
    sizeBytes: updated?.sizeBytes ? Number(updated.sizeBytes) : null,
  };

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `documents:${tenantId}:list:*`,
  );

  return { data: serializedDocument };
};

export const deleteDocument = async (id: string, tenantId: string) => {
  const targetDocument = await prisma.document.findFirst({
    where: { id, tenantId },
  });

  if (!targetDocument) {
    return { error: "NOT_FOUND" };
  }

  await prisma.document.delete({
    where: { id },
  });

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `documents:${tenantId}:list:*`,
  );

  return { data: true };
};
