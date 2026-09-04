/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createCheckRun,
  getCheckRuns,
  getCheckRunById,
  approveCheckRun,
  processCheckRun,
  deleteCheckRunItem,
} from "@/modules/finance/services/check-run.service.js";
import { prisma, runInTransaction } from "@pillar/database";
import { reportsQueue } from "@/common/queues.js";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";

const { mockTx } = vi.hoisted(() => {
  return {
    mockTx: {
      checkRun: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      checkRunItem: {
        create: vi.fn(),
        findMany: vi.fn(),
        updateMany: vi.fn(),
        delete: vi.fn(),
      },
      purchaseOrder: {
        findMany: vi.fn(),
      },
      expense: {
        findMany: vi.fn(),
      },
      paymentApplication: {
        findMany: vi.fn(),
      },
      retainageRelease: {
        findMany: vi.fn(),
      },
      lienWaiver: {
        create: vi.fn(),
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
        updateMany: vi.fn(),
      },
      checkRunItem: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        updateMany: vi.fn(),
        delete: vi.fn(),
      },
      perDiemRecord: {
        findMany: vi.fn(),
      },
      retainageRelease: {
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

vi.mock("@/common/queues.js", () => ({
  reportsQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-1" }),
  },
}));

vi.mock("@/modules/finance/services/ledger.service.js", () => ({
  ledgerService: {
    recordEntry: vi.fn().mockResolvedValue({ id: "ledger-1" }),
    recordEntries: vi.fn().mockResolvedValue({ count: 4 }),
  },
}));

describe("Check Run Service (Task H-4: Batch Item Processing & Single Active Draft)", () => {
  const tenantId = "tenant-check-100";
  const userId = "user-finance-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createCheckRun", () => {
    it("successfully creates a new draft check run when no active draft exists", async () => {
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
      vi.mocked(prisma.checkRun.findFirst).mockResolvedValue({
        id: "existing-draft-1",
        tenantId,
        runNumber: "CR-2026-001",
        status: "draft",
        deletedAt: null,
      } as any);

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

    it("enforces transactional concurrency guard if a concurrent request creates a draft", async () => {
      vi.mocked(prisma.checkRun.findFirst).mockResolvedValue(null);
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

  describe("approveCheckRun", () => {
    it("returns NOT_FOUND if check run does not exist", async () => {
      mockTx.checkRun.findFirst.mockResolvedValue(null);

      const result = await approveCheckRun("nonexistent", tenantId, userId);
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("returns INVALID_STATE if check run is not draft or review", async () => {
      mockTx.checkRun.findFirst.mockResolvedValue({
        id: "cr-1",
        tenantId,
        status: "processing",
      });

      const result = await approveCheckRun("cr-1", tenantId, userId);
      expect(result).toEqual({ error: "INVALID_STATE" });
    });

    it("approves draft check run successfully", async () => {
      mockTx.checkRun.findFirst
        .mockResolvedValueOnce({
          id: "cr-1",
          tenantId,
          status: "draft",
        })
        .mockResolvedValueOnce({
          id: "cr-1",
          tenantId,
          status: "approved",
          approvedBy: userId,
        });
      mockTx.checkRun.updateMany.mockResolvedValue({ count: 1 });

      const result = await approveCheckRun("cr-1", tenantId, userId);
      expect(result).toEqual({
        data: expect.objectContaining({ status: "approved" }),
      });
      expect(mockTx.checkRun.updateMany).toHaveBeenCalledWith({
        where: { id: "cr-1", tenantId, deletedAt: null },
        data: expect.objectContaining({
          status: "approved",
          approvedBy: userId,
        }),
      });
    });
  });

  describe("processCheckRun (Batch Processing & Performance Optimization)", () => {
    it("returns NOT_FOUND if check run does not exist", async () => {
      mockTx.checkRun.findFirst.mockResolvedValue(null);

      const result = await processCheckRun("nonexistent", tenantId);
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("returns INVALID_STATE if check run is not in approved status", async () => {
      mockTx.checkRun.findFirst.mockResolvedValue({
        id: "cr-1",
        tenantId,
        status: "draft",
      });

      const result = await processCheckRun("cr-1", tenantId);
      expect(result).toEqual({ error: "INVALID_STATE" });
    });

    it("processes batch items with parallel batch source lookups, bulk ledger inserts, and post-commit queue dispatch", async () => {
      const runId = "cr-batch-1";
      mockTx.checkRun.findFirst
        .mockResolvedValueOnce({
          id: runId,
          tenantId,
          status: "approved",
          paymentMethod: "ach",
        })
        .mockResolvedValueOnce({
          id: runId,
          tenantId,
          status: "processing",
          paymentMethod: "ach",
        });

      mockTx.checkRun.updateMany.mockResolvedValue({ count: 1 });

      const items = [
        {
          id: "item-1",
          sourceType: "purchase_order",
          sourceId: "po-101",
          payeeType: "vendor",
          payeeId: "vendor-1",
          amount: 5000,
        },
        {
          id: "item-2",
          sourceType: "expense",
          sourceId: "exp-202",
          payeeType: "worker",
          payeeId: "worker-1",
          amount: 350,
        },
        {
          id: "item-3",
          sourceType: "payment_application",
          sourceId: "pa-303",
          payeeType: "subcontractor",
          payeeId: "sub-1",
          amount: 25000,
        },
        {
          id: "item-4",
          sourceType: "retainage_release",
          sourceId: "rr-404",
          payeeType: "subcontractor",
          payeeId: "sub-1",
          amount: 8000,
        },
      ];
      mockTx.checkRunItem.findMany.mockResolvedValue(items);
      mockTx.checkRunItem.updateMany.mockResolvedValue({ count: 4 });

      // Mock batch source queries
      mockTx.purchaseOrder.findMany.mockResolvedValue([
        { id: "po-101", projectId: "proj-1", vendorId: "vendor-1" },
      ]);
      mockTx.expense.findMany.mockResolvedValue([
        { id: "exp-202", projectId: "proj-2" },
      ]);
      mockTx.paymentApplication.findMany.mockResolvedValue([
        { id: "pa-303", projectId: "proj-1", subcontractorId: "sub-1" },
      ]);
      mockTx.retainageRelease.findMany.mockResolvedValue([
        {
          id: "rr-404",
          retainageRecord: { projectId: "proj-3", subcontractorId: "sub-1" },
        },
      ]);

      mockTx.lienWaiver.create
        .mockResolvedValueOnce({ id: "lw-1" })
        .mockResolvedValueOnce({ id: "lw-2" })
        .mockResolvedValueOnce({ id: "lw-3" });

      const result = await processCheckRun(runId, tenantId);

      // Verify check run & items updated to cleared
      expect(mockTx.checkRunItem.updateMany).toHaveBeenCalledWith({
        where: { checkRunId: runId, tenantId, deletedAt: null },
        data: { status: "cleared" },
      });

      // Verify batch queries were executed with `id: { in: [...] }`
      expect(mockTx.purchaseOrder.findMany).toHaveBeenCalledWith({
        where: { id: { in: ["po-101"] }, tenantId, deletedAt: null },
        select: { id: true, projectId: true, vendorId: true },
      });
      expect(mockTx.expense.findMany).toHaveBeenCalledWith({
        where: { id: { in: ["exp-202"] }, tenantId, deletedAt: null },
        select: { id: true, projectId: true },
      });
      expect(mockTx.paymentApplication.findMany).toHaveBeenCalledWith({
        where: { id: { in: ["pa-303"] }, tenantId, deletedAt: null },
        select: { id: true, projectId: true, subcontractorId: true },
      });
      expect(mockTx.retainageRelease.findMany).toHaveBeenCalledWith({
        where: {
          id: { in: ["rr-404"] },
          deletedAt: null,
          retainageRecord: { tenantId, deletedAt: null },
        },
        select: {
          id: true,
          retainageRecord: {
            select: { projectId: true, subcontractorId: true },
          },
        },
      });

      // Verify bulk ledger records insertion
      expect(ledgerService.recordEntries).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            projectId: "proj-1",
            amount: 5000,
            sourceCategory: "PURCHASE_ORDER",
          }),
          expect.objectContaining({
            projectId: "proj-2",
            amount: 350,
            sourceCategory: "EXPENSE",
          }),
          expect.objectContaining({
            projectId: "proj-1",
            amount: 25000,
            sourceCategory: "PAYMENT_APPLICATION",
          }),
          expect.objectContaining({
            projectId: "proj-3",
            amount: 8000,
            sourceCategory: "RETAINAGE",
          }),
        ]),
        mockTx,
      );

      // Verify BullMQ jobs enqueued for the 3 vendor/subcontractor lien waivers
      expect(reportsQueue.add).toHaveBeenCalledTimes(3);

      expect(result).toEqual({
        data: expect.objectContaining({ status: "processing" }),
      });
    });
  });

  describe("deleteCheckRunItem", () => {
    it("returns NOT_FOUND if check run does not exist for tenant", async () => {
      vi.mocked(prisma.checkRun.findFirst).mockResolvedValue(null);

      const result = await deleteCheckRunItem("cr-1", "item-1", tenantId);
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("returns NOT_FOUND if item does not exist for tenant check run", async () => {
      vi.mocked(prisma.checkRun.findFirst).mockResolvedValue({
        id: "cr-1",
        tenantId,
      } as any);
      vi.mocked(prisma.checkRunItem.findFirst).mockResolvedValue(null);

      const result = await deleteCheckRunItem("cr-1", "item-missing", tenantId);
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("soft deletes item and updates check run totals", async () => {
      vi.mocked(prisma.checkRun.findFirst).mockResolvedValue({
        id: "cr-1",
        tenantId,
      } as any);
      vi.mocked(prisma.checkRunItem.findFirst).mockResolvedValue({
        id: "item-1",
        checkRunId: "cr-1",
        tenantId,
      } as any);

      mockTx.checkRunItem.findMany.mockResolvedValue([
        { id: "item-2", amount: 1500 },
      ]);
      mockTx.checkRunItem.updateMany.mockResolvedValue({ count: 1 });
      mockTx.checkRun.updateMany.mockResolvedValue({ count: 1 });

      const result = await deleteCheckRunItem("cr-1", "item-1", tenantId);
      expect(result).toEqual({ data: true });
      expect(mockTx.checkRunItem.updateMany).toHaveBeenCalledWith({
        where: { id: "item-1", tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
      expect(mockTx.checkRun.updateMany).toHaveBeenCalledWith({
        where: { id: "cr-1", tenantId, deletedAt: null },
        data: { totalItems: 1, totalAmount: 1500 },
      });
    });
  });

  describe("getCheckRuns and getCheckRunById", () => {
    it("returns list of check runs for the tenant", async () => {
      const mockRuns = [{ id: "cr-1", runNumber: "CR-2026-001", tenantId }];
      vi.mocked(prisma.checkRun.findMany).mockResolvedValue(mockRuns as any);

      const result = await getCheckRuns(tenantId);
      expect(prisma.checkRun.findMany).toHaveBeenCalledWith({
        where: { tenantId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        include: {
          _count: {
            select: {
              items: {
                where: { deletedAt: null },
              },
            },
          },
        },
        take: 50,
      });
      expect(result).toEqual({ data: mockRuns });
    });

    it("returns NOT_FOUND when check run does not exist", async () => {
      vi.mocked(prisma.checkRun.findFirst).mockResolvedValue(null);

      const result = await getCheckRunById("nonexistent", tenantId);
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });
});
