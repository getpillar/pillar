import { describe, it, expect, vi, beforeEach } from "vitest";
import { ownerReportApi } from "@/lib/api/reports.api";
import { api } from "@/lib/api/core";

vi.mock("@/lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe("Owner Reports API Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("list calls GET /reports/projects/:projectId/owner-reports", async () => {
    const mockReports = [
      {
        id: "rep-1",
        tenantId: "tenant-1",
        projectId: "proj-1",
        status: "COMPLETED" as const,
        documentUrl: "https://s3.local/owner-report-1.pdf",
        startDate: "2026-08-01T00:00:00.000Z",
        endDate: "2026-08-07T00:00:00.000Z",
        createdAt: "2026-08-07T12:00:00.000Z",
        updatedAt: "2026-08-07T12:05:00.000Z",
      },
    ];

    vi.mocked(api.get).mockResolvedValue({ data: mockReports } as never);

    const result = await ownerReportApi.list("proj-1");

    expect(api.get).toHaveBeenCalledWith(
      "/reports/projects/proj-1/owner-reports",
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe("rep-1");
    expect(result[0]?.status).toBe("COMPLETED");
  });

  it("get calls GET /reports/projects/:projectId/owner-reports/:reportId", async () => {
    const mockReport = {
      id: "rep-1",
      tenantId: "tenant-1",
      projectId: "proj-1",
      status: "COMPLETED" as const,
      documentUrl: "https://s3.local/owner-report-1.pdf",
      startDate: "2026-08-01T00:00:00.000Z",
      endDate: "2026-08-07T00:00:00.000Z",
      createdAt: "2026-08-07T12:00:00.000Z",
      updatedAt: "2026-08-07T12:05:00.000Z",
    };

    vi.mocked(api.get).mockResolvedValue({ data: mockReport } as never);

    const result = await ownerReportApi.get("proj-1", "rep-1");

    expect(api.get).toHaveBeenCalledWith(
      "/reports/projects/proj-1/owner-reports/rep-1",
    );
    expect(result.id).toBe("rep-1");
    expect(result.documentUrl).toBe("https://s3.local/owner-report-1.pdf");
  });

  it("create calls POST /reports/projects/:projectId/owner-reports", async () => {
    const mockResponse = {
      id: "rep-2",
      status: "DRAFT_PENDING",
    };

    vi.mocked(api.post).mockResolvedValue({ data: mockResponse } as never);

    const result = await ownerReportApi.create("proj-1", {
      startDate: "2026-08-08T00:00:00.000Z",
      endDate: "2026-08-14T00:00:00.000Z",
    });

    expect(api.post).toHaveBeenCalledWith(
      "/reports/projects/proj-1/owner-reports",
      {
        startDate: "2026-08-08T00:00:00.000Z",
        endDate: "2026-08-14T00:00:00.000Z",
      },
    );
    expect(result.id).toBe("rep-2");
    expect(result.status).toBe("DRAFT_PENDING");
  });
});
