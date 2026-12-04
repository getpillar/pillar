import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import {
  getScopeCacheSuffix,
  resolveRestrictedProjectIds,
  resolveScopedProjectFilter,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";
import type {
  EquipmentUtilizationSummaryResponse,
  EquipmentIdleCostItem,
  EquipmentUtilizationSummary,
  EquipmentCategoryCostSummary,
  EquipmentCategory,
  EquipmentStatus,
} from "@pillar/shared";

const DEFAULT_CATEGORY_DAILY_RATES: ReadonlyMap<string, number> = new Map([
  ["heavy_equipment", 500],
  ["vehicle", 150],
  ["electronics", 100],
  ["tool", 50],
  ["safety", 40],
  ["other", 100],
]);

function getDailyRate(
  category: string,
  purchasePrice?: number | null,
  depreciationRate?: number | null,
): number {
  if (
    purchasePrice &&
    purchasePrice > 0 &&
    depreciationRate &&
    depreciationRate > 0
  ) {
    const annualDepreciation = purchasePrice * (depreciationRate / 100);
    const calculatedDaily = Math.round((annualDepreciation / 365) * 100) / 100;
    if (calculatedDaily > 0) return calculatedDaily;
  }
  return DEFAULT_CATEGORY_DAILY_RATES.get(category) ?? 100;
}

export const getEquipmentUtilizationSummary = async (
  tenantId: string,
  query?: { projectId?: string; days?: number; category?: string },
  accessScope?: ProjectAccessScope,
): Promise<{ data: EquipmentUtilizationSummaryResponse }> => {
  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );
  const projectFilter = resolveScopedProjectFilter(
    query?.projectId,
    allowedProjectIds,
  );

  const cacheKey = cacheService.generateListCacheKey(
    "equipment-utilization",
    tenantId,
    {
      ...(query as Record<string, unknown> | undefined),
      ...(allowedProjectIds !== undefined && {
        scope: getScopeCacheSuffix(accessScope),
      }),
    },
  );

  const cached =
    await cacheService.get<EquipmentUtilizationSummaryResponse>(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const lookbackDays = query?.days && query.days > 0 ? Number(query.days) : 30;
  const now = new Date();
  const windowStart = new Date(
    now.getTime() - lookbackDays * 24 * 60 * 60 * 1000,
  );
  const windowEnd = now;

  const where: Record<string, unknown> = {
    tenantId,
    deletedAt: null,
    status: { notIn: ["retired"] },
  };

  if (projectFilter !== undefined) {
    where.currentProjectId = projectFilter;
  }
  if (query?.category) {
    where.category = query.category;
  }

  const equipmentList = await prisma.equipment.findMany({
    where,
    include: {
      currentProject: { select: { id: true, name: true } },
      assignments: {
        where: {
          deletedAt: null,
          checkedOutAt: { lte: windowEnd },
          OR: [{ checkedInAt: null }, { checkedInAt: { gte: windowStart } }],
        },
      },
    },
    orderBy: { category: "asc" },
  });

  const items: EquipmentIdleCostItem[] = [];
  const categoryMap = new Map<
    string,
    { total: number; idle: number; totalIdleCost: number; totalUtil: number }
  >();

  let totalFleetAssignedDays = 0;
  let totalFleetIdleCost = 0;
  let underutilizedCount = 0;

  for (const eq of equipmentList) {
    let rawAssignedDays = 0;

    for (const assignment of eq.assignments) {
      const start = new Date(
        Math.max(windowStart.getTime(), assignment.checkedOutAt.getTime()),
      );
      const end = new Date(
        Math.min(
          windowEnd.getTime(),
          assignment.checkedInAt
            ? assignment.checkedInAt.getTime()
            : windowEnd.getTime(),
        ),
      );

      const diffMs = end.getTime() - start.getTime();
      if (diffMs > 0) {
        const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        rawAssignedDays += days;
      }
    }

    const assignedDays = Math.min(lookbackDays, rawAssignedDays);
    const idleDays = Math.max(0, lookbackDays - assignedDays);
    const utilizationRate = Math.round((assignedDays / lookbackDays) * 100);
    const estimatedDailyRate = getDailyRate(
      eq.category,
      eq.purchasePrice ? Number(eq.purchasePrice) : null,
      eq.depreciationRate ? Number(eq.depreciationRate) : null,
    );
    const totalIdleCost = Math.round(idleDays * estimatedDailyRate);
    const isUnderutilized = utilizationRate < 40;

    if (isUnderutilized) {
      underutilizedCount++;
    }

    totalFleetAssignedDays += assignedDays;
    totalFleetIdleCost += totalIdleCost;

    const recommendation = isUnderutilized
      ? `Asset has ${utilizationRate}% utilization over ${lookbackDays} days (idle cost $${totalIdleCost.toLocaleString()}). Consider re-assigning to active project or off-renting.`
      : `Asset utilization is healthy (${utilizationRate}%).`;

    items.push({
      equipmentId: eq.id,
      assetTag: eq.assetTag,
      name: eq.name,
      category: eq.category as EquipmentCategory,
      status: eq.status as EquipmentStatus,
      currentProjectId: eq.currentProjectId,
      projectName: eq.currentProject?.name || null,
      assignedDays,
      idleDays,
      totalDays: lookbackDays,
      utilizationRate,
      estimatedDailyRate,
      totalIdleCost,
      isUnderutilized,
      recommendation,
    });

    const catKey = eq.category;
    const catData = categoryMap.get(catKey) || {
      total: 0,
      idle: 0,
      totalIdleCost: 0,
      totalUtil: 0,
    };
    catData.total++;
    if (idleDays > 0) catData.idle++;
    catData.totalIdleCost += totalIdleCost;
    catData.totalUtil += utilizationRate;
    categoryMap.set(catKey, catData);
  }

  const categoryBreakdown: EquipmentCategoryCostSummary[] = Array.from(
    categoryMap.entries(),
  ).map(([cat, data]) => ({
    category: cat as EquipmentCategory,
    totalCount: data.total,
    idleCount: data.idle,
    totalIdleCost: data.totalIdleCost,
    avgUtilizationRate:
      data.total > 0 ? Math.round(data.totalUtil / data.total) : 0,
  }));

  const totalEquipmentCount = equipmentList.length;
  const overallUtilizationRate =
    totalEquipmentCount > 0
      ? Math.round(
          (totalFleetAssignedDays / (totalEquipmentCount * lookbackDays)) * 100,
        )
      : 0;

  const summary: EquipmentUtilizationSummary = {
    lookbackDays,
    totalEquipmentCount,
    totalIdleCost: totalFleetIdleCost,
    overallUtilizationRate,
    underutilizedCount,
    categoryBreakdown,
  };

  const resultData = { summary, items };
  await cacheService.set(cacheKey, resultData, 300);

  return { data: resultData };
};
