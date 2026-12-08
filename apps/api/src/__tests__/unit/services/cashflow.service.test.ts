/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  generateCashFlowForecast,
  getLatestCashFlowForecast,
} from "@/modules/finance/services/cashflow.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    financialLedgerRecord: {
      groupBy: vi.fn(),
    },
    paymentApplication: {
      findMany: vi.fn(),
    },
    purchaseOrder: {
      findMany: vi.fn(),
    },
    retainageRelease: {
      findMany: vi.fn(),
    },
    expense: {
      aggregate: vi.fn(),
    },
    cashFlowForecast: {
      create: vi.fn(),
      findFirst: vi.fn(),
    },
  },
  Prisma: {
    JsonNull: null,
  },
}));

describe("Cash Flow Forecasting Service (Phase 4: Cash Flow Accuracy)", () => {
  const tenantId = "tenant-100";
  const projectId = "project-100";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calculates actual starting cash position from financial ledger credits and debits", async () => {
    // Mock Ledger entries: $150,000 Credits, $50,000 Debits -> Net starting balance = $100,000
    vi.mocked(prisma.financialLedgerRecord.groupBy).mockResolvedValue([
      { entryType: "CREDIT", _sum: { amount: 150000 } },
      { entryType: "DEBIT", _sum: { amount: 50000 } },
    ] as unknown as Awaited<
      ReturnType<typeof prisma.financialLedgerRecord.groupBy>
    >);

    vi.mocked(prisma.paymentApplication.findMany).mockResolvedValue([]);
    vi.mocked(prisma.purchaseOrder.findMany).mockResolvedValue([]);
    vi.mocked(prisma.retainageRelease.findMany).mockResolvedValue([]);
    vi.mocked(prisma.expense.aggregate).mockResolvedValue({
      _sum: { amount: 0 },
    } as unknown as Awaited<ReturnType<typeof prisma.expense.aggregate>>);

    vi.mocked(prisma.cashFlowForecast.create).mockImplementation((async ({
      data,
    }: {
      data: Record<string, unknown>;
    }) => {
      return { id: "forecast-1", ...data };
    }) as unknown as typeof prisma.cashFlowForecast.create);

    const forecast = await generateCashFlowForecast(projectId, tenantId);

    expect(prisma.financialLedgerRecord.groupBy).toHaveBeenCalledWith({
      by: ["entryType", "currency"],
      where: { tenantId, projectId, currency: "USD" },
      _sum: { amount: true },
    });

    const dailyProjections = forecast.dailyProjections as Array<{
      date: string;
      projectedCashPosition: number;
      inflows: number;
      outflows: number;
    }>;

    expect(dailyProjections).toHaveLength(90);
    // With $100k starting balance and no inflows/outflows, day 0 position should be $100,000
    expect(dailyProjections[0]?.projectedCashPosition).toBe(100000);
    expect(dailyProjections[89]?.projectedCashPosition).toBe(100000);
  });

  it("defaults starting cash position to 0 when no ledger records exist", async () => {
    vi.mocked(prisma.financialLedgerRecord.groupBy).mockResolvedValue([]);
    vi.mocked(prisma.paymentApplication.findMany).mockResolvedValue([]);
    vi.mocked(prisma.purchaseOrder.findMany).mockResolvedValue([]);
    vi.mocked(prisma.retainageRelease.findMany).mockResolvedValue([]);
    vi.mocked(prisma.expense.aggregate).mockResolvedValue({
      _sum: { amount: 0 },
    } as unknown as Awaited<ReturnType<typeof prisma.expense.aggregate>>);

    vi.mocked(prisma.cashFlowForecast.create).mockImplementation((async ({
      data,
    }: {
      data: Record<string, unknown>;
    }) => {
      return { id: "forecast-2", ...data };
    }) as unknown as typeof prisma.cashFlowForecast.create);

    const forecast = await generateCashFlowForecast(projectId, tenantId);

    const dailyProjections = forecast.dailyProjections as Array<{
      date: string;
      projectedCashPosition: number;
    }>;

    expect(dailyProjections[0]?.projectedCashPosition).toBe(0);
  });

  it("correctly simulates inflows from approved and submitted pay apps, outflows from POs, retainage releases, and burn rate", async () => {
    // Starting balance: $5,000
    vi.mocked(prisma.financialLedgerRecord.groupBy).mockResolvedValue([
      { entryType: "CREDIT", _sum: { amount: 5000 } },
    ] as unknown as Awaited<
      ReturnType<typeof prisma.financialLedgerRecord.groupBy>
    >);

    // Recent expenses: $30,000 over 30 days -> $1,000 daily burn rate
    vi.mocked(prisma.expense.aggregate).mockResolvedValue({
      _sum: { amount: 30000 },
    } as unknown as Awaited<ReturnType<typeof prisma.expense.aggregate>>);

    const now = new Date();
    const approvedPayAppDate = new Date(now);
    approvedPayAppDate.setDate(approvedPayAppDate.getDate() - 25); // Due in 5 days (Net 30)

    const submittedPayAppDate = new Date(now);
    submittedPayAppDate.setDate(submittedPayAppDate.getDate() - 35); // Due in 10 days (Net 45)

    vi.mocked(prisma.paymentApplication.findMany).mockResolvedValue([
      {
        currentPaymentDue: 15000,
        dateOfApplication: approvedPayAppDate,
        applicationNumber: "PA-001",
        status: "approved",
      },
      {
        currentPaymentDue: 20000,
        dateOfApplication: submittedPayAppDate,
        applicationNumber: "PA-002",
        status: "submitted",
      },
    ] as unknown as Awaited<
      ReturnType<typeof prisma.paymentApplication.findMany>
    >);

    const poDate = new Date(now);
    poDate.setDate(poDate.getDate() - 12); // Due in 3 days (Net 15)
    vi.mocked(prisma.purchaseOrder.findMany).mockResolvedValue([
      {
        totalAmount: 4000,
        requiredByDate: poDate,
        poNumber: "1001",
        vendorName: "Steel Suppliers LLC",
      },
    ] as unknown as Awaited<ReturnType<typeof prisma.purchaseOrder.findMany>>);

    const releaseDate = new Date(now);
    releaseDate.setDate(releaseDate.getDate() + 7); // Due on day 7
    vi.mocked(prisma.retainageRelease.findMany).mockResolvedValue([
      {
        releaseAmount: 3000,
        releaseDate,
        retainageRecordId: "rec-1",
      },
    ] as unknown as Awaited<
      ReturnType<typeof prisma.retainageRelease.findMany>
    >);

    vi.mocked(prisma.cashFlowForecast.create).mockImplementation((async ({
      data,
    }: {
      data: Record<string, unknown>;
    }) => {
      return { id: "forecast-3", ...data };
    }) as unknown as typeof prisma.cashFlowForecast.create);

    const forecast = await generateCashFlowForecast(projectId, tenantId);

    expect(prisma.paymentApplication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          projectId,
          tenantId,
          deletedAt: null,
          status: { in: ["approved", "submitted"] },
        }),
      }),
    );

    expect(prisma.purchaseOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          projectId,
          tenantId,
          deletedAt: null,
          status: "approved",
        }),
      }),
    );

    expect(prisma.retainageRelease.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId,
          deletedAt: null,
          status: "approved",
          paidAt: null,
          retainageRecord: {
            projectId,
            deletedAt: null,
          },
        }),
      }),
    );

    const dailyProjections = forecast.dailyProjections as Array<{
      date: string;
      projectedCashPosition: number;
      inflows: number;
      outflows: number;
    }>;

    // Day 0: $5,000 starting - $1,000 burn rate = $4,000
    expect(dailyProjections[0]?.projectedCashPosition).toBe(4000);

    // Day 3: PO of $4,000 + $1,000 burn rate
    expect(dailyProjections[3]?.outflows).toBe(5000);

    // Day 5: PayApp PA-001 inflow of $15,000
    expect(dailyProjections[5]?.inflows).toBe(15000);

    // Day 7: Retainage release of $3,000 + $1,000 burn rate
    expect(dailyProjections[7]?.outflows).toBe(4000);

    // Day 10: Submitted PayApp PA-002 inflow of $20,000
    expect(dailyProjections[10]?.inflows).toBe(20000);
  });

  it("fetches the latest forecast for a project ordered by date", async () => {
    const mockForecast = {
      id: "forecast-latest",
      projectId,
      tenantId,
      forecastDate: new Date("2026-08-18"),
    };

    vi.mocked(prisma.cashFlowForecast.findFirst).mockResolvedValue(
      mockForecast as unknown as Awaited<
        ReturnType<typeof prisma.cashFlowForecast.findFirst>
      >,
    );

    const result = await getLatestCashFlowForecast(projectId, tenantId);

    expect(prisma.cashFlowForecast.findFirst).toHaveBeenCalledWith({
      where: { projectId, tenantId },
      orderBy: { forecastDate: "desc" },
    });
    expect(result).toEqual(mockForecast);
  });
});
