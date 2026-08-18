import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createCheckRun,
  getCheckRuns,
  getCheckRunById,
} from "@/modules/finance/services/check-run.service.js";
import { prisma, runInTransaction } from "@pillar/database";

const { mockTx } = vi.hoisted(() => {
  return {
    mockTx: {
      checkRun: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      checkRunItem: {
        create: vi.fn(),
        findMany: vi.fn(),
        updateMany: vi.fn(),
      },
      sequence: {
        findUnique: vi.fn(),
        upsert: vi.fn(),
      },
    },
  };
});

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      checkRun: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      checkRunItem: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        updateMany: vi.fn(),
        delete: vi.fn(),
      },
      perDiemRecord: {
        findMany: vi.fn(),
      },
    },
    runInTransaction: vi
      .fn()
      .mockImplementation(
        async (callback: (tx: typeof mockTx) => Promise<unknown>) => {
          return callback(mockTx);
        },
      ),
  };
});

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("CR-2026-001"),
}));

describe("Check Run Service & Single Active Draft Constraint (Task H-6)", () => {
  const tenantId = "tenant-check-100";
  const userId = "user-finance-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createCheckRun", () => {
    it("successfully creates a new draft check run when no active draft exists", async () => {
      // No existing draft check run
      vi.mocked(prisma.checkRun.findFirst).mockResolvedValue(null);
      mockTx.checkRun.findFirst.mockResolvedValue(null);

      const createdRun = {
        id: "cr-1",
        tenantId,
        runNumber: "CR-2026-001",
        title: "Weekly AP Run",
        runDate: new Date("2026-08-18"),
        status: "draft",
        createdBy: userId,
      };

      mockTx.checkRun.create.mockResolvedValue(createdRun);

      const result = await createCheckRun({
        tenantId,
        userId,
        title: "Weekly AP Run",
        runDate: "2026-08-18",
        paymentMethod: "check",
      });

      expect(prisma.checkRun.findFirst).toHaveBeenCalledWith({
        where: {
          tenantId,
          status: "draft",
          deletedAt: null,
        },
      });

      expect(result).toEqual({ data: createdRun });
      expect(mockTx.checkRun.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId,
            runNumber: "CR-2026-001",
            title: "Weekly AP Run",
            createdBy: userId,
          }),
        }),
      );
    });

    it("rejects check run creation with ACTIVE_DRAFT_EXISTS when an active draft check run already exists", async () => {
      // Existing draft check run exists
      vi.mocked(prisma.checkRun.findFirst).mockResolvedValue({
        id: "existing-draft-1",
        tenantId,
        runNumber: "CR-2026-001",
        status: "draft",
        deletedAt: null,
      } as unknown as Awaited<ReturnType<typeof prisma.checkRun.findFirst>>);

      const result = await createCheckRun({
        tenantId,
        userId,
        title: "Another AP Run",
        runDate: "2026-08-18",
      });

      expect(result).toEqual({
        error: "ACTIVE_DRAFT_EXISTS",
        message: expect.stringContaining("CR-2026-001"),
      });

      expect(runInTransaction).not.toHaveBeenCalled();
      expect(mockTx.checkRun.create).not.toHaveBeenCalled();
    });

    it("allows check run creation when existing check runs are completed, approved, or void", async () => {
      // No draft exists (only completed / void runs exist)
      vi.mocked(prisma.checkRun.findFirst).mockResolvedValue(null);
      mockTx.checkRun.findFirst.mockResolvedValue(null);

      const createdRun = {
        id: "cr-2",
        tenantId,
        runNumber: "CR-2026-002",
        title: "New AP Run",
        status: "draft",
      };
      mockTx.checkRun.create.mockResolvedValue(createdRun);

      const result = await createCheckRun({
        tenantId,
        userId,
        title: "New AP Run",
        runDate: "2026-08-20",
      });

      expect(result).toEqual({ data: createdRun });
      expect(mockTx.checkRun.create).toHaveBeenCalled();
    });

    it("enforces transactional concurrency guard if a concurrent request creates a draft", async () => {
      // Pre-check passed
      vi.mocked(prisma.checkRun.findFirst).mockResolvedValue(null);
      // In-transaction concurrency check catches a race condition
      mockTx.checkRun.findFirst.mockResolvedValue({
        id: "concurrent-draft-id",
        tenantId,
        status: "draft",
      });

      const result = await createCheckRun({
        tenantId,
        userId,
        title: "Concurrent AP Run",
        runDate: "2026-08-18",
      });

      expect(result).toEqual({
        error: "ACTIVE_DRAFT_EXISTS",
        message:
          "An active draft check run already exists for this organization.",
      });

      expect(mockTx.checkRun.create).not.toHaveBeenCalled();
    });
  });

  describe("getCheckRuns and getCheckRunById", () => {
    it("returns list of check runs for the tenant", async () => {
      const mockRuns = [{ id: "cr-1", runNumber: "CR-2026-001", tenantId }];
      vi.mocked(prisma.checkRun.findMany).mockResolvedValue(
        mockRuns as unknown as Awaited<
          ReturnType<typeof prisma.checkRun.findMany>
        >,
      );

      const result = await getCheckRuns(tenantId);
      expect(result).toEqual({ data: mockRuns });
      expect(prisma.checkRun.findMany).toHaveBeenCalledWith({
        where: { tenantId },
        orderBy: { createdAt: "desc" },
        include: { _count: { select: { items: true } } },
        take: 50,
      });
    });

    it("returns NOT_FOUND when check run does not exist", async () => {
      vi.mocked(prisma.checkRun.findUnique).mockResolvedValue(null);

      const result = await getCheckRunById("nonexistent", tenantId);
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });
});
