import { prisma } from "@pillar/database";
import { calculatePermitStatus } from "@/modules/permits/domain/permit.rules.js";

export const getProjectPermits = async (
  projectId: string,
  tenantId: string,
  query: Record<string, string>,
) => {
  const { status } = query;

  const permits = await prisma.permit.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      ...(status && { status }),
    },
    orderBy: [{ status: "asc" }, { expiresAt: "asc" }],
    take: 50,
  });

  const now = new Date();
  const enriched = permits.map((permit) => {
    const status = calculatePermitStatus(
      {
        expiresAt: permit.expiresAt,
        reminderDays: permit.reminderDays,
      },
      now,
    );

    return {
      ...permit,
      ...status,
    };
  });

  return { data: enriched };
};

export const getPermitById = async (id: string, tenantId: string) => {
  const permit = await prisma.permit.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { project: { select: { id: true, name: true } } },
  });

  if (!permit) {
    return { error: "NOT_FOUND" };
  }

  return { data: permit };
};

export const createPermit = async (params: {
  tenantId: string;
  projectId: string;
  permitType: string;
  [key: string]: unknown;
}) => {
  const { tenantId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: params.projectId, tenantId },
  });
  if (!project) {
    return { error: "PROJECT_NOT_FOUND" };
  }

  const permit = await prisma.permit.create({
    data: {
      ...body,
      tenantId,
      projectId: params.projectId,
      permitType: params.permitType,
      submittedAt: body.submittedAt
        ? new Date(body.submittedAt as string)
        : undefined,
      expiresAt: body.expiresAt
        ? new Date(body.expiresAt as string)
        : undefined,
    },
  });

  return { data: permit };
};

export const updatePermit = async (
  id: string,
  tenantId: string,
  body: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...body };

  if (body.submittedAt)
    updateData.submittedAt = new Date(body.submittedAt as string);
  if (body.approvedAt)
    updateData.approvedAt = new Date(body.approvedAt as string);
  if (body.expiresAt) updateData.expiresAt = new Date(body.expiresAt as string);

  if (body.status === "under_review") {
    updateData.reviewStarted = new Date();
  }

  const result = await prisma.permit.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.permit.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  return { data: updated };
};

export const submitPermit = async (id: string, tenantId: string) => {
  const result = await prisma.permit.updateMany({
    where: { id, tenantId, status: "pending", deletedAt: null },
    data: { status: "submitted", submittedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.permit.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  return { data: updated };
};

export const approvePermit = async (
  id: string,
  tenantId: string,
  body: { permitNumber?: string; expiresAt?: string },
) => {
  const result = await prisma.permit.updateMany({
    where: {
      id,
      tenantId,
      status: { in: ["submitted", "under_review"] },
      deletedAt: null,
    },
    data: {
      status: "approved",
      approvedAt: new Date(),
      ...(body.permitNumber && { permitNumber: body.permitNumber }),
      ...(body.expiresAt && { expiresAt: new Date(body.expiresAt) }),
    },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" };
  }

  const updated = await prisma.permit.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  return { data: updated };
};

export const deletePermit = async (id: string, tenantId: string) => {
  const result = await prisma.permit.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const getExpiringPermits = async (tenantId: string) => {
  const now = new Date();
  const sixtyDaysFromNow = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);

  const expiring = await prisma.permit.findMany({
    where: {
      tenantId,
      status: "approved",
      expiresAt: { lte: sixtyDaysFromNow },
      deletedAt: null,
    },
    include: { project: { select: { id: true, name: true } } },
    orderBy: { expiresAt: "asc" },
    take: 50,
  });

  const enriched = expiring.map((p) => {
    const status = calculatePermitStatus(
      {
        expiresAt: p.expiresAt,
        reminderDays: p.reminderDays,
      },
      now,
    );

    return {
      ...p,
      ...status,
    };
  });

  return { data: enriched };
};
