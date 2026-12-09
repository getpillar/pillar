import { runInTransaction, prisma } from "@pillar/database";
import {
  MoneyDecimal,
  ReleaseConditionSchema,
  formatMoneyFixed,
  toMoneyNumber,
  type DecimalInput,
  type ReleaseCondition,
} from "@pillar/shared";
import { cacheService } from "@/plugins/cache.plugin.js";
import { checkSegregationOfDuties } from "@/common/services/financial-controls.service.js";
import {
  resolveRestrictedProjectIds,
  resolveScopedProjectFilter,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";

export interface NormalizedReleaseCondition {
  condition: string;
  met: boolean;
  metAt?: string;
}

export interface RequestRetainageReleaseInput {
  releaseAmount: DecimalInput;
  releaseDate: string | Date;
  releaseReason: string;
  notes?: string;
  conditions?: Array<ReleaseCondition | string>;
}

/**
 * Normalizes retainage release conditions into the canonical
 * `{ condition: string, met: boolean, metAt?: string }[]` structure.
 * Legacy bare string entries fail closed with `met: false` so they cannot
 * silently bypass condition enforcement.
 */
function normalizeReleaseConditions(
  rawConditions: unknown,
): NormalizedReleaseCondition[] {
  if (!Array.isArray(rawConditions)) {
    return [];
  }

  const normalized: NormalizedReleaseCondition[] = [];
  for (const item of rawConditions) {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed) {
        normalized.push({ condition: trimmed, met: false });
      }
      continue;
    }

    const parsed = ReleaseConditionSchema.safeParse(item);
    if (!parsed.success) {
      continue;
    }

    const { condition, met, metAt } = parsed.data;
    const metAtIso =
      metAt instanceof Date
        ? metAt.toISOString()
        : typeof metAt === "string" && metAt.trim() !== ""
          ? metAt
          : undefined;

    normalized.push({
      condition,
      met,
      ...(metAtIso !== undefined ? { metAt: metAtIso } : {}),
    });
  }

  return normalized;
}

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
    totalHeld: toMoneyNumber(result._sum.retainedAmount, 2),
    totalReleased: toMoneyNumber(result._sum.releasedAmount, 2),
    currentBalance: toMoneyNumber(result._sum.balanceHeld, 2),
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
  const retainedAmountNum = toMoneyNumber(params.retainedAmount, 2);

  const record = await prisma.retainageRecord.create({
    data: {
      tenantId: params.tenantId,
      projectId: params.projectId,
      subcontractorId: params.subcontractorId,
      vendorId: params.vendorId,
      paymentApplicationId: params.paymentApplicationId,
      retainagePercent: toMoneyNumber(params.retainagePercent, 2),
      grossAmount: toMoneyNumber(params.grossAmount, 2),
      retainedAmount: retainedAmountNum,
      createdBy: params.userId,
      balanceHeld: retainedAmountNum,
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
  data: RequestRetainageReleaseInput,
) => {
  return await runInTransaction(async (tx) => {
    const lock = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "retainage_records" 
      WHERE id = ${id} AND "tenantId" = ${tenantId} 
      FOR UPDATE
    `;

    if (!lock || lock.length === 0) {
      return { error: "NOT_FOUND" as const };
    }

    const record = await tx.retainageRecord.findUnique({
      where: { id, tenantId },
    });

    if (!record || record.deletedAt) {
      return { error: "NOT_FOUND" as const };
    }

    const pendingReleases = await tx.retainageRelease.aggregate({
      where: { retainageRecordId: id, status: "pending", deletedAt: null },
      _sum: { releaseAmount: true },
    });

    const totalPending = MoneyDecimal.from(
      pendingReleases._sum.releaseAmount,
    ).round(2);
    const requestedAmount = MoneyDecimal.from(data.releaseAmount).round(2);
    const balanceHeld = MoneyDecimal.from(record.balanceHeld).round(2);

    if (requestedAmount.plus(totalPending).gt(balanceHeld)) {
      return {
        error: "INSUFFICIENT_BALANCE" as const,
        message:
          "Requested release amount plus pending releases exceeds available retainage balance held",
      };
    }

    const normalizedConditions = normalizeReleaseConditions(data.conditions);

    const release = await tx.retainageRelease.create({
      data: {
        tenantId,
        retainageRecordId: id,
        releaseAmount: requestedAmount.toNumber(2),
        releaseDate:
          data.releaseDate instanceof Date
            ? data.releaseDate
            : new Date(data.releaseDate),
        releaseReason: String(data.releaseReason),
        status: "pending",
        requestedBy: userId,
        notes: data.notes ? String(data.notes) : undefined,
        conditions: normalizedConditions.map((c) => ({ ...c })),
      },
    });

    return { data: release };
  });
};

export const updateRetainageReleaseConditions = async (
  releaseId: string,
  tenantId: string,
  conditions: ReleaseCondition[],
) => {
  const release = await prisma.retainageRelease.findUnique({
    where: { id: releaseId, tenantId },
  });

  if (!release || release.deletedAt) {
    return { error: "NOT_FOUND" as const };
  }

  if (release.status !== "pending") {
    return {
      error: "BAD_REQUEST" as const,
      message: "Conditions can only be updated while release is pending.",
    };
  }

  const normalizedConditions = normalizeReleaseConditions(conditions);

  const updated = await prisma.retainageRelease.update({
    where: { id: releaseId },
    data: {
      conditions: normalizedConditions.map((c) => ({ ...c })),
    },
  });

  return { data: updated };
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

    const sodCheck = await checkSegregationOfDuties(tx, {
      tenantId,
      domain: "payouts",
      creatorId: release.requestedBy,
      approverId: userId,
      amount: release.releaseAmount,
      entityLabel: "retainage release",
    });

    if (!sodCheck.allowed) {
      return {
        error: "SOD_VIOLATION" as const,
        message: sodCheck.message,
      };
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
    const conditions = normalizeReleaseConditions(release.conditions);
    const unmet = conditions.filter((c) => !c.met).map((c) => c.condition);

    if (unmet.length > 0 && !bypassConditions) {
      return {
        error: "UNMET_CONDITIONS" as const,
        unmetConditions: unmet,
      };
    }

    // Concurrency / Over-release check: releaseAmount must not exceed current balanceHeld
    const currentBalanceDec = MoneyDecimal.from(record.balanceHeld).round(2);
    const releaseAmountDec = MoneyDecimal.from(release.releaseAmount).round(2);

    if (releaseAmountDec.gt(currentBalanceDec)) {
      return {
        error: "INSUFFICIENT_BALANCE" as const,
        message: `Cannot approve release: Release amount ($${formatMoneyFixed(releaseAmountDec, 2)}) exceeds available balance held ($${formatMoneyFixed(currentBalanceDec, 2)}).`,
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

    const newReleasedAmountDec = MoneyDecimal.from(record.releasedAmount)
      .plus(releaseAmountDec)
      .round(2);
    const newBalanceHeldDec = MoneyDecimal.from(record.retainedAmount)
      .minus(newReleasedAmountDec)
      .round(2);

    let newStatus = "partially_released";
    if (newBalanceHeldDec.lte(0)) {
      newStatus = "released";
    }

    const updatedRecord = await tx.retainageRecord.update({
      where: { id: record.id },
      data: {
        releasedAmount: newReleasedAmountDec.toNumber(2),
        balanceHeld: newBalanceHeldDec.toNumber(2),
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
    if (
      result.error === "INSUFFICIENT_BALANCE" ||
      result.error === "SOD_VIOLATION"
    ) {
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
  const overallBucketsDec = {
    under30Days: MoneyDecimal.zero(),
    days30To60: MoneyDecimal.zero(),
    days61To90: MoneyDecimal.zero(),
    over90Days: MoneyDecimal.zero(),
    totalHeld: MoneyDecimal.zero(),
  };

  const groupMap = new Map<
    string,
    {
      entityId: string;
      entityName: string;
      type: "subcontractor" | "vendor" | "general";
      buckets: {
        under30Days: MoneyDecimal;
        days30To60: MoneyDecimal;
        days61To90: MoneyDecimal;
        over90Days: MoneyDecimal;
        totalHeld: MoneyDecimal;
      };
      recordCount: number;
    }
  >();

  for (const rec of records) {
    const balanceDec = MoneyDecimal.from(rec.balanceHeld).round(2);
    if (balanceDec.lte(0)) continue;

    const ageDays = Math.floor(
      (now - new Date(rec.createdAt).getTime()) / (1000 * 60 * 60 * 24),
    );

    let bucketKey: keyof typeof overallBucketsDec = "under30Days";
    if (ageDays > 90) bucketKey = "over90Days";
    else if (ageDays > 60) bucketKey = "days61To90";
    else if (ageDays > 30) bucketKey = "days30To60";

    overallBucketsDec[bucketKey] =
      overallBucketsDec[bucketKey].plus(balanceDec);
    overallBucketsDec.totalHeld = overallBucketsDec.totalHeld.plus(balanceDec);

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
          under30Days: MoneyDecimal.zero(),
          days30To60: MoneyDecimal.zero(),
          days61To90: MoneyDecimal.zero(),
          over90Days: MoneyDecimal.zero(),
          totalHeld: MoneyDecimal.zero(),
        },
        recordCount: 0,
      };
      groupMap.set(entityId, group);
    }

    group.buckets[bucketKey] = group.buckets[bucketKey].plus(balanceDec);
    group.buckets.totalHeld = group.buckets.totalHeld.plus(balanceDec);
    group.recordCount += 1;
  }

  const overallBuckets = {
    under30Days: overallBucketsDec.under30Days.toNumber(2),
    days30To60: overallBucketsDec.days30To60.toNumber(2),
    days61To90: overallBucketsDec.days61To90.toNumber(2),
    over90Days: overallBucketsDec.over90Days.toNumber(2),
    totalHeld: overallBucketsDec.totalHeld.toNumber(2),
  };

  const allGroups = Array.from(groupMap.values()).map((g) => ({
    entityId: g.entityId,
    entityName: g.entityName,
    type: g.type,
    buckets: {
      under30Days: g.buckets.under30Days.toNumber(2),
      days30To60: g.buckets.days30To60.toNumber(2),
      days61To90: g.buckets.days61To90.toNumber(2),
      over90Days: g.buckets.over90Days.toNumber(2),
      totalHeld: g.buckets.totalHeld.toNumber(2),
    },
    recordCount: g.recordCount,
  }));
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
