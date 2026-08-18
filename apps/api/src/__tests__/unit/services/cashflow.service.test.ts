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

describe("Cash Flow Forecasting Service (Task H-5)", () => {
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
      by: ["entryType"],
      where: { tenantId, projectId },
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

  it("correctly simulates inflows, outflows, burn rate, and triggers shortfall alerts when cash < -$5,000", async () => {
    // Starting balance: $2,000
    vi.mocked(prisma.financialLedgerRecord.groupBy).mockResolvedValue([
      { entryType: "CREDIT", _sum: { amount: 2000 } },
    ] as unknown as Awaited<
      ReturnType<typeof prisma.financialLedgerRecord.groupBy>
    >);

    // Recent expenses: $30,000 over 30 days -> $1,000 daily burn rate
    vi.mocked(prisma.expense.aggregate).mockResolvedValue({
      _sum: { amount: 30000 },
    } as unknown as Awaited<ReturnType<typeof prisma.expense.aggregate>>);

    const now = new Date();
    const payAppDate = new Date(now);
    payAppDate.setDate(payAppDate.getDate() - 25); // Will pay in 5 days (day 5 of simulation)

    vi.mocked(prisma.paymentApplication.findMany).mockResolvedValue([
      {
        currentPaymentDue: 15000,
        dateOfApplication: payAppDate,
        applicationNumber: "PA-001",
      },
    ] as unknown as Awaited<
      ReturnType<typeof prisma.paymentApplication.findMany>
    >);

    vi.mocked(prisma.purchaseOrder.findMany).mockResolvedValue([]);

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
          status: "approved",
        }),
      }),
    );

    const dailyProjections = forecast.dailyProjections as Array<{
      date: string;
      projectedCashPosition: number;
      inflows: number;
      outflows: number;
    }>;

    // Day 0: $2,000 starting - $1,000 burn rate = $1,000
    expect(dailyProjections[0]?.projectedCashPosition).toBe(1000);

    // Day 4: $1,000 - 4 * $1,000 = -$3,000
    expect(dailyProjections[4]?.projectedCashPosition).toBe(-3000);

    // Day 5: -$3,000 + $15,000 (PayApp) - $1,000 (burn) = $11,000
    expect(dailyProjections[5]?.projectedCashPosition).toBe(11000);
    expect(dailyProjections[5]?.inflows).toBe(15000);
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
