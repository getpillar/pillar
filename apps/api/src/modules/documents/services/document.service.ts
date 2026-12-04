import type { Readable } from "node:stream";
import type { UpdateDocumentInput } from "@pillar/shared";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { storageService } from "@/common/services/storage.service.js";
import { prepareValidatedUploadStream } from "@/common/utils/upload-security.util.js";
import { triggerDocumentEmbedding } from "@/modules/pillar-ai/services/document-embedding-trigger.service.js";

export const getDocuments = async (params: {
  projectId: string;
  tenantId: string;
  folderId?: string;
  page?: number;
  limit?: number;
}) => {
  const { projectId, tenantId, folderId } = params;
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 50));
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = {
    projectId,
    tenantId,
    deletedAt: null,
  };

  if (folderId !== undefined) {
    where.folderId = folderId || null;
  }

  const cacheKey = cacheService.generateListCacheKey("documents", tenantId, {
    projectId,
    folderId: (where.folderId as string) || "",
    page: String(page),
    limit: String(limit),
  });
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return cached as {
      data: Array<Record<string, unknown>>;
      pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
      };
    };
  }

  const [documents, total] = await Promise.all([
    prisma.document.findMany({
      where,
      orderBy: [{ type: "asc" }, { name: "asc" }],
      include: {
        uploader: { select: { id: true, name: true } },
      },
      skip,
      take: limit,
    }),
    prisma.document.count({ where }),
  ]);

  const pagination = {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };

  const result = { data: documents, pagination };
  await cacheService.set(cacheKey, result, 300);

  return result;
};

export const getDocumentById = async (id: string, tenantId: string) => {
  const document = await prisma.document.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      uploader: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
      versions: {
        where: { deletedAt: null },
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
    where: { id: body.projectId, tenantId, deletedAt: null },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  if (body.folderId) {
    const parentFolder = await prisma.document.findFirst({
      where: {
        id: body.folderId,
        tenantId,
        projectId: body.projectId,
        deletedAt: null,
      },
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
    where: { id: projectId, tenantId, deletedAt: null },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  if (folderId) {
    const parentFolder = await prisma.document.findFirst({
      where: { id: folderId, tenantId, projectId, deletedAt: null },
    });
    if (!parentFolder || parentFolder.type !== "folder") {
      return { error: "INVALID_FOLDER" };
    }
  }

  // 1. Validate magic bytes, MIME allowlist, malware signatures, and tenant storage quota before DB/storage writes
  const { validatedStream, resolvedMimeType } =
    await prepareValidatedUploadStream({
      stream,
      filename,
      contentType: mimetype,
      tenantId,
    });

  // 2. Create Document Shell in DB
  const document = await prisma.document.create({
    data: {
      tenantId,
      projectId,
      folderId: folderId || null,
      name: name || filename,
      type,
      mimeType: resolvedMimeType,
      version: 1,
      tags,
      createdBy: userId,
    },
  });

  // 3. Stream validated physical file to object storage or disk; clean up shell on mid-stream failure
  let storagePath: string;
  let sizeBytes: number;
  try {
    const saved = await storageService.saveFile({
      tenantId,
      projectId,
      documentId: document.id,
      versionNumber: 1,
      fileName: filename,
      stream: validatedStream,
      mimeType: resolvedMimeType,
    });
    storagePath = saved.storagePath;
    sizeBytes = saved.sizeBytes;
  } catch (err) {
    await prisma.document
      .deleteMany({ where: { id: document.id, tenantId } })
      .catch(() => undefined);
    throw err;
  }

  // 4. Create DocumentVersion record
  await prisma.documentVersion.create({
    data: {
      tenantId,
      documentId: document.id,
      versionNumber: 1,
      fileName: filename,
      storagePath,
      mimeType: resolvedMimeType,
      sizeBytes: BigInt(sizeBytes),
      uploadedBy: userId,
    },
  });

  // 4. Update Document with actual size and path
  await prisma.document.updateMany({
    where: { id: document.id, tenantId, deletedAt: null },
    data: {
      storagePath,
      sizeBytes: BigInt(sizeBytes),
    },
  });

  const refreshedDoc = await prisma.document.findFirst({
    where: { id: document.id, tenantId, deletedAt: null },
    include: {
      uploader: { select: { id: true, name: true } },
    },
  });

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `documents:${tenantId}:list:*`,
  );

  // Trigger automated background vector embedding for RAG (non-blocking)
  triggerDocumentEmbedding({
    tenantId,
    projectId,
    documentId: document.id,
    documentName: document.name,
    documentType: document.type,
    storagePath,
    mimeType: resolvedMimeType,
    tags,
    versionNumber: 1,
    userId,
  }).catch(() => {});

  return {
    data: {
      ...refreshedDoc,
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
    where: { id: documentId, tenantId, deletedAt: null },
  });

  if (!existing || !existing.projectId) {
    return { error: "NOT_FOUND" };
  }

  const nextVersion = existing.version + 1;

  // 1. Validate magic bytes, MIME allowlist, malware signatures, and tenant storage quota
  const { validatedStream, resolvedMimeType } =
    await prepareValidatedUploadStream({
      stream,
      filename,
      contentType: mimetype,
      tenantId,
    });

  // 2. Stream validated file to object storage or disk
  const { storagePath, sizeBytes } = await storageService.saveFile({
    tenantId,
    projectId: existing.projectId,
    documentId: existing.id,
    versionNumber: nextVersion,
    fileName: filename,
    stream: validatedStream,
    mimeType: resolvedMimeType,
  });

  // 3. Create DocumentVersion record
  const docVersion = await prisma.documentVersion.create({
    data: {
      tenantId,
      documentId: existing.id,
      versionNumber: nextVersion,
      fileName: filename,
      storagePath,
      mimeType: resolvedMimeType,
      sizeBytes: BigInt(sizeBytes),
      changeNotes: changeNotes || null,
      uploadedBy: userId,
    },
  });

  // 4. Update parent Document
  await prisma.document.updateMany({
    where: { id: existing.id, tenantId, deletedAt: null },
    data: {
      version: nextVersion,
      storagePath,
      sizeBytes: BigInt(sizeBytes),
      mimeType: resolvedMimeType,
    },
  });

  const updatedDoc = await prisma.document.findFirst({
    where: { id: existing.id, tenantId, deletedAt: null },
    include: {
      uploader: { select: { id: true, name: true } },
    },
  });

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `documents:${tenantId}:list:*`,
  );

  // Trigger automated background vector embedding for RAG with new version (non-blocking)
  triggerDocumentEmbedding({
    tenantId,
    projectId: existing.projectId,
    documentId: existing.id,
    documentName: existing.name,
    documentType: existing.type,
    storagePath,
    mimeType: resolvedMimeType,
    tags: existing.tags,
    versionNumber: nextVersion,
    userId,
  }).catch(() => {});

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
    where: { id, tenantId, deletedAt: null },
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
      where: { documentId: id, tenantId, versionNumber, deletedAt: null },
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

  const stream = await storageService.getFileStream(storagePath);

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
  data: UpdateDocumentInput,
) => {
  const existing = await prisma.document.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const result = await prisma.document.updateMany({
    where: { id, tenantId, deletedAt: null },
    data,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.document.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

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
    where: { id, tenantId, deletedAt: null },
  });

  if (!targetDocument) {
    return { error: "NOT_FOUND" };
  }

  const result = await prisma.document.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `documents:${tenantId}:list:*`,
  );

  return { data: true };
};
