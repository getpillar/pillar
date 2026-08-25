import { describe, it, expect, vi, beforeEach } from "vitest";
import { ledgerApi } from "@/lib/api/ledger.api";
import { api } from "@/lib/api/core";

vi.mock("@/lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe("Ledger API Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getProjectLedger calls GET /projects/:projectId/ledger with query params", async () => {
    const mockResponse = {
      data: {
        data: {
          records: [
            {
              id: "rec-1",
              tenantId: "tenant-1",
              projectId: "proj-1",
              amount: 5000,
              currency: "USD",
              entryType: "CREDIT",
              sourceCategory: "EXPENSE",
              sourceId: "EXP-1",
              description: "Test transaction",
              recordedAt: "2026-08-25T10:00:00Z",
              recordedBy: "user-1",
            },
          ],
          totalCount: 1,
          balance: 5000,
          totalCredits: 5000,
          totalDebits: 0,
        },
      },
    };

    vi.mocked(api.get).mockResolvedValue(mockResponse);

    const result = await ledgerApi.getProjectLedger("proj-1", {
      entryType: "CREDIT",
      limit: 25,
      offset: 0,
    });

    expect(api.get).toHaveBeenCalledWith("/projects/proj-1/ledger", {
      params: {
        entryType: "CREDIT",
        limit: 25,
        offset: 0,
      },
    });
    expect(result.records).toHaveLength(1);
    expect(result.balance).toBe(5000);
  });

  it("createEntry calls POST /projects/:projectId/ledger with payload", async () => {
    const mockCreated = {
      data: {
        data: {
          id: "rec-new",
          tenantId: "tenant-1",
          projectId: "proj-1",
          amount: 1500,
          currency: "USD",
          entryType: "DEBIT",
          sourceCategory: "MANUAL_ADJUSTMENT",
          sourceId: "ADJ-1",
          description: "Manual adjustment entry",
          recordedAt: "2026-08-25T12:00:00Z",
        },
      },
    };

    vi.mocked(api.post).mockResolvedValue(mockCreated);

    const result = await ledgerApi.createEntry("proj-1", {
      amount: 1500,
      currency: "USD",
      entryType: "DEBIT",
      sourceCategory: "MANUAL_ADJUSTMENT",
      sourceId: "ADJ-1",
      description: "Manual adjustment entry",
    });

    expect(api.post).toHaveBeenCalledWith("/projects/proj-1/ledger", {
      amount: 1500,
      currency: "USD",
      entryType: "DEBIT",
      sourceCategory: "MANUAL_ADJUSTMENT",
      sourceId: "ADJ-1",
      description: "Manual adjustment entry",
    });
    expect(result.id).toBe("rec-new");
  });

  it("exportCsv calls GET /projects/:projectId/ledger/export/csv with responseType blob", async () => {
    const mockBlob = new Blob(["test,csv,data"], { type: "text/csv" });
    vi.mocked(api.get).mockResolvedValue({ data: mockBlob });

    const result = await ledgerApi.exportCsv("proj-1", { search: "test" });

    expect(api.get).toHaveBeenCalledWith("/projects/proj-1/ledger/export/csv", {
      params: { search: "test" },
      responseType: "blob",
    });
    expect(result).toBe(mockBlob);
  });
});
