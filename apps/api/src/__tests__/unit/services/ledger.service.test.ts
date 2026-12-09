/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ledgerService } from "@/modules/finance/services/ledger.service";
import { mockFinancialLedgerRecord } from "../test-utils/mock-factories";
import { prisma, Prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      financialLedgerRecord: {
        create: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        groupBy: vi.fn(),
      },
    },
    Prisma: {
      JsonNull: "JsonNull",
      Decimal: class {
        value: unknown;
        constructor(value: unknown) {
          this.value = value;
        }
        toNumber() {
          return Number(this.value);
        }
      },
    },
  };
});

describe("Ledger Service", () => {
  const tenantId = "tenant-1";
  const projectId = "proj-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("recordEntry", () => {
    it("should create a new ledger record", async () => {
      vi.mocked(prisma.financialLedgerRecord.create).mockResolvedValue(
        mockFinancialLedgerRecord({ id: "ledger-1" }),
      );

      const params = {
        tenantId,
        projectId,
        amount: 500.5,
        entryType: "DEBIT" as const,
        sourceCategory: "EXPENSE" as const,
        sourceId: "exp-1",
        description: "Lumber materials",
      };

      const result = await ledgerService.recordEntry(params);

      expect(result.id).toBe("ledger-1");
      expect(prisma.financialLedgerRecord.create).toHaveBeenCalledWith({
        data: {
          ...params,
          legalEntityId: null,
          currency: "USD",
          baseCurrency: "USD",
          fxRate: 1,
          baseAmount: 500.5,
          metadata: "JsonNull", // Default Prisma.JsonNull
          recordedBy: undefined,
        },
      });
    });

    it("should accept a transaction client and bypass the global prisma instance", async () => {
      const mockTx = {
        financialLedgerRecord: {
          create: vi.fn().mockResolvedValue({ id: "tx-ledger-1" }),
        },
      };

      const params = {
        tenantId,
        projectId,
        amount: 1000,
        entryType: "CREDIT" as const,
        sourceCategory: "PAYMENT_APPLICATION" as const,
        sourceId: "app-1",
        description: "Initial deposit",
      };

      const result = await ledgerService.recordEntry(
        params,
        mockTx as unknown as Prisma.TransactionClient,
      );

      expect(result.id).toBe("tx-ledger-1");
      expect(mockTx.financialLedgerRecord.create).toHaveBeenCalled();
      expect(prisma.financialLedgerRecord.create).not.toHaveBeenCalled();
    });
  });

  describe("getProjectLedger", () => {
    it("should fetch records, total count, and correctly calculate balance", async () => {
      vi.mocked(prisma.financialLedgerRecord.findMany).mockResolvedValue([
        mockFinancialLedgerRecord({ id: "rec-1" }),
      ]);
      vi.mocked(prisma.financialLedgerRecord.count).mockResolvedValue(10);

      // Mocking groupBy which returns an array of aggregate objects
      vi.mocked(prisma.financialLedgerRecord.groupBy).mockResolvedValue([
        { entryType: "CREDIT", _sum: { amount: new Prisma.Decimal(5000) } },
        { entryType: "DEBIT", _sum: { amount: new Prisma.Decimal(1200) } },
      ] as any);

      const result = await ledgerService.getProjectLedger(tenantId, projectId);

      expect(result.records).toHaveLength(1);
      expect(result.totalCount).toBe(10);

      // 5000 - 1200 = 3800
      expect(result.totalCredits).toBe(5000);
      expect(result.totalDebits).toBe(1200);
      expect(result.balance).toBe(3800);
    });

    it("should handle empty ledger gracefully", async () => {
      vi.mocked(prisma.financialLedgerRecord.findMany).mockResolvedValue([]);
      vi.mocked(prisma.financialLedgerRecord.count).mockResolvedValue(0);
      vi.mocked(prisma.financialLedgerRecord.groupBy).mockResolvedValue([]);

      const result = await ledgerService.getProjectLedger(tenantId, projectId);

      expect(result.records).toHaveLength(0);
      expect(result.totalCount).toBe(0);
      expect(result.totalCredits).toBe(0);
      expect(result.totalDebits).toBe(0);
      expect(result.balance).toBe(0);
    });
  });

  describe("streamProjectLedgerCsv & CSV injection protection (ARCH-04)", () => {
    it("streams CSV in cursor-paginated batches without count/groupBy and neutralizes CWE-1236 triggers", async () => {
      const batch = [
        mockFinancialLedgerRecord({
          id: "rec-csv-1",
          recordedAt: new Date("2026-10-01T12:00:00.000Z"),
          entryType: "DEBIT",
          sourceCategory: "EXPENSE",
          sourceId: "=CMD('calc')",
          description: "+Malicious formula",
          amount: new Prisma.Decimal(125.5),
          currency: "USD",
          recordedBy: "user-1",
        }),
      ];

      vi.mocked(prisma.financialLedgerRecord.findMany).mockResolvedValueOnce(
        batch as any,
      );

      const chunks: string[] = [];
      for await (const chunk of ledgerService.streamProjectLedgerCsv(
        tenantId,
        projectId,
        { limit: 500 },
      )) {
        chunks.push(chunk);
      }

      const fullCsv = chunks.join("");
      expect(fullCsv).toContain(
        "Timestamp,Entry Type,Category,Source ID,Description,Amount,Currency,Recorded By",
      );
      expect(fullCsv).toContain("\"'=CMD('calc')\"");
      expect(fullCsv).toContain('"\'+Malicious formula"');
      expect(prisma.financialLedgerRecord.count).not.toHaveBeenCalled();
      expect(prisma.financialLedgerRecord.groupBy).not.toHaveBeenCalled();
    });
  });
});
