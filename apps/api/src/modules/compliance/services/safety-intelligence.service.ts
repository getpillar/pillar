import { prisma } from "@pillar/database";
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
  return { data: snapshot };
};

export const getSafetyDashboard = async (
  projectId: string,
  tenantId: string,
) => {
  let snapshot = await prisma.safetyRiskSnapshot.findFirst({
    where: { projectId, tenantId },
    orderBy: { snapshotDate: "desc" },
  });

  if (!snapshot) {
    snapshot = await generateSafetyRiskSnapshot(prisma, tenantId, projectId);
  }

  return { data: snapshot };
};

export const getSafetyTrends = async (projectId: string, tenantId: string) => {
  const snapshots = await prisma.safetyRiskSnapshot.findMany({
    where: { projectId, tenantId },
    orderBy: { snapshotDate: "asc" },
    take: 12,
  });

  return { data: snapshots };
};
