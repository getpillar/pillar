import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatMoneyFixed, money, sumMoney } from "@pillar/shared";

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    project: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    subcontractor: { findFirst: vi.fn() },
    contract: { findFirst: vi.fn() },
    changeOrder: { aggregate: vi.fn() },
    paymentApplication: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    retainageRecord: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    retainageRelease: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    financialLedgerRecord: {
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
      groupBy: vi.fn(),
    },
    expense: { aggregate: vi.fn() },
    changeOrderItem: { aggregate: vi.fn() },
    purchaseOrder: { aggregate: vi.fn() },
    budgetItem: { findUnique: vi.fn(), updateMany: vi.fn() },
    tenantMembership: { findMany: vi.fn() },
  };
  const prismaObj = {
    ...tx,
    $transaction: vi.fn((cb: (txClient: typeof tx) => unknown) => cb(tx)),
  };
  return { mockTx: tx, mockPrisma: prismaObj };
});

vi.mock("@pillar/database", () => ({
  prisma: mockPrisma,
  runInTransaction: vi.fn((cb: (txClient: typeof mockTx) => unknown) =>
    cb(mockTx),
  ),
  Prisma: {
    JsonNull: null,
    Decimal: class MockDecimal {
      private readonly value: string | number;
      constructor(value: string | number) {
        this.value = value;
      }
      toNumber() {
        return Number(this.value);
      }
      toString() {
        return String(this.value);
      }
    },
  },
}));

vi.mock("@/common/queues.js", () => ({
  reportsQueue: { add: vi.fn().mockResolvedValue({ id: "job-1" }) },
  emailQueue: { add: vi.fn().mockResolvedValue({ id: "job-2" }) },
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/common/services/audit.service.js", () => ({
  auditLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/common/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("PA-001"),
  generateSequenceInt: vi.fn().mockResolvedValue(1),
}));

import { createPaymentApplication } from "@/modules/finance/services/payment-application.service.js";
import {
  approveRetainageRelease,
  requestRetainageRelease,
} from "@/modules/finance/services/retainage.service.js";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";
import { recalculateBudgetItemActualCost } from "@/modules/budget/services/budget-recalc.service.js";
import { calculateChangeOrderSummary } from "@/modules/change-orders/domain/change-order.rules.js";
import { formatCsvRow, sanitizeRecordForCsv } from "@/common/utils/csv.util.js";

