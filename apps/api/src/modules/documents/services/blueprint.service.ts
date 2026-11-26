import { prisma } from "@pillar/database";
import type { UpdateBlueprintPinInput } from "@pillar/shared";

export const getApprovedBlueprints = async (
  projectId: string,
  tenantId: string,
) => {
  const approvedVersions = await prisma.documentVersion.findMany({
    where: {
      tenantId,
      deletedAt: null,
      document: {
        projectId,
        deletedAt: null,
        approvals: {
          some: {
            status: "approved",
            deletedAt: null,
            stampLabel: {
              contains: "Approved",
              mode: "insensitive",
            },
          },
        },
      },
    },
    include: {
      document: {
        select: {
          name: true,
          project: { select: { name: true } },
          approvals: {
            where: {
              status: "approved",
              stampLabel: {
                contains: "Approved",
                mode: "insensitive",
              },
              deletedAt: null,
            },
            orderBy: {
              reviewedAt: "desc",
            },
            take: 1,
          },
        },
      },
    },
    orderBy: {
      versionNumber: "desc",
    },
    take: 50,
  });

  const formatted = approvedVersions.map((v) => ({
    id: v.id,
    documentId: v.documentId,
    documentVersionId: v.id,
    versionNumber: v.versionNumber,
    fileName: v.fileName,
    storagePath: v.storagePath,
    mimeType: v.mimeType,
    sizeBytes: v.sizeBytes ? Number(v.sizeBytes) : null,
    stampLabel: v.document.approvals[0]?.stampLabel || null,
    projectId,
    projectName: v.document.project?.name || "",
    approvedAt: v.document.approvals[0]?.reviewedAt || null,
  }));

  return { data: formatted };
};

export const getBlueprintPins = async (
  documentVersionId: string,
  tenantId: string,
) => {
  const pins = await prisma.blueprintPin.findMany({
    where: {
      tenantId,
      documentVersionId,
      deletedAt: null,
    },
    orderBy: {
      createdAt: "desc",
    },
    take: 500,
  });

  return { data: pins };
};

export const createBlueprintPin = async (params: {
  tenantId: string;
  userId: string;
  documentVersionId: string;
  pageNumber: number;
  xPercent: number;
  yPercent: number;
  label?: string | null;
  linkedEntityId?: string | null;
  linkedEntityType?: string | null;
}) => {
  const { tenantId, userId, ...data } = params;

  const pin = await prisma.blueprintPin.create({
    data: {
      tenantId,
      createdBy: userId,
      ...data,
      label: data.label ? String(data.label) : "",
    },
  });

  return { data: pin };
};

export const updateBlueprintPin = async (
  id: string,
  tenantId: string,
  data: UpdateBlueprintPinInput,
) => {
  const existing = await prisma.blueprintPin.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  const pin = await prisma.blueprintPin.update({
    where: { id, tenantId },
    data,
  });

  return { data: pin };
};

export const deleteBlueprintPin = async (id: string, tenantId: string) => {
  const existing = await prisma.blueprintPin.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  await prisma.blueprintPin.update({
    where: { id, tenantId },
    data: { deletedAt: new Date() },
  });

  return { data: true };
};
