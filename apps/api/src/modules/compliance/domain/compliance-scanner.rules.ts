import { PrismaClient } from "@pillar/database";
import { notifyUsers } from "@/common/integrations/notifications.js";

function determineSeverity(daysUntilExpiry: number): string {
  if (daysUntilExpiry <= 0) return "expired";
  if (daysUntilExpiry <= 14) return "critical";
  if (daysUntilExpiry <= 30) return "warning";
  return "info";
}

export interface ComplianceScanResult {
  alertsCreated: number;
  alertsUpdated: number;
  totalScanned: number;
  highSeverityCount: number;
}

/**
 * Scans all entities for upcoming expirations and generates ComplianceAlerts.
 * This can be run manually or via a cron job.
 */
export async function runComplianceScan(
  prisma: PrismaClient,
  tenantId: string,
): Promise<ComplianceScanResult> {
  const now = new Date();
  const cutoff90Days = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  let alertsCreated = 0;
  let alertsUpdated = 0;
  let totalScanned = 0;
  let highSeverityCount = 0;

  const processAlert = async (
    entityType: string,
    entityId: string,
    entityName: string,
    expirationDate: Date,
    projectId: string | null = null,
    relatedName: string | null = null,
  ) => {
    totalScanned++;
    const daysUntilExpiry = Math.ceil(
      (expirationDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
    );
    const severity = determineSeverity(daysUntilExpiry);
    if (severity === "critical" || severity === "expired") {
      highSeverityCount++;
    }

    const existingAlert = await prisma.complianceAlert.findUnique({
      where: {
        tenantId_entityType_entityId: {
          tenantId,
          entityType,
          entityId,
        },
      },
    });

    let alertToNotify = false;

    if (existingAlert) {
      // Update if severity changed, date changed, or if it was previously resolved
      if (
        existingAlert.severity !== severity ||
        existingAlert.daysUntilExpiry !== daysUntilExpiry ||
        existingAlert.status === "resolved"
      ) {
        await prisma.complianceAlert.update({
          where: { id: existingAlert.id },
          data: {
            daysUntilExpiry,
            severity,
            status: existingAlert.status === "resolved" ? "active" : undefined,
            expirationDate,
          },
        });
        alertsUpdated++;

        if (
          (severity === "critical" || severity === "expired") &&
          existingAlert.severity !== severity
        ) {
          alertToNotify = true;
        }
      }
    } else {
      // Create new alert
      await prisma.complianceAlert.create({
        data: {
          tenantId,
          entityType,
          entityId,
          entityName,
          projectId,
          relatedName,
          expirationDate,
          daysUntilExpiry,
          severity,
          status: "active",
        },
      });
      alertsCreated++;

      if (severity === "critical" || severity === "expired") {
        alertToNotify = true;
      }
    }

    if (alertToNotify) {
      try {
        const admins = await prisma.tenantMembership.findMany({
          where: { tenantId, role: { in: ["owner", "admin", "manager"] } },
          select: { userId: true },
          take: 10,
        });
        const userIds: string[] = Array.from(
          new Set(admins.map((m: { userId: string }) => m.userId)),
        ).filter((id): id is string => Boolean(id));

        if (userIds.length > 0) {
          await notifyUsers(prisma, {
            tenantId,
            userIds,
            type: "compliance_alert",
            title: `Compliance Alert: ${entityName}`,
            message: `Item "${entityName}" (${relatedName || "General"}) is ${severity} (${daysUntilExpiry} days remaining).`,
            link: projectId
              ? `/projects/${projectId}/compliance`
              : "/compliance",
            priority: severity === "expired" ? "urgent" : "high",
          });
        }
      } catch {
        // Soft fail notification dispatch to keep scanner resilient
      }
    }
  };

  // 1. Scan Worker Certifications (filter active/valid certs)
  const workerCerts = await prisma.workerCertification.findMany({
    where: {
      tenantId,
      deletedAt: null,
      expiresAt: { not: null, lte: cutoff90Days },
      status: { notIn: ["revoked"] },
    },
    include: { worker: { select: { name: true } } },
  });

  for (const cert of workerCerts) {
    if (!cert.expiresAt) continue;

    const daysLeft = Math.ceil(
      (cert.expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (daysLeft > (cert.reminderDays || 30)) continue;

    await processAlert(
      "worker_certification",
      cert.id,
      `${cert.certName} (${cert.category})`,
      cert.expiresAt,
      null,
      cert.worker?.name || null,
    );
  }

  // 2. Scan Insurance Certificates (COIs)
  const insuranceCerts = await prisma.insuranceCertificate.findMany({
    where: {
      tenantId,
      deletedAt: null,
      expirationDate: { lte: cutoff90Days },
    },
    include: {
      subcontractor: { select: { companyName: true } },
    },
  });

  for (const cert of insuranceCerts) {
    const daysLeft = Math.ceil(
      (cert.expirationDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (daysLeft > (cert.reminderDays || 30)) continue;

    await processAlert(
      "insurance_certificate",
      cert.id,
      `${cert.certificateType.replace(/_/g, " ").toUpperCase()} COI`,
      cert.expirationDate,
      cert.projectId,
      cert.subcontractor?.companyName || null,
    );
  }

  // 3. Scan Permits
  const permits = await prisma.permit.findMany({
    where: {
      tenantId,
      deletedAt: null,
      expiresAt: { not: null, lte: cutoff90Days },
    },
    include: {
      project: { select: { name: true } },
    },
  });

  for (const permit of permits) {
    if (!permit.expiresAt) continue;
    const daysLeft = Math.ceil(
      (permit.expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (daysLeft > 30) continue;

    await processAlert(
      "permit",
      permit.id,
      `Permit: ${permit.permitNumber || permit.permitType}`,
      permit.expiresAt,
      permit.projectId,
      permit.project?.name || null,
    );
  }

  // 4. Scan Equipment Documents
  const equipmentDocs = await prisma.equipmentDocument.findMany({
    where: {
      tenantId,
      expiresAt: { not: null, lte: cutoff90Days },
      deletedAt: null,
      equipment: { tenantId, deletedAt: null },
    },
    include: {
      equipment: { select: { name: true, projectId: true } },
    },
  });

  for (const doc of equipmentDocs) {
    if (!doc.expiresAt) continue;
    const daysLeft = Math.ceil(
      (doc.expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
    );
    const reminderDays = doc.reminderDays || 30;
    if (daysLeft > reminderDays) continue;

    await processAlert(
      "equipment_document",
      doc.id,
      `Equipment Doc: ${doc.name} (${doc.type})`,
      doc.expiresAt,
      doc.equipment?.projectId || null,
      doc.equipment?.name || null,
    );
  }

  return { alertsCreated, alertsUpdated, totalScanned, highSeverityCount };
}
