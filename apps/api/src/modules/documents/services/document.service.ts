import type { Readable } from "node:stream";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { storageService } from "@/common/services/storage.service.js";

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
      versions: {
        orderBy: { versionNumber: "desc" },
        include: { uploader: { select: { id: true, name: true } } },
      },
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

export const uploadDocumentFile = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  folderId?: string | null;
  name: string;
  type: string;
  tags?: string[];
  filename: string;
  mimetype: string;
  stream: Readable;
}) => {
  const {
    tenantId,
    userId,
    projectId,
    folderId,
    name,
    type,
    tags = [],
    filename,
    mimetype,
    stream,
  } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  if (folderId) {
    const parentFolder = await prisma.document.findFirst({
      where: { id: folderId, tenantId, projectId },
    });
    if (!parentFolder || parentFolder.type !== "folder") {
      return { error: "INVALID_FOLDER" };
    }
  }

  // 1. Create Document Shell in DB
  const document = await prisma.document.create({
    data: {
      tenantId,
      projectId,
      folderId: folderId || null,
      name: name || filename,
      type,
      mimeType: mimetype,
      version: 1,
      tags,
      createdBy: userId,
    },
  });

  // 2. Stream physical file to disk
  const { storagePath, sizeBytes } = await storageService.saveFile({
    tenantId,
    projectId,
    documentId: document.id,
    versionNumber: 1,
    fileName: filename,
    stream,
  });

  // 3. Create DocumentVersion record
  await prisma.documentVersion.create({
    data: {
      tenantId,
      documentId: document.id,
      versionNumber: 1,
      fileName: filename,
      storagePath,
      mimeType: mimetype,
      sizeBytes: BigInt(sizeBytes),
      uploadedBy: userId,
    },
  });

  // 4. Update Document with actual size and path
  const updatedDoc = await prisma.document.update({
    where: { id: document.id },
    data: {
      storagePath,
      sizeBytes: BigInt(sizeBytes),
    },
    include: {
      uploader: { select: { id: true, name: true } },
    },
  });

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `documents:${tenantId}:list:*`,
  );

  return {
    data: {
      ...updatedDoc,
      sizeBytes,
    },
  };
};

export const uploadDocumentVersion = async (params: {
  documentId: string;
  tenantId: string;
  userId: string;
  changeNotes?: string;
  filename: string;
  mimetype: string;
  stream: Readable;
}) => {
  const {
    documentId,
    tenantId,
    userId,
    changeNotes,
    filename,
    mimetype,
    stream,
  } = params;

  const existing = await prisma.document.findFirst({
    where: { id: documentId, tenantId },
  });

  if (!existing || !existing.projectId) {
    return { error: "NOT_FOUND" };
  }

  const nextVersion = existing.version + 1;

  // 1. Stream file to disk
  const { storagePath, sizeBytes } = await storageService.saveFile({
    tenantId,
    projectId: existing.projectId,
    documentId: existing.id,
    versionNumber: nextVersion,
    fileName: filename,
    stream,
  });

  // 2. Create DocumentVersion record
  const docVersion = await prisma.documentVersion.create({
    data: {
      tenantId,
      documentId: existing.id,
      versionNumber: nextVersion,
      fileName: filename,
      storagePath,
      mimeType: mimetype,
      sizeBytes: BigInt(sizeBytes),
      changeNotes: changeNotes || null,
      uploadedBy: userId,
    },
  });

  // 3. Update parent Document
  const updatedDoc = await prisma.document.update({
    where: { id: existing.id },
    data: {
      version: nextVersion,
      storagePath,
      sizeBytes: BigInt(sizeBytes),
      mimeType: mimetype,
    },
    include: {
      uploader: { select: { id: true, name: true } },
    },
  });

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `documents:${tenantId}:list:*`,
  );

  return {
    data: {
      document: {
        ...updatedDoc,
        sizeBytes,
      },
      version: {
        ...docVersion,
        sizeBytes,
      },
    },
  };
};

export const getDocumentFileStream = async (params: {
  id: string;
  tenantId: string;
  versionNumber?: number;
}) => {
  const { id, tenantId, versionNumber } = params;

  const document = await prisma.document.findFirst({
    where: { id, tenantId },
  });

  if (!document) {
    return { error: "NOT_FOUND" };
  }

  let storagePath = document.storagePath;
  let filename = document.name;
  let mimeType = document.mimeType || "application/octet-stream";
  let sizeBytes = document.sizeBytes ? Number(document.sizeBytes) : 0;

  if (versionNumber) {
    const docVersion = await prisma.documentVersion.findFirst({
      where: { documentId: id, tenantId, versionNumber },
    });
    if (!docVersion) {
      return { error: "VERSION_NOT_FOUND" };
    }
    storagePath = docVersion.storagePath;
    filename = docVersion.fileName;
    mimeType = docVersion.mimeType || mimeType;
    sizeBytes = docVersion.sizeBytes ? Number(docVersion.sizeBytes) : sizeBytes;
  }

  if (!storagePath) {
    return { error: "FILE_NO_STORAGE_PATH" };
  }

  const exists = await storageService.fileExists(storagePath);
  if (!exists) {
    return { error: "PHYSICAL_FILE_MISSING" };
  }

  const stream = storageService.getFileStream(storagePath);

  return {
    data: {
      stream,
      filename,
      mimeType,
      sizeBytes,
    },
  };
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

  const updated = await prisma.document.findFirst({ where: { id, tenantId } });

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
    include: { versions: true },
  });

  if (!targetDocument) {
    return { error: "NOT_FOUND" };
  }

  // Cleanup physical files from disk
  if (targetDocument.storagePath) {
    await storageService.deleteFile(targetDocument.storagePath);
  }
  for (const v of targetDocument.versions) {
    if (v.storagePath && v.storagePath !== targetDocument.storagePath) {
      await storageService.deleteFile(v.storagePath);
    }
  }

  await prisma.document.deleteMany({
    where: { id, tenantId },
  });

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `documents:${tenantId}:list:*`,
  );

  return { data: true };
};
