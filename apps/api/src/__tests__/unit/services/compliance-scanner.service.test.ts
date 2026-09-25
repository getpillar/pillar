/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { runComplianceScan } from "@/modules/compliance/domain/compliance-scanner.rules.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      workerCertification: { findMany: vi.fn() },
      insuranceCertificate: { findMany: vi.fn() },
      permit: { findMany: vi.fn() },
      equipmentDocument: { findMany: vi.fn() },
      complianceAlert: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      tenantMembership: { findMany: vi.fn() },
    },
  };
});

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ queued: true }),
}));

describe("Compliance Scanner Rules (runComplianceScan)", () => {
  const tenantId = "tenant-100";
  const now = new Date();

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(prisma.workerCertification.findMany).mockResolvedValue([]);
    vi.mocked(prisma.insuranceCertificate.findMany).mockResolvedValue([]);
    vi.mocked(prisma.permit.findMany).mockResolvedValue([]);
    vi.mocked(prisma.equipmentDocument.findMany).mockResolvedValue([]);
    vi.mocked(prisma.complianceAlert.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([]);
  });

  it("should generate a critical alert for worker certification expiring in 7 days", async () => {
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    vi.mocked(prisma.workerCertification.findMany).mockResolvedValue([
      {
        id: "cert-1",
        tenantId,
        certName: "OSHA 30",
        category: "osha",
        expiresAt,
        reminderDays: 30,
        worker: { name: "John Doe" },
      } as any,
    ]);

    const stats = await runComplianceScan(prisma as any, tenantId);

    expect(stats.alertsCreated).toBe(1);
    expect(stats.totalScanned).toBe(1);
    expect(stats.highSeverityCount).toBe(1);

    expect(prisma.complianceAlert.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId,
        entityType: "worker_certification",
        entityId: "cert-1",
        entityName: "OSHA 30 (osha)",
        relatedName: "John Doe",
        severity: "critical",
        status: "active",
      }),
    });
  });

  it("should generate an expired alert for COI with past expiration date", async () => {
    const expiredDate = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

    vi.mocked(prisma.insuranceCertificate.findMany).mockResolvedValue([
      {
        id: "coi-1",
        tenantId,
        certificateType: "general_liability",
        expirationDate: expiredDate,
        reminderDays: 30,
        projectId: "proj-1",
        subcontractor: { companyName: "Acme Steel" },
      } as any,
    ]);

    const stats = await runComplianceScan(prisma as any, tenantId);

    expect(stats.alertsCreated).toBe(1);
    expect(stats.highSeverityCount).toBe(1);

    expect(prisma.complianceAlert.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId,
        entityType: "insurance_certificate",
        entityId: "coi-1",
        severity: "expired",
        projectId: "proj-1",
        relatedName: "Acme Steel",
      }),
    });
  });

  it("should scan equipment documents and create alerts for expiring items", async () => {
    const expiresAt = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000);

    vi.mocked(prisma.equipmentDocument.findMany).mockResolvedValue([
      {
        id: "eq-doc-1",
        name: "Crane Annual Inspection",
        type: "inspection_report",
        expiresAt,
        reminderDays: 30,
        equipment: { name: "CAT Tower Crane", projectId: "proj-99" },
      } as any,
    ]);

    const stats = await runComplianceScan(prisma as any, tenantId);

    expect(stats.alertsCreated).toBe(1);
    expect(prisma.complianceAlert.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId,
        entityType: "equipment_document",
        entityId: "eq-doc-1",
        severity: "critical",
        projectId: "proj-99",
        relatedName: "CAT Tower Crane",
      }),
    });
  });

  it("should reopen a previously resolved alert if item is still expiring", async () => {
    const expiresAt = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);

    vi.mocked(prisma.permit.findMany).mockResolvedValue([
      {
        id: "permit-1",
        permitNumber: "PERM-2026",
        permitType: "Building",
        expiresAt,
        projectId: "proj-1",
        project: { name: "Riverside Tower" },
      } as any,
    ]);

    vi.mocked(prisma.complianceAlert.findUnique).mockResolvedValue({
      id: "alert-existing",
      severity: "warning",
      daysUntilExpiry: 20,
      status: "resolved",
    } as any);

    const stats = await runComplianceScan(prisma as any, tenantId);

    expect(prisma.complianceAlert.findUnique).toHaveBeenCalledWith({
      where: {
        tenantId_entityType_entityId: {
          tenantId,
          entityType: "permit",
          entityId: "permit-1",
        },
      },
    });

    expect(stats.alertsUpdated).toBe(1);
    expect(prisma.complianceAlert.update).toHaveBeenCalledWith({
      where: { id: "alert-existing" },
      data: expect.objectContaining({
        status: "active",
        severity: "critical",
      }),
    });
  });
});
