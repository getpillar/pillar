import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { runComplianceScan } from "@/modules/compliance/domain/compliance-scanner.rules.js";
import { logger } from "@/common/logger.js";
import type { ListComplianceAlertsQuery } from "@/modules/compliance/schemas/compliance-dashboard.schema.js";

export interface ComplianceDashboardSummaryData {
  alertsBySeverity: {
    expired: number;
    critical: number;
    warning: number;
    info: number;
  };
  alertsByType: Record<string, number>;
  totalActiveAlerts: number;
}

export interface ComplianceOverviewData extends ComplianceDashboardSummaryData {
  totalCertificates: number;
  activeCount: number;
  expiredCount: number;
  expiringSoonCount: number;
}

export const getComplianceOverview = async (
  tenantId: string,
): Promise<{ data: ComplianceOverviewData }> => {
  const cacheKey = `analytics:${tenantId}:compliance:overview`;
  const cached = await cacheService.get<ComplianceOverviewData>(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const [totalCertificates, activeCount, expiredCount, expiringSoonCount] =
    await Promise.all([
      prisma.insuranceCertificate.count({
        where: { tenantId, deletedAt: null },
      }),
      prisma.insuranceCertificate.count({
        where: { tenantId, status: "active", deletedAt: null },
      }),
      prisma.insuranceCertificate.count({
        where: { tenantId, status: "expired", deletedAt: null },
      }),
      prisma.insuranceCertificate.count({
        where: { tenantId, status: "expiring_soon", deletedAt: null },
      }),
    ]);

  const dashboardSummary = await getDashboardSummary(tenantId);

  const resultData: ComplianceOverviewData = {
    totalCertificates,
    activeCount,
    expiredCount,
    expiringSoonCount,
    ...dashboardSummary.data,
  };

  await cacheService.set(cacheKey, resultData, 300);

  return {
    data: resultData,
  };
};

export const getDashboardSummary = async (
  tenantId: string,
): Promise<{ data: ComplianceDashboardSummaryData }> => {
  const cacheKey = `analytics:${tenantId}:compliance:dashboard`;
  const cached =
    await cacheService.get<ComplianceDashboardSummaryData>(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const alerts = await prisma.complianceAlert.findMany({
    where: { tenantId, status: { in: ["active", "acknowledged"] } },
    take: 500,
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

  await cacheService.set(cacheKey, summary, 300);

  return { data: summary };
};

export const getAlerts = async (
  tenantId: string,
  query: Partial<ListComplianceAlertsQuery> = {},
) => {
  const { entityType, severity, status, projectId } = query;
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const skip = (page - 1) * limit;

  const where: Prisma.ComplianceAlertWhereInput = {
    tenantId,
    ...(entityType && { entityType }),
    ...(severity && { severity }),
    ...(status ? { status } : { status: { in: ["active", "acknowledged"] } }),
    ...(projectId && { projectId }),
  };

  const [alerts, total] = await Promise.all([
    prisma.complianceAlert.findMany({
      where,
      orderBy: [{ daysUntilExpiry: "asc" }],
      skip,
      take: limit,
    }),
    prisma.complianceAlert.count({ where }),
  ]);

  return {
    data: alerts,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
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
    return { error: "NOT_FOUND" as const };
  }

  const updated = await prisma.complianceAlert.findFirst({
    where: { id, tenantId },
  });

  if (!updated) {
    return { error: "NOT_FOUND" as const };
  }

  await cacheService.del(`analytics:${tenantId}:compliance:overview`);
  await cacheService.del(`analytics:${tenantId}:compliance:dashboard`);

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
    return { error: "NOT_FOUND" as const };
  }

  await cacheService.del(`analytics:${tenantId}:compliance:overview`);
  await cacheService.del(`analytics:${tenantId}:compliance:dashboard`);

  return { data: true };
};

export const triggerScan = async (tenantId: string) => {
  try {
    const stats = await runComplianceScan(prisma, tenantId);
    await cacheService.del(`analytics:${tenantId}:compliance:overview`);
    await cacheService.del(`analytics:${tenantId}:compliance:dashboard`);
    return { data: stats };
  } catch (error: unknown) {
    logger.error(error, "Compliance scan failed");
    return { error: "SCAN_FAILED" as const };
  }
};
