import { describe, it, expect, vi, beforeEach } from "vitest";
import { documentBottleneckApi } from "@/lib/api/documents.api";
import { api } from "@/lib/api/core";

vi.mock("@/lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("Document Approval Bottlenecks API Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getSummary", () => {
    it("calls GET /documents/approvals/bottlenecks without params for portfolio-wide overview", async () => {
      const mockSummary = {
        summary: {
          totalPendingCount: 6,
          totalResolvedCount: 24,
          avgTurnaroundDays: 4.2,
          targetTurnaroundDays: 5,
          agingDistribution: {
            bucket0To3: 3,
            bucket4To7: 2,
            bucket8To14: 1,
            bucket15Plus: 0,
          },
          reviewerBottlenecks: [
            {
              reviewerId: "usr-arch",
              reviewerName: "Jane Architect",
              reviewerRole: "architect",
              totalPending: 3,
              delayedCount: 1,
              avgDaysPending: 6.5,
            },
          ],
        },
      };

      vi.mocked(api.get).mockResolvedValue({ data: mockSummary } as never);

      const result = await documentBottleneckApi.getSummary();

      expect(api.get).toHaveBeenCalledWith("/documents/approvals/bottlenecks", {
        params: undefined,
      });
      expect(result.data.summary.totalPendingCount).toBe(6);
      expect(result.data.summary.avgTurnaroundDays).toBe(4.2);
      expect(result.data.summary.reviewerBottlenecks).toHaveLength(1);
    });

    it("calls GET /documents/approvals/bottlenecks with projectId param when filtered", async () => {
      const mockSummary = {
        summary: {
          totalPendingCount: 2,
          totalResolvedCount: 10,
          avgTurnaroundDays: 2.8,
          targetTurnaroundDays: 5,
          agingDistribution: {
            bucket0To3: 2,
            bucket4To7: 0,
            bucket8To14: 0,
            bucket15Plus: 0,
          },
          reviewerBottlenecks: [],
        },
      };

      vi.mocked(api.get).mockResolvedValue({ data: mockSummary } as never);

      const result = await documentBottleneckApi.getSummary("proj-123");

      expect(api.get).toHaveBeenCalledWith("/documents/approvals/bottlenecks", {
        params: { projectId: "proj-123" },
      });
      expect(result.data.summary.totalPendingCount).toBe(2);
      expect(result.data.summary.avgTurnaroundDays).toBe(2.8);
    });
  });

  describe("sendReminders", () => {
    it("calls POST /documents/approvals/remind without params for portfolio", async () => {
      const mockResponse = {
        remindedCount: 2,
        totalPendingStalled: 2,
      };

      vi.mocked(api.post).mockResolvedValue({ data: mockResponse } as never);

      const result = await documentBottleneckApi.sendReminders();

      expect(api.post).toHaveBeenCalledWith(
        "/documents/approvals/remind",
        null,
        {
          params: undefined,
        },
      );
      expect(result.data.remindedCount).toBe(2);
    });

    it("calls POST /documents/approvals/remind with projectId param when scoped", async () => {
      const mockResponse = {
        remindedCount: 1,
        totalPendingStalled: 1,
      };

      vi.mocked(api.post).mockResolvedValue({ data: mockResponse } as never);

      const result = await documentBottleneckApi.sendReminders("proj-456");

      expect(api.post).toHaveBeenCalledWith(
        "/documents/approvals/remind",
        null,
        {
          params: { projectId: "proj-456" },
        },
      );
      expect(result.data.remindedCount).toBe(1);
    });
  });
});
