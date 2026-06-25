import { prisma } from "@pillar/database";

export const getComparisonVersions = async (
  documentId: string,
  tenantId: string,
  versionA: number,
  versionB: number,
) => {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, tenantId },
    select: { id: true, name: true },
  });

  if (!doc) {
    return { error: "NOT_FOUND" };
  }

  const [verA, verB] = await Promise.all([
    prisma.documentVersion.findUnique({
      where: {
        documentId_versionNumber: { documentId, versionNumber: versionA },
      },
      include: {
        uploader: { select: { id: true, name: true } },
      },
    }),
    prisma.documentVersion.findUnique({
      where: {
        documentId_versionNumber: { documentId, versionNumber: versionB },
      },
      include: {
        uploader: { select: { id: true, name: true } },
      },
    }),
  ]);

  if (!verA || !verB) {
    return { error: "VERSIONS_NOT_FOUND" };
  }

  return {
    data: {
      documentId,
      documentName: doc.name,
      versionA: {
        ...verA,
        sizeBytes: verA.sizeBytes ? Number(verA.sizeBytes) : null,
      },
      versionB: {
        ...verB,
        sizeBytes: verB.sizeBytes ? Number(verB.sizeBytes) : null,
      },
    },
  };
};

export const getDocumentVersions = async (
  documentId: string,
  tenantId: string,
) => {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, tenantId },
  });

  if (!doc) {
    return { error: "NOT_FOUND" };
  }

  const versions = await prisma.documentVersion.findMany({
    where: { documentId, tenantId },
    orderBy: { versionNumber: "desc" },
    select: {
      id: true,
      versionNumber: true,
      fileName: true,
      changeNotes: true,
      createdAt: true,
      uploader: { select: { id: true, name: true } },
    },
    take: 50,
  });

  return { data: versions };
};
