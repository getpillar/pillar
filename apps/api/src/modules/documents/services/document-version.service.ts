import { prisma } from "@pillar/database";

export const getVersions = async (documentId: string, tenantId: string) => {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, tenantId },
  });

  if (!doc) {
    return { error: "NOT_FOUND" };
  }

  const versions = await prisma.documentVersion.findMany({
    where: { documentId, tenantId },
    orderBy: { versionNumber: "desc" },
    include: {
      uploader: { select: { id: true, name: true, avatarUrl: true } },
    },
    take: 50,
  });

  const serialized = versions.map((v) => ({
    ...v,
    sizeBytes: v.sizeBytes ? Number(v.sizeBytes) : null,
  }));

  return { data: serialized };
};

export const createVersion = async (params: {
  tenantId: string;
  userId: string;
  documentId: string;
  fileName: string;
  storagePath?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  changeNotes?: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  annotations?: any[];
}) => {
  const { tenantId, userId, ...body } = params;

  const doc = await prisma.document.findFirst({
    where: { id: body.documentId, tenantId },
  });

  if (!doc) {
    return { error: "NOT_FOUND" };
  }

  if (doc.lockedById && doc.lockedById !== userId) {
    return { error: "LOCKED" };
  }

  const nextVersion = doc.version + 1;

  const [version] = await prisma.$transaction([
    prisma.documentVersion.create({
      data: {
        tenantId,
        documentId: body.documentId,
        versionNumber: nextVersion,
        fileName: body.fileName,
        storagePath: body.storagePath ?? null,
        mimeType: body.mimeType ?? null,
        sizeBytes: body.sizeBytes ?? null,
        changeNotes: body.changeNotes ?? null,
        annotations: body.annotations ?? [],
        uploadedBy: userId,
      },
      include: {
        uploader: { select: { id: true, name: true, avatarUrl: true } },
      },
    }),
    prisma.document.update({
      where: { id: body.documentId },
      data: {
        version: nextVersion,
        lockedById: null,
        lockedAt: null,
      },
    }),
  ]);

  const serialized = {
    ...version,
    sizeBytes: version.sizeBytes ? Number(version.sizeBytes) : null,
  };

  return { data: serialized };
};

export const checkoutDocument = async (
  documentId: string,
  tenantId: string,
  userId: string,
) => {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, tenantId },
    include: {
      lockedBy: { select: { id: true, name: true } },
    },
  });

  if (!doc) {
    return { error: "NOT_FOUND" };
  }

  if (doc.lockedById && doc.lockedById !== userId) {
    return {
      error: "LOCKED",
      lockedBy: doc.lockedBy?.name ?? "another user",
    };
  }

  if (doc.lockedById === userId) {
    return {
      data: { documentId, lockedById: userId, lockedAt: doc.lockedAt },
    };
  }

  const updated = await prisma.document.update({
    where: { id: documentId },
    data: { lockedById: userId, lockedAt: new Date() },
    select: { id: true, lockedById: true, lockedAt: true },
  });

  return { data: updated };
};

export const checkinDocument = async (
  documentId: string,
  tenantId: string,
  userId: string,
) => {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, tenantId },
  });

  if (!doc) {
    return { error: "NOT_FOUND" };
  }

  if (doc.lockedById && doc.lockedById !== userId) {
    return { error: "LOCKED" };
  }

  await prisma.document.update({
    where: { id: documentId },
    data: { lockedById: null, lockedAt: null },
  });

  return { data: { documentId, lockedById: null, lockedAt: null } };
};

export const deleteVersion = async (id: string, tenantId: string) => {
  const version = await prisma.documentVersion.findFirst({
    where: { id, tenantId },
  });

  if (!version) {
    return { error: "NOT_FOUND" };
  }

  await prisma.documentVersion.delete({ where: { id } });
  return { data: true };
};

export const getApprovals = async (documentId: string, tenantId: string) => {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, tenantId },
  });

  if (!doc) {
    return { error: "NOT_FOUND" };
  }

  const approvals = await prisma.documentApproval.findMany({
    where: { documentId, tenantId },
    orderBy: { createdAt: "desc" },
    include: {
      reviewer: { select: { id: true, name: true, avatarUrl: true } },
      requester: { select: { id: true, name: true, avatarUrl: true } },
    },
  });

  return { data: approvals };
};

export const requestApproval = async (params: {
  tenantId: string;
  userId: string;
  documentId: string;
  versionNumber: number;
  reviewerId?: string | null;
  reviewerRole?: string | null;
}) => {
  const { tenantId, userId, ...body } = params;

  const doc = await prisma.document.findFirst({
    where: { id: body.documentId, tenantId },
  });

  if (!doc) {
    return { error: "NOT_FOUND" };
  }

  const version = await prisma.documentVersion.findUnique({
    where: {
      documentId_versionNumber: {
        documentId: body.documentId,
        versionNumber: body.versionNumber,
      },
    },
  });

  if (!version) {
    return { error: "VERSION_NOT_FOUND" };
  }

  const approval = await prisma.documentApproval.create({
    data: {
      tenantId,
      documentId: body.documentId,
      versionNumber: body.versionNumber,
      reviewerId: body.reviewerId ?? null,
      reviewerRole: body.reviewerRole ?? null,
      requestedBy: userId,
    },
    include: {
      reviewer: { select: { id: true, name: true, avatarUrl: true } },
      requester: { select: { id: true, name: true, avatarUrl: true } },
    },
  });

  return { data: approval };
};

export const updateApproval = async (
  id: string,
  tenantId: string,
  userId: string,
  data: Record<string, unknown>,
) => {
  const existing = await prisma.documentApproval.findFirst({
    where: { id, tenantId },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updateData: Record<string, any> = {
    status: data.status,
  };

  if (data.comments !== undefined) updateData.comments = data.comments;
  if (data.stampLabel !== undefined) updateData.stampLabel = data.stampLabel;

  if (["approved", "rejected", "revise"].includes(String(data.status))) {
    updateData.reviewedAt = new Date();
    updateData.reviewerId = userId;
  }

  const updated = await prisma.documentApproval.update({
    where: { id },
    data: updateData,
    include: {
      reviewer: { select: { id: true, name: true, avatarUrl: true } },
      requester: { select: { id: true, name: true, avatarUrl: true } },
    },
  });

  return { data: updated };
};
