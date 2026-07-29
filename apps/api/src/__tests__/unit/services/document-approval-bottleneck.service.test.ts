/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getDocumentApprovalBottleneckSummary,
  remindPendingApprovals,
} from "@/modules/documents/services/document-approval-bottleneck.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      documentApproval: { findMany: vi.fn() },
      tenantMembership: { findMany: vi.fn() },
    },
  };
});

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ queued: true }),
}));

describe("Document Approval Bottleneck Tracker Service", () => {
  const tenantId = "tenant-doc-1";
  const now = new Date();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.documentApproval.findMany).mockResolvedValue([]);
    vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([]);
  });

  it("should calculate turnaround time, aging distribution, and reviewer bottleneck rankings", async () => {
    const daysAgo = (days: number) =>
      new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    vi.mocked(prisma.documentApproval.findMany).mockResolvedValue([
      // Pending 2 days (bucket0To3)
      {
        id: "app-1",
        status: "pending",
        reviewerRole: "architect",
        reviewerId: "user-arch-1",
        reviewer: { id: "user-arch-1", name: "Jane Architect" },
        requestedBy: "user-pm-1",
        createdAt: daysAgo(2),
        document: {
          id: "doc-1",
          name: "Structural Blueprints",
          projectId: "proj-1",
        },
      } as any,
      // Pending 10 days (bucket8To14, delayed)
      {
        id: "app-2",
        status: "pending",
        reviewerRole: "architect",
        reviewerId: "user-arch-1",
        reviewer: { id: "user-arch-1", name: "Jane Architect" },
        requestedBy: "user-pm-1",
        createdAt: daysAgo(10),
        document: {
          id: "doc-2",
          name: "Foundation Specs",
          projectId: "proj-1",
        },
      } as any,
      // Resolved in 4 days
      {
        id: "app-3",
        status: "approved",
        reviewerRole: "engineer",
        reviewerId: "user-eng-1",
        reviewer: { id: "user-eng-1", name: "Bob Engineer" },
        requestedBy: "user-pm-1",
        createdAt: daysAgo(6),
        reviewedAt: daysAgo(2),
        document: { id: "doc-3", name: "MEP Drawings", projectId: "proj-1" },
      } as any,
    ]);

    const response = await getDocumentApprovalBottleneckSummary(tenantId);
    const { summary } = response.data;

    expect(summary.totalPendingCount).toBe(2);
    expect(summary.totalResolvedCount).toBe(1);
    expect(summary.avgTurnaroundDays).toBe(4);
    expect(summary.agingDistribution.bucket0To3).toBe(1);
    expect(summary.agingDistribution.bucket8To14).toBe(1);

    expect(summary.reviewerBottlenecks.length).toBe(1);
    const archBottleneck = summary.reviewerBottlenecks[0];
    expect(archBottleneck?.reviewerName).toBe("Jane Architect");
    expect(archBottleneck?.totalPending).toBe(2);
    expect(archBottleneck?.delayedCount).toBe(1);
  });

  it("should dispatch reminder notifications for approvals pending 5+ days", async () => {
    const daysAgo = (days: number) =>
      new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    vi.mocked(prisma.documentApproval.findMany).mockResolvedValue([
      {
        id: "app-stalled",
        status: "pending",
        versionNumber: 2,
        reviewerRole: "architect",
        reviewerId: "user-arch-1",
        reviewer: { id: "user-arch-1", name: "Jane Architect" },
        requestedBy: "user-pm-1",
        createdAt: daysAgo(8),
        document: {
          id: "doc-stalled",
          name: "HVAC Schematics",
          projectId: "proj-1",
        },
      } as any,
    ]);

    vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
      { userId: "user-admin-1" },
    ] as any);

    const result = await remindPendingApprovals(tenantId);

    expect(result.data.remindedCount).toBe(1);
    expect(result.data.totalPendingStalled).toBe(1);

    const { notifyUsers } =
      await import("@/common/integrations/notifications.js");
    expect(notifyUsers).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        tenantId,
        type: "document_approval_reminder",
      }),
    );
  });
});
