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

describe("Equipment Utilization & Idle Cost Tracker Service", () => {
  const tenantId = "tenant-eq-1";
  const now = new Date();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.equipment.findMany).mockResolvedValue([]);
  });

  it("should calculate utilization rate, idle days, idle cost, and flag underutilized equipment", async () => {
    const daysAgo = (days: number) =>
      new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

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
});