describe("FIN-01: Enterprise Financial Integrity Regression Suite", () => {
  const tenantId = "tenant-fin01";
  const projectId = "proj-fin01";
  const userId = "user-fin01";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("1. Payment Application & 1,000-line Retainage Reconciliation", () => {
    it("reconciles 1,000 odd-cent line items and 7.5% retainage allocation with $0.00 discrepancy", async () => {
      const lineItems = Array.from({ length: 1000 }, (_, idx) => {
        const scheduledCents = 10_000 + idx * 7;
        const thisPeriodCents = 100 + ((idx * 13) % 97); // 1.00 .. 1.96 per line
        return {
          description: `CSI Line ${idx + 1}`,
          scheduledValue: Number((scheduledCents / 100).toFixed(2)),
          workCompletedFromPrevious: 0,
          workCompletedThisPeriod: Number((thisPeriodCents / 100).toFixed(2)),
          materialsPresentlyStored: 0,
        };
      });

      const expectedGross = sumMoney(
        lineItems.map((i) => i.workCompletedThisPeriod),
        2,
      );
      const retainagePercentage = 7.5;
      const expectedTotalRetainage = expectedGross
        .times(retainagePercentage)
        .div(100, 2);
      const expectedEarnedLessRetainage = expectedGross.minus(
        expectedTotalRetainage,
      );

      mockPrisma.project.findUnique.mockResolvedValue({
        id: projectId,
        tenantId,
        budget: 1_000_000,
        currency: "USD",
        deletedAt: null,
      });
      mockTx.changeOrder.aggregate.mockResolvedValue({
        _sum: { approvedCost: 0 },
      });
      mockTx.paymentApplication.aggregate.mockResolvedValue({
        _sum: { currentPaymentDue: 0 },
      });
      mockTx.paymentApplication.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({
          id: "pa-1000",
          ...data,
          lineItems: (data.lineItems as { create: unknown[] }).create,
        }),
      );

      const res = await createPaymentApplication(tenantId, {
        projectId,
        applicationNumber: 1,
        periodStart: "2026-01-01",
        periodEnd: "2026-01-31",
        dateOfApplication: "2026-01-31",
        retainagePercentage,
        lineItems,
      });

      expect(res.data).toBeDefined();
      const createdPayload = mockTx.paymentApplication.create.mock.calls[0]?.[0]
        ?.data as Record<string, unknown>;
      expect(createdPayload.totalCompletedAndStored).toBe(
        expectedGross.toNumber(2),
      );
      expect(createdPayload.totalRetainage).toBe(
        expectedTotalRetainage.toNumber(2),
      );
      expect(createdPayload.totalEarnedLessRetainage).toBe(
        expectedEarnedLessRetainage.toNumber(2),
      );

      const createdLines = (
        createdPayload.lineItems as {
          create: Array<{ retainage: number; totalCompletedAndStored: number }>;
        }
      ).create;
      expect(createdLines).toHaveLength(1000);

      const sumOfLineRetainage = sumMoney(
        createdLines.map((l) => l.retainage),
        2,
      );
      expect(sumOfLineRetainage.toFixed(2)).toBe(
        expectedTotalRetainage.toFixed(2),
      );
      expect(sumOfLineRetainage.minus(expectedTotalRetainage).toFixed(2)).toBe(
        "0.00",
      );
    });
  });

  describe("2. Retainage Penny-Exact Release Boundaries", () => {
    it("permits exact 0.10 + 0.20 = 0.30 release without binary float rejection and settles balance to 0.00", async () => {
      mockTx.$queryRaw.mockResolvedValue([{ id: "ret-1" }]);
      mockTx.retainageRecord.findUnique.mockResolvedValue({
        id: "ret-1",
        tenantId,
        projectId,
        retainedAmount: 0.3,
        balanceHeld: 0.3,
        releasedAmount: 0,
        status: "held",
        deletedAt: null,
      });
      mockTx.retainageRelease.aggregate.mockResolvedValue({
        _sum: { releaseAmount: 0 },
      });
      mockTx.retainageRelease.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({
          id: "rel-1",
          ...data,
        }),
      );

      // Binary float: 0.1 + 0.2 = 0.30000000000000004 > 0.30, whereas MoneyDecimal is exact 0.30 <= 0.30
      const exactSum = money("0.10").plus("0.20").toNumber(2);
      const releaseReq = await requestRetainageRelease(
        "ret-1",
        tenantId,
        userId,
        {
          releaseAmount: exactSum,
          releaseDate: "2026-01-31",
          releaseReason: "Substantial completion",
        },
      );
      expect("error" in releaseReq).toBe(false);
      expect((releaseReq as { data: unknown }).data).toBeDefined();

      mockTx.retainageRelease.findUnique.mockResolvedValue({
        id: "rel-1",
        retainageRecordId: "ret-1",
        releaseAmount: 0.3,
        status: "pending",
        conditions: [],
        deletedAt: null,
      });
      mockTx.retainageRelease.update.mockResolvedValue({
        id: "rel-1",
        status: "approved",
        releaseAmount: 0.3,
      });
      mockTx.retainageRecord.update.mockResolvedValue({
        id: "ret-1",
        balanceHeld: 0,
        releasedAmount: 0.3,
        status: "released",
      });

      const approveRes = await approveRetainageRelease(
        "rel-1",
        tenantId,
        userId,
      );
      expect("error" in approveRes).toBe(false);
      expect(mockTx.retainageRecord.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "ret-1" },
          data: expect.objectContaining({
            releasedAmount: 0.3,
            balanceHeld: 0,
            status: "released",
          }),
        }),
      );
    });
  });

  describe("3. Multi-Currency Ledger Segregation & Project Currency Resolution", () => {
    it("resolves project.currency instead of defaulting to USD when recording omitted currency", async () => {
      mockTx.project.findFirst.mockResolvedValue({ currency: "eur" });
      mockTx.financialLedgerRecord.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({
          id: "led-1",
          ...data,
        }),
      );

      await ledgerService.recordEntry(
        {
          tenantId,
          projectId,
          amount: 1250.55,
          entryType: "DEBIT",
          sourceCategory: "EXPENSE",
          sourceId: "exp-eur-1",
          description: "Euro supplier invoice",
        },
        mockTx as never,
      );

      expect(mockTx.financialLedgerRecord.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          currency: "EUR",
          amount: 1250.55,
        }),
      });
    });

    it("segregates mixed-currency project ledgers into totalsByCurrency with null aggregate scalar totals", async () => {
      mockPrisma.financialLedgerRecord.findMany.mockResolvedValue([
        { id: "r1", entryType: "CREDIT", currency: "USD", amount: "1000.10" },
        { id: "r2", entryType: "DEBIT", currency: "EUR", amount: "200.20" },
      ]);
      mockPrisma.financialLedgerRecord.count.mockResolvedValue(2);
      mockPrisma.financialLedgerRecord.groupBy.mockResolvedValue([
        { entryType: "CREDIT", currency: "USD", _sum: { amount: "1000.10" } },
        { entryType: "DEBIT", currency: "USD", _sum: { amount: "0.05" } },
        { entryType: "CREDIT", currency: "EUR", _sum: { amount: "500.00" } },
        { entryType: "DEBIT", currency: "EUR", _sum: { amount: "200.20" } },
      ]);

      const result = await ledgerService.getProjectLedger(tenantId, projectId, {
        limit: 50,
        offset: 0,
      });

      expect(result.hasMixedCurrencies).toBe(true);
      expect(result.currency).toBe("MIXED");
      expect(result.balance).toBeNull();
      expect(result.totalCredits).toBeNull();
      expect(result.totalDebits).toBeNull();
      expect(result.totalsByCurrency).toEqual([
        {
          currency: "EUR",
          totalCredits: 500,
          totalDebits: 200.2,
          balance: 299.8,
        },
        {
          currency: "USD",
          totalCredits: 1000.1,
          totalDebits: 0.05,
          balance: 1000.05,
        },
      ]);
    });

    it("filters by currency and returns scalar balance when ledger contains one currency", async () => {
      mockPrisma.financialLedgerRecord.findMany.mockResolvedValue([
        { id: "r1", entryType: "CREDIT", currency: "GBP", amount: "0.10" },
        { id: "r2", entryType: "CREDIT", currency: "GBP", amount: "0.20" },
      ]);
      mockPrisma.financialLedgerRecord.count.mockResolvedValue(2);
      mockPrisma.financialLedgerRecord.groupBy.mockResolvedValue([
        { entryType: "CREDIT", currency: "GBP", _sum: { amount: "0.30" } },
      ]);

      const result = await ledgerService.getProjectLedger(tenantId, projectId, {
        limit: 50,
        offset: 0,
        currency: "gbp",
      });

      expect(mockPrisma.financialLedgerRecord.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ currency: "GBP" }),
        }),
      );
      expect(result.hasMixedCurrencies).toBe(false);
      expect(result.currency).toBe("GBP");
      expect(result.totalCredits).toBe(0.3);
      expect(result.balance).toBe(0.3);
    });
  });

  describe("4. CSV Formula Injection (CWE-1236) & Large Decimal Formatting", () => {
    it("neutralizes all spreadsheet formula prefixes and formats 15-digit Decimal strings accurately", async () => {
      const records = [
        {
          id: "rec-1",
          recordedAt: new Date("2026-01-15T12:00:00.000Z"),
          entryType: "CREDIT",
          sourceCategory: "MANUAL_ADJUSTMENT",
          description: '=cmd|" /C calc"!A0',
          amount: "9999999999999.99",
          currency: "USD",
          sourceId: "+1+1",
          recordedBy: "-2+3",
        },
      ];

      const csv = ledgerService.generateCsv(records as never);
      expect(csv).toContain("'=cmd");
      expect(csv).toContain("'+1+1");
      expect(csv).toContain("'-2+3");
      expect(csv).toContain("9999999999999.99");

      mockPrisma.financialLedgerRecord.findMany.mockResolvedValueOnce(records);
      const chunks: string[] = [];
      for await (const chunk of ledgerService.streamProjectLedgerCsv(
        tenantId,
        projectId,
        {},
      )) {
        chunks.push(chunk);
      }
      const streamed = chunks.join("");
      expect(streamed).toContain("'=cmd");
      expect(streamed).toContain("9999999999999.99");

      const sanitizedAnalytics = sanitizeRecordForCsv({
        Description: "@SUM(A1:A2)",
        Vendor: "\t=1+1",
        "Amount ($)": formatMoneyFixed("1234567890123.45", 2),
      });
      expect(sanitizedAnalytics.Description).toBe("'@SUM(A1:A2)");
      expect(sanitizedAnalytics.Vendor).toBe("'\t=1+1");
      expect(sanitizedAnalytics["Amount ($)"]).toBe("1234567890123.45");

      expect(formatCsvRow(["\r=BAD"])).toBe('"\'\r=BAD"');
    });
  });

  describe("5. Budget Recalculation & Change Order Exact Arithmetic", () => {
    it("evaluates alertThreshold without floating-point boundary drift", async () => {
      mockTx.expense.aggregate.mockResolvedValue({
        _sum: { amount: "80.00" },
      });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: "20.00" },
      });
      mockTx.purchaseOrder.aggregate.mockResolvedValue({
        _sum: { totalAmount: "0.00" },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue({
        id: "bi-1",
        projectId,
        category: "Concrete",
        estimatedCost: "80.00",
        alertThreshold: "80",
        alertSent: false,
      });
      mockTx.tenantMembership.findMany.mockResolvedValue([]);
      mockTx.budgetItem.updateMany.mockResolvedValue({ count: 1 });

      await recalculateBudgetItemActualCost(mockTx as never, "bi-1", tenantId);

      // revisedCost = 80 + 20 = 100; 80% threshold = 80; actual = 80 => exact boundary hit -> alertSent = true
      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actualCost: 80,
            revisedCost: 100,
            alertSent: true,
          }),
        }),
      );
    });

    it("computes change order summary sums without 0.1 + 0.2 drift", () => {
      const summary = calculateChangeOrderSummary([
        { status: "approved", estimatedCost: 0.1, approvedCost: 0.1 },
        { status: "approved", estimatedCost: 0.2, approvedCost: 0.2 },
        { status: "submitted", estimatedCost: 0.7, approvedCost: null },
      ]);
      expect(summary.totalApproved).toBe(0.3);
      expect(summary.totalEstimated).toBe(1);
    });
  });
});
