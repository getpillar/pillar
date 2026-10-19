/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { getEquipmentUtilizationSummary } from "@/modules/equipment/services/equipment-utilization.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      equipment: { findMany: vi.fn() },
    },
  };
});

describe("Equipment Utilization & Idle Cost Tracker Service (Phase 4.1)", () => {
  const tenantId = "tenant-eq-1";
  const now = new Date();
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.equipment.findMany).mockResolvedValue([]);
  });

  it("should calculate utilization rate, idle days, idle cost, and flag underutilized equipment", async () => {
    vi.mocked(prisma.equipment.findMany).mockResolvedValue([
      // Equipment 1: Heavy Equipment assigned for 24 days out of 30 (80% utilization - healthy)
      {
        id: "eq-1",
        assetTag: "EQ-CAT-01",
        name: "CAT Excavator 320",
        category: "heavy_equipment",
        status: "checked_out",
        currentProjectId: "proj-1",
        purchasePrice: 150000,
        depreciationRate: 10,
        currentProject: { id: "proj-1", name: "Riverside Tower" },
        assignments: [
          {
            checkedOutAt: daysAgo(24),
            checkedInAt: now,
          },
        ],
      } as any,
      // Equipment 2: Heavy Equipment assigned for 6 days out of 30 (20% utilization - underutilized)
      {
        id: "eq-2",
        assetTag: "EQ-CRN-02",
        name: "Liebherr Tower Crane",
        category: "heavy_equipment",
        status: "available",
        currentProjectId: null,
        purchasePrice: null,
        depreciationRate: null,
        currentProject: null,
        assignments: [
          {
            checkedOutAt: daysAgo(20),
            checkedInAt: daysAgo(14),
          },
        ],
      } as any,
    ]);

    const response = await getEquipmentUtilizationSummary(tenantId, {
      days: 30,
    });
    const { summary, items } = response.data;

    expect(summary.totalEquipmentCount).toBe(2);
    expect(summary.lookbackDays).toBe(30);
    expect(summary.underutilizedCount).toBe(1);
    expect(summary.totalIdleCost).toBeGreaterThan(0);

    const craneItem = items.find((i) => i.equipmentId === "eq-2");
    expect(craneItem?.utilizationRate).toBe(20);
    expect(craneItem?.isUnderutilized).toBe(true);
    expect(craneItem?.idleDays).toBe(24);
    expect(craneItem?.estimatedDailyRate).toBe(500); // heavy_equipment default fallback
    expect(craneItem?.totalIdleCost).toBe(12000); // 24 days * $500

    const excavatorItem = items.find((i) => i.equipmentId === "eq-1");
    expect(excavatorItem?.utilizationRate).toBe(80);
    expect(excavatorItem?.isUnderutilized).toBe(false);
  });

  it("handles empty equipment fleet gracefully", async () => {
    vi.mocked(prisma.equipment.findMany).mockResolvedValue([]);

    const response = await getEquipmentUtilizationSummary(tenantId, {
      days: 30,
    });
    const { summary, items } = response.data;

    expect(summary.totalEquipmentCount).toBe(0);
    expect(summary.underutilizedCount).toBe(0);
    expect(summary.totalIdleCost).toBe(0);
    expect(summary.overallUtilizationRate).toBe(0);
    expect(items).toEqual([]);
  });

  it("handles equipment with no assignments (100% idle)", async () => {
    vi.mocked(prisma.equipment.findMany).mockResolvedValue([
      {
        id: "eq-idle-1",
        assetTag: "IDLE-GEN-1",
        name: "Generac Generator",
        category: "tool",
        status: "available",
        currentProjectId: null,
        purchasePrice: 5000,
        depreciationRate: 15,
        currentProject: null,
        assignments: [],
      } as any,
    ]);

    const response = await getEquipmentUtilizationSummary(tenantId, {
      days: 30,
    });
    const { summary, items } = response.data;

    expect(summary.totalEquipmentCount).toBe(1);
    expect(summary.underutilizedCount).toBe(1);
    expect(items[0]!.utilizationRate).toBe(0);
    expect(items[0]!.idleDays).toBe(30);
    expect(items[0]!.isUnderutilized).toBe(true);
  });

  it("handles active ongoing checkout where checkedInAt is null", async () => {
    vi.mocked(prisma.equipment.findMany).mockResolvedValue([
      {
        id: "eq-active-1",
        assetTag: "ACT-01",
        name: "Active Bulldozer",
        category: "heavy_equipment",
        status: "checked_out",
        currentProjectId: "proj-10",
        purchasePrice: 200000,
        depreciationRate: 10,
        currentProject: { id: "proj-10", name: "Metro Station" },
        assignments: [
          {
            checkedOutAt: daysAgo(15),
            checkedInAt: null, // Ongoing active assignment
          },
        ],
      } as any,
    ]);

    const response = await getEquipmentUtilizationSummary(tenantId, {
      days: 30,
    });
    const { items } = response.data;

    expect(items[0]!.utilizationRate).toBeGreaterThanOrEqual(50);
    expect(items[0]!.assignedDays).toBeGreaterThanOrEqual(15);
    expect(items[0]!.idleDays).toBeLessThanOrEqual(15);
  });

  it("passes category and projectId filters to prisma query", async () => {
    await getEquipmentUtilizationSummary(tenantId, {
      days: 60,
      category: "heavy_equipment",
      projectId: "proj-123",
    });

    expect(prisma.equipment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId,
          deletedAt: null,
          category: "heavy_equipment",
          currentProjectId: "proj-123",
        }),
      }),
    );
  });
});
