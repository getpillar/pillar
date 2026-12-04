import { prisma, type Prisma } from "@pillar/database";
import { calculatePermitStatus } from "@/modules/permits/domain/permit.rules.js";
import {
  resolveRestrictedProjectIds,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";
import type {
  CreatePermitInput,
  UpdatePermitInput,
  ApprovePermitInput,
  PermitQueryInput,
  ExpiringPermitQueryInput,
} from "@pillar/shared";

export const getProjectPermits = async (
  projectId: string,
  tenantId: string,
  query: PermitQueryInput = {},
) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;
  const { status, search, permitType } = query;

  const where: Prisma.PermitWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(status && { status }),
    ...(permitType && { permitType }),
    ...(search && {
      OR: [
        { permitType: { contains: search, mode: "insensitive" } },
        { permitNumber: { contains: search, mode: "insensitive" } },
        { issuingAgency: { contains: search, mode: "insensitive" } },
        { notes: { contains: search, mode: "insensitive" } },
      ],
    }),
  };

  const [permits, total] = await Promise.all([
    prisma.permit.findMany({
      where,
      orderBy: [{ status: "asc" }, { expiresAt: "asc" }],
      skip,
      take: limit,
    }),
    prisma.permit.count({ where }),
  ]);

  const now = new Date();
  const enriched = permits.map((permit) => {
    const statusMetrics = calculatePermitStatus(
      {
        expiresAt: permit.expiresAt,
        reminderDays: permit.reminderDays,
      },
      now,
    );

    return {
      ...permit,
      ...statusMetrics,
    };
  });

  return {
    data: enriched,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getPermitById = async (id: string, tenantId: string) => {
  const permit = await prisma.permit.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { project: { select: { id: true, name: true } } },
  });

  if (!permit) {
    return { error: "NOT_FOUND" as const };
  }

  const now = new Date();
  const statusMetrics = calculatePermitStatus(
    {
      expiresAt: permit.expiresAt,
      reminderDays: permit.reminderDays,
    },
    now,
  );

  return {
    data: {
      ...permit,
      ...statusMetrics,
    },
  };
};

export const createPermit = async (
  params: CreatePermitInput & { tenantId: string },
) => {
  const { tenantId, projectId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });
  if (!project) {
    return { error: "PROJECT_NOT_FOUND" as const };
  }

  const permit = await prisma.permit.create({
    data: {
      tenantId,
      projectId,
      permitType: body.permitType,
      permitNumber: body.permitNumber,
      issuingAgency: body.issuingAgency,
      fees: body.fees != null ? body.fees : undefined,
      notes: body.notes,
      applicationUrl: body.applicationUrl || undefined,
      reminderDays: body.reminderDays ?? 30,
      submittedAt: body.submittedAt ? new Date(body.submittedAt) : undefined,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
    },
  });

  return { data: permit };
};

export const updatePermit = async (
  id: string,
  tenantId: string,
  body: UpdatePermitInput,
) => {
  const updateData: Prisma.PermitUpdateManyMutationInput = {};

  if (body.permitType !== undefined) updateData.permitType = body.permitType;
  if (body.permitNumber !== undefined)
    updateData.permitNumber = body.permitNumber;
  if (body.issuingAgency !== undefined)
    updateData.issuingAgency = body.issuingAgency;
  if (body.fees !== undefined) updateData.fees = body.fees;
  if (body.notes !== undefined) updateData.notes = body.notes;
  if (body.applicationUrl !== undefined)
    updateData.applicationUrl = body.applicationUrl || null;
  if (body.approvalUrl !== undefined)
    updateData.approvalUrl = body.approvalUrl || null;
  if (body.reminderDays !== undefined)
    updateData.reminderDays = body.reminderDays;

  if (body.submittedAt !== undefined) {
    updateData.submittedAt = body.submittedAt
      ? new Date(body.submittedAt)
      : null;
  }
  if (body.approvedAt !== undefined) {
    updateData.approvedAt = body.approvedAt ? new Date(body.approvedAt) : null;
  }
  if (body.expiresAt !== undefined) {
    updateData.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
  }

  if (body.status !== undefined) {
    updateData.status = body.status;
    if (body.status === "under_review") {
      updateData.reviewStarted = new Date();
    }
  }

  const result = await prisma.permit.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.permit.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { project: { select: { id: true, name: true } } },
  });

  return { data: updated };
};

export const submitPermit = async (id: string, tenantId: string) => {
  const result = await prisma.permit.updateMany({
    where: { id, tenantId, status: "pending", deletedAt: null },
    data: { status: "submitted", submittedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" as const };
  }

  const updated = await prisma.permit.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  return { data: updated };
};

export const approvePermit = async (
  id: string,
  tenantId: string,
  body: ApprovePermitInput = {},
) => {
  const updateData: Prisma.PermitUpdateManyMutationInput = {
    status: "approved",
    approvedAt: new Date(),
  };

  if (body.permitNumber) {
    updateData.permitNumber = body.permitNumber;
  }
  if (body.expiresAt) {
    updateData.expiresAt = new Date(body.expiresAt);
  }

  const result = await prisma.permit.updateMany({
    where: {
      id,
      tenantId,
      status: { in: ["submitted", "under_review"] },
      deletedAt: null,
    },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "INVALID_STATE" as const };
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
    return { error: "NOT_FOUND" as const };
  }

  return { data: true };
};

export const getExpiringPermits = async (
  tenantId: string,
  query: ExpiringPermitQueryInput = {},
  accessScope?: ProjectAccessScope,
) => {
  const days = Math.min(365, Math.max(1, Number(query.days) || 60));
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const skip = (page - 1) * limit;

  const now = new Date();
  const thresholdDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );

  const where: Prisma.PermitWhereInput = {
    tenantId,
    status: "approved",
    expiresAt: { lte: thresholdDate },
    deletedAt: null,
    ...(allowedProjectIds !== undefined && {
      projectId: { in: allowedProjectIds },
    }),
  };

  const [expiring, total] = await Promise.all([
    prisma.permit.findMany({
      where,
      include: { project: { select: { id: true, name: true } } },
      orderBy: { expiresAt: "asc" },
      skip,
      take: limit,
    }),
    prisma.permit.count({ where }),
  ]);

  const enriched = expiring.map((p) => {
    const statusMetrics = calculatePermitStatus(
      {
        expiresAt: p.expiresAt,
        reminderDays: p.reminderDays,
      },
      now,
    );

    return {
      ...p,
      ...statusMetrics,
    };
  });

  return {
    data: enriched,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};
