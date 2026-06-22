import { PrismaClient } from "@pillar/database";

function determineSeverity(daysUntilExpiry: number): string {
  if (daysUntilExpiry <= 0) return "expired";
  if (daysUntilExpiry <= 14) return "critical";
  if (daysUntilExpiry <= 30) return "warning";
  return "info";
}

/**
 * Scans all entities for upcoming expirations and generates ComplianceAlerts.
 * This can be run manually or via a cron job.
 */
export async function runComplianceScan(
  prisma: PrismaClient,
  tenantId: string,
) {
  const now = new Date();
  const cutoff90Days = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  let alertsCreated = 0;
  let alertsUpdated = 0;

  const processAlert = async (
    entityType: string,
    entityId: string,
    entityName: string,
    expirationDate: Date,
    projectId: string | null = null,
    relatedName: string | null = null,
  ) => {
    const daysUntilExpiry = Math.ceil(
      (expirationDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
    );
    const severity = determineSeverity(daysUntilExpiry);

    const existingAlert = await prisma.complianceAlert.findUnique({
      where: {
        entityType_entityId: {
          entityType,
          entityId,
        },
      },
    });

    if (existingAlert) {
      // Update if severity changed or date changed
      if (
        existingAlert.severity !== severity ||
        existingAlert.daysUntilExpiry !== daysUntilExpiry ||
        existingAlert.status === "resolved" // Re-open if it was resolved but is still an issue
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
    }
  };

  // 1. Scan Worker Certifications (30 days default threshold, scanning 90 days out to be safe)
  const workerCerts = await prisma.workerCertification.findMany({
    where: {
      tenantId,
      expiresAt: { not: null, lte: cutoff90Days },
      status: { notIn: ["revoked"] },
    },
    include: { worker: { select: { name: true } } },
  });

  for (const cert of workerCerts) {
    if (!cert.expiresAt) continue;

    // Only alert if within the reminder days
    const daysLeft = Math.ceil(
      (cert.expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (daysLeft > cert.reminderDays) continue;

    await processAlert(
      "worker_certification",
      cert.id,
      `${cert.certName} (${cert.category})`,
      cert.expiresAt,
      null, // Worker certs don't have project scope directly
      `${cert.worker.name}`,
    );
  }

  // 2. Scan Insurance Certificates (COIs)
  const insuranceCerts = await prisma.insuranceCertificate.findMany({
    where: {
      tenantId,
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
    if (daysLeft > cert.reminderDays) continue;

    await processAlert(
      "insurance_certificate",
      cert.id,
      `${cert.certificateType.replace(/_/g, " ").toUpperCase()} COI`,
      cert.expirationDate,
      cert.projectId,
      cert.subcontractor.companyName,
    );
  }

  // 3. Scan Permits
  const permits = await prisma.permit.findMany({
    where: {
      tenantId,
      expiresAt: { not: null, lte: cutoff90Days },
    },
    include: {
      project: { select: { name: true } },
    },
  });

  for (const permit of permits) {
    if (!permit.expiresAt) continue;
    // Default 30 days for permits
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
      permit.project?.name,
    );
  }

  // Future scopes: Equipment certifications, Subcontractor licenses can be added here

  return { alertsCreated, alertsUpdated };
}
