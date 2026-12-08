/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as PaymentApplicationService from "@/modules/finance/services/payment-application.service";
import { ledgerService } from "@/modules/finance/services/ledger.service";
import { prisma, Prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  const mockPrisma = {
    paymentApplication: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
    subcontractor: {
      findFirst: vi.fn(),
    },
    retainageRecord: {
      create: vi.fn(),
      findFirst: vi.fn(),
    },
    lienWaiver: {
      create: vi.fn(),
      findFirst: vi.fn(),
    },
    changeOrder: {
      findMany: vi.fn(),
      aggregate: vi.fn(),
    },
    vendor: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    financialLedgerRecord: {
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
    tenantMembership: {
      findMany: vi.fn(),
    },
    notification: {
      createMany: vi.fn(),
    },
  };

  return {
    prisma: mockPrisma,
    runInTransaction: vi.fn(async (cb) => cb(mockPrisma)),
    Prisma: {
      Decimal: class {
        value: unknown;
        constructor(value: unknown) {
          this.value = value;
        }
        toNumber() {
          return Number(this.value);
        }
      },
      JsonNull: "JsonNull",
    },
  };
});

vi.mock("@/common/queues.js", () => ({
  reportsQueue: {
    add: vi.fn().mockResolvedValue({}),
  },
}));

