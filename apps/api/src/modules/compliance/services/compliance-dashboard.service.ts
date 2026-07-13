import { prisma } from "@pillar/database";
import { runComplianceScan } from "@/modules/compliance/domain/compliance-scanner.rules.js";
import { logger } from "@/common/logger.js";

export const getDashboardSummary = async (tenantId: string) => {
  const alerts = await prisma.complianceAlert.findMany({
    where: { tenantId, status: { in: ["active", "acknowledged"] } },
  });

  const summary = {
    alertsBySeverity: {
      expired: 0,
      critical: 0,
      warning: 0,
      info: 0,
    },
    alertsByType: {} as Record<string, number>,
    totalActiveAlerts: alerts.length,
  };

  for (const alert of alerts) {
    if (alert.severity === "expired") summary.alertsBySeverity.expired++;
    else if (alert.severity === "critical") summary.alertsBySeverity.critical++;
    else if (alert.severity === "warning") summary.alertsBySeverity.warning++;
    else if (alert.severity === "info") summary.alertsBySeverity.info++;

    summary.alertsByType[alert.entityType] =
      (summary.alertsByType[alert.entityType] || 0) + 1;
  }

  return { data: summary };
};

export const getAlerts = async (
  tenantId: string,
  query: Record<string, string>,
) => {
  const { entityType, severity, status, projectId } = query;

  const where: Record<string, unknown> = { tenantId };

  if (entityType) where.entityType = entityType;
  if (severity) where.severity = severity;
  if (status) where.status = status;
  else where.status = { in: ["active", "acknowledged"] };
  if (projectId) where.projectId = projectId;

  const alerts = await prisma.complianceAlert.findMany({
    where,
    orderBy: [{ daysUntilExpiry: "asc" }],
    take: 50,
  });

  return { data: alerts };
};

export const acknowledgeAlert = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const result = await prisma.complianceAlert.updateMany({
    where: { id, tenantId, status: "active" },
    data: {
      status: "acknowledged",
      acknowledgedBy: userId,
      acknowledgedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.complianceAlert.findFirst({ where: { id } });
  return { data: updated };
};

export const dismissAlert = async (id: string, tenantId: string) => {
  const result = await prisma.complianceAlert.updateMany({
    where: { id, tenantId },
    data: {
      status: "dismissed",
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const triggerScan = async (tenantId: string) => {
  try {
    const stats = await runComplianceScan(prisma, tenantId);
    return { data: stats };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (error: any) {
    logger.error(error, "Compliance scan failed");
    return { error: "SCAN_FAILED" };
  }
};
