import { runInTransaction, prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import {
  resolveRestrictedProjectIds,
  resolveScopedProjectFilter,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";

export const getProjectRetainageRecords = async (
  projectId: string,
  tenantId: string,
  options?: { page?: number; limit?: number },
) => {
  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
  const skip = (page - 1) * limit;

  const records = await prisma.retainageRecord.findMany({
    where: { projectId, tenantId, deletedAt: null },
    include: {
      releases: { where: { deletedAt: null } },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    skip,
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
    where: { projectId, tenantId, deletedAt: null },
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
  const record = await prisma.retainageRecord.findFirst({
    where: { id, tenantId, deletedAt: null },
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
      SELECT id FROM "retainage_records" 
      WHERE id = ${id} AND "tenantId" = ${tenantId} 
      FOR UPDATE
    `;

    if (!lock || lock.length === 0) {
      return { error: "NOT_FOUND" };
    }

    const record = await tx.retainageRecord.findUnique({
      where: { id, tenantId },
    });

    if (!record || record.deletedAt) {
      return { error: "NOT_FOUND" };
    }

    const pendingReleases = await tx.retainageRelease.aggregate({
      where: { retainageRecordId: id, status: "pending", deletedAt: null },
      _sum: { releaseAmount: true },
    });

    const totalPending = Number(pendingReleases._sum.releaseAmount || 0);
    const requestedAmount = Number(data.releaseAmount);

    if (requestedAmount + totalPending > Number(record.balanceHeld)) {
      return {
        error: "INSUFFICIENT_BALANCE",
        message:
          "Requested release amount plus pending releases exceeds available retainage balance held",
      };
    }

    const release = await tx.retainageRelease.create({
      data: {
        tenantId,
        retainageRecordId: id,
        releaseAmount: requestedAmount,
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
  bypassConditions?: boolean,
) => {
  const result = await runInTransaction(async (tx) => {
    const release = await tx.retainageRelease.findUnique({
      where: { id: releaseId, tenantId },
    });

    if (!release || release.deletedAt) {
      return { error: "NOT_FOUND" as const };
    }

    if (release.status !== "pending") {
      return { error: "BAD_REQUEST" as const };
    }

    // Lock parent RetainageRecord for update to prevent concurrent balance calculation race conditions
    const lock = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "retainage_records"
      WHERE id = ${release.retainageRecordId} AND "tenantId" = ${tenantId}
      FOR UPDATE
    `;

    if (!lock || lock.length === 0) {
      return { error: "NOT_FOUND" as const };
    }

    const record = await tx.retainageRecord.findUnique({
      where: { id: release.retainageRecordId, tenantId },
    });

    if (!record || record.deletedAt) {
      return { error: "NOT_FOUND" as const };
    }

    // Enforce Release Condition Validation (e.g. Lien waivers, final inspections, punch list)
    const conditions =
      (release.conditions as Array<{ condition: string; met: boolean }>) || [];
    const unmet = conditions.filter((c) => !c.met).map((c) => c.condition);

    if (unmet.length > 0 && !bypassConditions) {
      return {
        error: "UNMET_CONDITIONS" as const,
        unmetConditions: unmet,
      };
    }

    // Concurrency / Over-release check: releaseAmount must not exceed current balanceHeld
    const currentBalance = Number(record.balanceHeld);
    const releaseAmount = Number(release.releaseAmount);

    if (releaseAmount > currentBalance) {
      return {
        error: "INSUFFICIENT_BALANCE" as const,
        message: `Cannot approve release: Release amount ($${releaseAmount}) exceeds available balance held ($${currentBalance}).`,
      };
    }

    const approvedRelease = await tx.retainageRelease.update({
      where: { id: releaseId },
      data: {
        status: "approved",
        approvedBy: userId,
        approvedAt: new Date(),
      },
    });

    const newReleasedAmount = Number(record.releasedAmount) + releaseAmount;
    const newBalanceHeld = Number(record.retainedAmount) - newReleasedAmount;

    let newStatus = "partially_released";
    if (newBalanceHeld <= 0) {
      newStatus = "released";
    }

    const updatedRecord = await tx.retainageRecord.update({
      where: { id: record.id },
      data: {
        releasedAmount: newReleasedAmount,
        balanceHeld: newBalanceHeld,
        status: newStatus,
      },
    });

    return {
      release: approvedRelease,
      record: updatedRecord,
      projectId: record.projectId,
    };
  });

  if ("error" in result) {
    if (result.error === "UNMET_CONDITIONS") {
      return {
        error: result.error,
        unmetConditions: result.unmetConditions,
      };
    }
    if (result.error === "INSUFFICIENT_BALANCE") {
      return {
        error: result.error,
        message: result.message,
      };
    }
    return { error: result.error };
  }

  await cacheService.del(
    `tenant:${tenantId}:project:${result.projectId}:retainage_summary`,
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

export interface RetainageAgingReportOptions {
  projectId?: string;
  page?: number;
  limit?: number;
}

export const getRetainageAgingReport = async (
  tenantId: string,
  projectIdOrOptions?: string | RetainageAgingReportOptions,
  accessScope?: ProjectAccessScope,
) => {
  let projectId: string | undefined;
  let page = 1;
  let limit = 50;

  if (typeof projectIdOrOptions === "string") {
    projectId = projectIdOrOptions;
  } else if (projectIdOrOptions && typeof projectIdOrOptions === "object") {
    projectId = projectIdOrOptions.projectId;
    if (projectIdOrOptions.page && projectIdOrOptions.page >= 1) {
      page = Math.floor(projectIdOrOptions.page);
    }
    if (projectIdOrOptions.limit && projectIdOrOptions.limit >= 1) {
      limit = Math.min(Math.floor(projectIdOrOptions.limit), 100);
    }
  }

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );
  const projectFilter = resolveScopedProjectFilter(
    projectId,
    allowedProjectIds,
  );

  const where: Record<string, unknown> = {
    tenantId,
    deletedAt: null,
    status: { in: ["held", "partially_released"] },
  };

  if (projectFilter !== undefined) {
    where.projectId = projectFilter;
  }

  const records = await prisma.retainageRecord.findMany({
    where,
    orderBy: { createdAt: "asc" },
    take: 500,
  });

  // Extract unique subcontractor and vendor IDs to batch-fetch real names
  const subcontractorIds = Array.from(
    new Set(
      records
        .map((r) => r.subcontractorId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const vendorIds = Array.from(
    new Set(
      records.map((r) => r.vendorId).filter((id): id is string => Boolean(id)),
    ),
  );

  const [subcontractors, vendors] = await Promise.all([
    subcontractorIds.length > 0
      ? prisma.subcontractor.findMany({
          where: { id: { in: subcontractorIds }, tenantId },
          select: { id: true, companyName: true, contactName: true },
        })
      : [],
    vendorIds.length > 0
      ? prisma.vendor.findMany({
          where: { id: { in: vendorIds }, tenantId },
          select: { id: true, companyName: true, contactName: true },
        })
      : [],
  ]);

  const subMap = new Map(
    subcontractors.map((s) => [
      s.id,
      s.companyName || s.contactName || `Subcontractor ${s.id.slice(0, 8)}`,
    ]),
  );
  const vendorMap = new Map(
    vendors.map((v) => [
      v.id,
      v.companyName || v.contactName || `Vendor ${v.id.slice(0, 8)}`,
    ]),
  );

  const now = Date.now();
  const overallBuckets = {
    under30Days: 0,
    days30To60: 0,
    days61To90: 0,
    over90Days: 0,
    totalHeld: 0,
  };

  const groupMap = new Map<
    string,
    {
      entityId: string;
      entityName: string;
      type: "subcontractor" | "vendor" | "general";
      buckets: typeof overallBuckets;
      recordCount: number;
    }
  >();

  for (const rec of records) {
    const balance = Number(rec.balanceHeld || 0);
    if (balance <= 0) continue;

    const ageDays = Math.floor(
      (now - new Date(rec.createdAt).getTime()) / (1000 * 60 * 60 * 24),
    );

    let bucketKey: keyof typeof overallBuckets = "under30Days";
    if (ageDays > 90) bucketKey = "over90Days";
    else if (ageDays > 60) bucketKey = "days61To90";
    else if (ageDays > 30) bucketKey = "days30To60";

    overallBuckets[bucketKey] += balance;
    overallBuckets.totalHeld += balance;

    const entityId = rec.subcontractorId || rec.vendorId || "general_retainage";
    const entityType = rec.subcontractorId
      ? "subcontractor"
      : rec.vendorId
        ? "vendor"
        : "general";
    const entityName = rec.subcontractorId
      ? subMap.get(rec.subcontractorId) ||
        `Subcontractor ${rec.subcontractorId.slice(0, 8)}`
      : rec.vendorId
        ? vendorMap.get(rec.vendorId) || `Vendor ${rec.vendorId.slice(0, 8)}`
        : "General Project Retainage";

    let group = groupMap.get(entityId);
    if (!group) {
      group = {
        entityId,
        entityName,
        type: entityType,
        buckets: {
          under30Days: 0,
          days30To60: 0,
          days61To90: 0,
          over90Days: 0,
          totalHeld: 0,
        },
        recordCount: 0,
      };
      groupMap.set(entityId, group);
    }

    group.buckets[bucketKey] += balance;
    group.buckets.totalHeld += balance;
    group.recordCount += 1;
  }

  const allGroups = Array.from(groupMap.values());
  const totalGroups = allGroups.length;
  const totalPages = Math.max(1, Math.ceil(totalGroups / limit));
  const offset = (page - 1) * limit;
  const paginatedGroups = allGroups.slice(offset, offset + limit);

  return {
    data: {
      overallBuckets,
      groups: paginatedGroups,
      pagination: {
        page,
        limit,
        totalGroups,
        totalPages,
        totalRecords: records.length,
      },
    },
  };
};
