/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getCycleTimeIntelligence,
  checkOverdueAndEscalate,
} from "@/modules/rfis/services/rfi-cycle-time.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      rFI: { findMany: vi.fn() },
      submittal: { findMany: vi.fn() },
      tenantMembership: { findMany: vi.fn() },
    },
  };
});

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ queued: true }),
}));

describe("RFI & Submittal Cycle Time Intelligence Service", () => {
  const tenantId = "tenant-test-1";
  const now = new Date();

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(prisma.rFI.findMany).mockResolvedValue([]);
    vi.mocked(prisma.submittal.findMany).mockResolvedValue([]);
    vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([]);
  });

  it("should calculate cycle time metrics, aging distribution, and ball-in-court breakdown", async () => {
    const daysAgo = (days: number) =>
      new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const daysAhead = (days: number) =>
      new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    // Mock open and closed RFIs
    vi.mocked(prisma.rFI.findMany).mockResolvedValue([
      // Open RFI (5 days old - bucket 0-7)
      {
        id: "rfi-1",
        status: "open",
        ballInCourt: "architect",
        dateSubmitted: daysAgo(5),
        dateRequired: daysAhead(2),
        createdAt: daysAgo(5),
      } as any,
      // Open Overdue RFI (20 days old - bucket 15-30)
      {
        id: "rfi-2",
        status: "under_review",
        ballInCourt: "engineer",
        dateSubmitted: daysAgo(20),
        dateRequired: daysAgo(5),
        createdAt: daysAgo(20),
      } as any,
      // Closed RFI (took 4 days to answer)
      {
        id: "rfi-3",
        status: "answered",
        ballInCourt: "contractor",
        dateSubmitted: daysAgo(10),
        dateAnswered: daysAgo(6),
        createdAt: daysAgo(10),
      } as any,
    ]);

    // Mock Submittals
    vi.mocked(prisma.submittal.findMany).mockResolvedValue([
      {
        id: "sub-1",
        status: "open",
        ballInCourt: "architect",
        dateSubmitted: daysAgo(12),
        dueDate: daysAgo(2),
        createdAt: daysAgo(12),
      } as any,
    ]);

    const response = await getCycleTimeIntelligence(tenantId);
    const { data } = response;

    expect(data.rfis.totalOpenCount).toBe(2);
    expect(data.rfis.totalOverdueCount).toBe(1);
    expect(data.rfis.avgResponseDays).toBe(4);

    expect(data.rfis.agingDistribution.bucket0To7).toBe(1);
    expect(data.rfis.agingDistribution.bucket15To30).toBe(1);

    const architectBic = data.rfis.ballInCourtBreakdown.find(
      (b) => b.party === "architect",
    );
    expect(architectBic?.totalCount).toBe(1);

    expect(data.submittals.totalOpenCount).toBe(1);
    expect(data.submittals.totalOverdueCount).toBe(1);
    expect(data.overallHealthScore).toBeGreaterThanOrEqual(0);
    expect(data.overallHealthScore).toBeLessThanOrEqual(100);
  });

  it("should trigger overdue escalations and dispatch notifications", async () => {
    const daysAgo = (days: number) =>
      new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    vi.mocked(prisma.rFI.findMany).mockResolvedValue([
      {
        id: "rfi-overdue-1",
        rfiNumber: "RFI-101",
        subject: "Structural Beam Detail",
        projectId: "proj-1",
        ballInCourt: "architect",
        assignedToId: "user-arch-1",
        dateRequired: daysAgo(3),
      } as any,
    ]);

    vi.mocked(prisma.submittal.findMany).mockResolvedValue([
      {
        id: "sub-overdue-1",
        submittalNumber: "SUB-201",
        title: "Concrete Mix Design",
        projectId: "proj-1",
        ballInCourt: "engineer",
        assignedToId: "user-eng-1",
        dueDate: daysAgo(5),
      } as any,
    ]);

    vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
      { userId: "admin-1" },
    ] as any);

    const { data } = await checkOverdueAndEscalate(tenantId);

    expect(data.escalatedRfisCount).toBe(1);
    expect(data.escalatedSubmittalsCount).toBe(1);

    const { notifyUsers } =
      await import("@/common/integrations/notifications.js");
    expect(notifyUsers).toHaveBeenCalledTimes(2);
  });
});
