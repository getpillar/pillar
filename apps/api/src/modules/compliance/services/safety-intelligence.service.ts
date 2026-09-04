import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { generateSafetyRiskSnapshot } from "@/modules/compliance/domain/safety-risk.rules.js";

export const createSafetySnapshot = async (
  projectId: string,
  tenantId: string,
) => {
  const snapshot = await generateSafetyRiskSnapshot(
    prisma,
    tenantId,
    projectId,
  );

  await cacheService.set(
    `analytics:${tenantId}:${projectId}:safety-dashboard`,
    snapshot,
    300,
  );
  await cacheService.del(`analytics:${tenantId}:${projectId}:safety-trends`);

  return { data: snapshot };
};

export const getSafetyDashboard = async (
  projectId: string,
  tenantId: string,
) => {
  const cacheKey = `analytics:${tenantId}:${projectId}:safety-dashboard`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached };
  }

  let snapshot = await prisma.safetyRiskSnapshot.findFirst({
    where: { projectId, tenantId },
    orderBy: { snapshotDate: "desc" },
  });

  if (!snapshot) {
    snapshot = await generateSafetyRiskSnapshot(prisma, tenantId, projectId);
  }

  if (snapshot) {
    await cacheService.set(cacheKey, snapshot, 300);
  }

  return { data: snapshot };
};

export const getSafetyTrends = async (projectId: string, tenantId: string) => {
  const cacheKey = `analytics:${tenantId}:${projectId}:safety-trends`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const snapshots = await prisma.safetyRiskSnapshot.findMany({
    where: { projectId, tenantId },
    orderBy: { snapshotDate: "asc" },
    take: 12,
  });

  await cacheService.set(cacheKey, snapshots, 300);

  return { data: snapshots };
};
