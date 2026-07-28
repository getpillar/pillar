import { runInTransaction, prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

export const getProjectRetainageRecords = async (
  projectId: string,
  tenantId: string,
) => {
  const records = await prisma.retainageRecord.findMany({
    where: { projectId, tenantId },
    include: {
      releases: { where: { deletedAt: null } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return { data: records };
};

export const getProjectRetainageSummary = async (
  projectId: string,
  tenantId: string,
) => {
  const cacheKey = `tenant:${tenantId}:project:${projectId}:retainage_summary`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached as Record<string, unknown> };
  }

  const result = await prisma.retainageRecord.aggregate({
    where: { projectId, tenantId },
    _sum: {
      retainedAmount: true,
      releasedAmount: true,
      balanceHeld: true,
    },
  });

  const summary = {
    totalHeld: Number(result._sum.retainedAmount || 0),
    totalReleased: Number(result._sum.releasedAmount || 0),
    currentBalance: Number(result._sum.balanceHeld || 0),
  };

  await cacheService.set(cacheKey, summary, 60);

  return { data: summary };
};

export const getRetainageRecordById = async (id: string, tenantId: string) => {
  const record = await prisma.retainageRecord.findUnique({
    where: { id, tenantId },
    include: {
      releases: {
        orderBy: { createdAt: "desc" },
        where: { deletedAt: null },
      },
    },
  });

  if (!record) {
    return { error: "NOT_FOUND" };
  }

  return { data: record };
};

export const createRetainageRecord = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  subcontractorId?: string;
  vendorId?: string;
  paymentApplicationId?: string;
  retainagePercent: number | string;
  grossAmount: number | string;
  retainedAmount: number | string;
  periodFrom: string;
  periodTo: string;
  notes?: string;
}) => {
  const balanceHeld = Number(params.retainedAmount);

  const record = await prisma.retainageRecord.create({
    data: {
      tenantId: params.tenantId,
      projectId: params.projectId,
      subcontractorId: params.subcontractorId,
      vendorId: params.vendorId,
      paymentApplicationId: params.paymentApplicationId,
      retainagePercent: Number(params.retainagePercent),
      grossAmount: Number(params.grossAmount),
      retainedAmount: Number(params.retainedAmount),
      createdBy: params.userId,
      balanceHeld,
      periodFrom: new Date(params.periodFrom),
      periodTo: new Date(params.periodTo),
      status: "held",
      notes: params.notes ? String(params.notes) : undefined,
    },
  });

  await cacheService.del(
    `tenant:${params.tenantId}:project:${params.projectId}:retainage_summary`,
  );

  return { data: record };
};

export const requestRetainageRelease = async (
  id: string,
  tenantId: string,
  userId: string,
  data: Record<string, unknown>,
) => {
  return await runInTransaction(async (tx) => {
    const lock = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "RetainageRecord" 
      WHERE id = ${id} AND "tenantId" = ${tenantId} 
      FOR UPDATE
    `;

    if (!lock || lock.length === 0) {
      return { error: "NOT_FOUND" };
    }

    const record = await tx.retainageRecord.findUnique({
      where: { id, tenantId },
    });

    if (!record) {
      return { error: "NOT_FOUND" };
    }

    const pendingReleases = await tx.retainageRelease.aggregate({
      where: { retainageRecordId: id, status: "pending", deletedAt: null },
      _sum: { releaseAmount: true },
    });

    const totalPending = Number(pendingReleases._sum.releaseAmount || 0);

    if (
      Number(data.releaseAmount) + totalPending >
      Number(record.balanceHeld)
    ) {
      return { error: "BAD_REQUEST" };
    }

    const release = await tx.retainageRelease.create({
      data: {
        tenantId,
        retainageRecordId: id,
        releaseAmount: Number(data.releaseAmount),
        releaseDate: new Date(data.releaseDate as string),
        releaseReason: String(data.releaseReason),
        status: "pending",
        requestedBy: userId,
        notes: data.notes ? String(data.notes) : undefined,
        conditions: data.conditions ? (data.conditions as string[]) : [],
      },
    });

    return { data: release };
  });
};

export const approveRetainageRelease = async (
  releaseId: string,
  tenantId: string,
  userId: string,
) => {
  const release = await prisma.retainageRelease.findUnique({
    where: { id: releaseId, tenantId },
    include: { retainageRecord: true },
  });

  if (!release) {
    return { error: "NOT_FOUND" };
  }

  if (release.status !== "pending") {
    return { error: "BAD_REQUEST" };
  }

  const result = await runInTransaction(async (tx) => {
    const approvedRelease = await tx.retainageRelease.update({
      where: { id: releaseId },
      data: {
        status: "approved",
        approvedBy: userId,
        approvedAt: new Date(),
      },
    });

    const newReleasedAmount =
      Number(release.retainageRecord.releasedAmount) +
      Number(release.releaseAmount);
    const newBalanceHeld =
      Number(release.retainageRecord.retainedAmount) - newReleasedAmount;

    let newStatus = "partially_released";
    if (newBalanceHeld <= 0) {
      newStatus = "released";
    }

    const updatedRecord = await tx.retainageRecord.update({
      where: { id: release.retainageRecordId },
      data: {
        releasedAmount: newReleasedAmount,
        balanceHeld: newBalanceHeld,
        status: newStatus,
      },
    });

    return { release: approvedRelease, record: updatedRecord };
  });

  await cacheService.del(
    `tenant:${tenantId}:project:${release.retainageRecord.projectId}:retainage_summary`,
  );

  return { data: result.release };
};

export const markRetainageReleasePaid = async (
  releaseId: string,
  tenantId: string,
  data: { checkNumber?: string },
) => {
  const release = await prisma.retainageRelease.findUnique({
    where: { id: releaseId, tenantId },
  });

  if (!release) {
    return { error: "NOT_FOUND" };
  }

  if (release.status !== "approved") {
    return { error: "BAD_REQUEST" };
  }

  const updatedRelease = await prisma.retainageRelease.update({
    where: { id: releaseId },
    data: {
      status: "paid",
      paidAt: new Date(),
      checkNumber: data.checkNumber,
    },
  });

  return { data: updatedRelease };
};