describe("[FIN-01] Payment Application Approval & Disbursement Ledger Accounting", () => {
  const tenantId = "tenant-fin-01";
  const projectId = "project-fin-01";
  const payAppId = "pay-app-50k";
  const userId = "cfo-user-1";

  const mockDecimal = (val: number) => ({
    toNumber: () => val,
    toFixed: () => val.toFixed(2),
    toString: () => String(val),
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should record exactly one DEBIT on approval and NO duplicate DEBIT on payment disbursement", async () => {
    // 1. Initial State: Pay App submitted with $50,000 currentPaymentDue
    const submittedPayApp = {
      id: payAppId,
      tenantId,
      projectId,
      applicationNumber: 1,
      status: "submitted",
      originalContractSum: mockDecimal(100000),
      netChangeByChangeOrders: mockDecimal(0),
      contractSumToDate: mockDecimal(100000),
      totalCompletedAndStored: mockDecimal(50000),
      retainagePercentage: mockDecimal(0),
      totalRetainage: mockDecimal(0),
      totalEarnedLessRetainage: mockDecimal(50000),
      lessPreviousCertificates: mockDecimal(0),
      currentPaymentDue: mockDecimal(50000),
      balanceToFinish: mockDecimal(50000),
      lineItems: [],
      subcontractorId: "sub-1",
      deletedAt: null,
    };

    const approvedPayApp = {
      ...submittedPayApp,
      status: "approved",
    };

    vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
      submittedPayApp as any,
    );
    vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue(
      approvedPayApp as any,
    );
    vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
      count: 1,
    } as any);
    vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue({
      id: "sub-1",
      tenantId,
      insuranceExpiry: new Date(Date.now() + 86400000 * 30),
    } as any);
    vi.mocked(prisma.lienWaiver.create).mockResolvedValue({
      id: "conditional-waiver-1",
    } as any);
    vi.mocked(prisma.financialLedgerRecord.create).mockResolvedValue({
      id: "ledger-approval-1",
    } as any);

    // --- STEP 1: APPROVAL ---
    const approvalResult =
      await PaymentApplicationService.updatePaymentApplicationStatus(
        payAppId,
        tenantId,
        "approved",
        userId,
      );

    expect(approvalResult.data?.status).toBe("approved");

    // Must record exactly 1 DEBIT ledger record on approval
    expect(prisma.financialLedgerRecord.create).toHaveBeenCalledTimes(1);
    expect(prisma.financialLedgerRecord.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId,
        projectId,
        amount: expect.anything(),
        entryType: "DEBIT",
        sourceCategory: "PAYMENT_APPLICATION",
        sourceId: payAppId,
        description: "Payment Application #1 approved",
        recordedBy: userId,
      }),
    });

    // Reset create mock to isolate the payment call
    vi.mocked(prisma.financialLedgerRecord.create).mockClear();

    // --- STEP 2: DISBURSEMENT / PAYMENT ---
    const paidPayApp = {
      ...approvedPayApp,
      status: "paid",
      paidAt: new Date("2026-06-15T12:00:00Z"),
      paymentMethod: "ach",
      paymentReference: "ACH-FIN-50000",
    };

    vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
      approvedPayApp as any,
    );
    vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue(
      paidPayApp as any,
    );
    vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
      count: 1,
    } as any);
    vi.mocked(prisma.lienWaiver.create).mockResolvedValue({
      id: "unconditional-waiver-1",
    } as any);
    vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
      { userId: "pm-1" },
    ] as any);

    const paymentResult = await PaymentApplicationService.payPaymentApplication(
      payAppId,
      tenantId,
      {
        paymentMethod: "ach",
        paymentReference: "ACH-FIN-50000",
        paymentDate: "2026-06-15T12:00:00Z",
        amount: 50000,
        notes: "Full payment disbursed via ACH",
      },
      userId,
    );

    expect(paymentResult.data?.status).toBe("paid");
    expect(paymentResult.data?.paymentMethod).toBe("ach");
    expect(paymentResult.data?.paymentReference).toBe("ACH-FIN-50000");

    // Acceptance Criteria: Payment disbursement must NOT create a duplicate DEBIT entry!
    expect(prisma.financialLedgerRecord.create).not.toHaveBeenCalled();

    // Unconditional lien waiver must still be created
    expect(prisma.lienWaiver.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId,
        projectId,
        type: "UNCONDITIONAL",
        status: "PENDING_SIGNATURE",
        amount: 50000,
      }),
    });
  });

  it("should calculate exactly $50,000 in net debited expenses on getProjectLedger after approval and payment", async () => {
    // In the database, only the approval DEBIT ($50,000) exists
    const approvalRecord = {
      id: "rec-1",
      tenantId,
      projectId,
      amount: new Prisma.Decimal(50000),
      currency: "USD",
      entryType: "DEBIT",
      sourceCategory: "PAYMENT_APPLICATION",
      sourceId: payAppId,
      description: "Payment Application #1 approved",
      recordedAt: new Date("2026-06-01T10:00:00Z"),
      recordedBy: userId,
    };

    vi.mocked(prisma.financialLedgerRecord.findMany).mockResolvedValue([
      approvalRecord as any,
    ]);
    vi.mocked(prisma.financialLedgerRecord.count).mockResolvedValue(1);
    vi.mocked(prisma.financialLedgerRecord.groupBy).mockResolvedValue([
      { entryType: "DEBIT", _sum: { amount: new Prisma.Decimal(50000) } },
    ] as any);

    const ledger = await ledgerService.getProjectLedger(tenantId, projectId);

    // Acceptance Criteria: exactly $50,000 in net debited expenses
    expect(ledger.totalDebits).toBe(50000);
    expect(ledger.totalCredits).toBe(0);
    expect(ledger.balance).toBe(-50000);
    expect(ledger.records).toHaveLength(1);
    expect(ledger.records[0]?.amount.toNumber()).toBe(50000);
  });

  it("should exclude legacy duplicate payment application disbursements from total debits calculation", async () => {
    // Verify that the groupBy query filters out legacy duplicate disbursement entries
    vi.mocked(prisma.financialLedgerRecord.findMany).mockResolvedValue([]);
    vi.mocked(prisma.financialLedgerRecord.count).mockResolvedValue(2);
    vi.mocked(prisma.financialLedgerRecord.groupBy).mockResolvedValue([
      { entryType: "DEBIT", _sum: { amount: new Prisma.Decimal(50000) } },
    ] as any);

    await ledgerService.getProjectLedger(tenantId, projectId);

    // Ensure groupBy was invoked with the NOT filter excluding legacy disbursement descriptions
    expect(prisma.financialLedgerRecord.groupBy).toHaveBeenCalledWith({
      by: ["entryType", "currency"],
      where: expect.objectContaining({
        tenantId,
        projectId,
        NOT: {
          AND: [
            { sourceCategory: "PAYMENT_APPLICATION" },
            {
              description: {
                startsWith: "Payment disbursement for Payment Application",
              },
            },
          ],
        },
      }),
      _sum: {
        amount: true,
      },
    });
  });
});
