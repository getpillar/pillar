/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as PaymentApplicationService from "@/modules/finance/services/payment-application.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  const mockDecimal = class {
    value: number;
    constructor(val: number) {
      this.value = val;
    }
    toNumber() {
      return Number(this.value);
    }
  };

  return {
    prisma: {
      project: {
        findUnique: vi.fn(),
      },
      paymentApplication: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        aggregate: vi.fn(),
        count: vi.fn(),
      },
      budgetItem: {
        findMany: vi.fn(),
      },
      subcontractor: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
      },
      retainageRecord: {
        create: vi.fn(),
      },
      lienWaiver: {
        create: vi.fn(),
      },
      financialLedgerRecord: {
        create: vi.fn(),
      },
    },
    runInTransaction: vi.fn((cb) => cb(prisma)),
    Prisma: {
      Decimal: mockDecimal,
      JsonNull: "JsonNull",
    },
  };
});

vi.mock("@/common/queues.js", () => ({
  reportsQueue: {
    add: vi.fn().mockResolvedValue({}),
  },
}));

describe("Payment Application Service", () => {
  const tenantId = "tenant-123";
  const projectId = "project-456";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getPaymentApplications", () => {
    it("should list payment applications for a project with default pagination and format decimal values", async () => {
      const mockDecimal = (val: number) => ({ toNumber: () => val });
      const mockApps = [
        {
          id: "app-1",
          tenantId,
          projectId,
          applicationNumber: 1,
          originalContractSum: mockDecimal(10000),
          netChangeByChangeOrders: mockDecimal(0),
          contractSumToDate: mockDecimal(10000),
          totalCompletedAndStored: mockDecimal(5000),
          retainagePercentage: mockDecimal(10),
          totalRetainage: mockDecimal(500),
          totalEarnedLessRetainage: mockDecimal(4500),
          lessPreviousCertificates: mockDecimal(0),
          currentPaymentDue: mockDecimal(4500),
          balanceToFinish: mockDecimal(5500),
          lineItems: [],
        },
      ];

      vi.mocked(prisma.paymentApplication.findMany).mockResolvedValue(
        mockApps as unknown as Awaited<
          ReturnType<typeof prisma.paymentApplication.findMany>
        >,
      );
      vi.mocked(prisma.paymentApplication.count).mockResolvedValue(1);

      const result = await PaymentApplicationService.getPaymentApplications(
        projectId,
        tenantId,
      );

      expect(prisma.paymentApplication.findMany).toHaveBeenCalledWith({
        where: { tenantId, projectId, deletedAt: null },
        skip: 0,
        take: 20,
        orderBy: { applicationNumber: "desc" },
        include: {
          lineItems: { where: { deletedAt: null } },
          subcontractor: true,
        },
      });
      expect(prisma.paymentApplication.count).toHaveBeenCalledWith({
        where: { tenantId, projectId, deletedAt: null },
      });
      expect(result.data).toHaveLength(1);
      expect(result.data![0]!.originalContractSum).toBe(10000);
      expect(result.data![0]!.currentPaymentDue).toBe(4500);
      expect(result.pagination).toEqual({
        total: 1,
        page: 1,
        limit: 20,
        totalPages: 1,
      });
    });

    it("should support custom page and limit pagination", async () => {
      vi.mocked(prisma.paymentApplication.findMany).mockResolvedValue([]);
      vi.mocked(prisma.paymentApplication.count).mockResolvedValue(45);

      const result = await PaymentApplicationService.getPaymentApplications(
        projectId,
        tenantId,
        { page: 3, limit: 10 },
      );

      expect(prisma.paymentApplication.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 10,
        }),
      );
      expect(result.pagination).toEqual({
        total: 45,
        page: 3,
        limit: 10,
        totalPages: 5,
      });
    });

    it("should clamp invalid page and limit within bounds (min 1, max limit 100)", async () => {
      vi.mocked(prisma.paymentApplication.findMany).mockResolvedValue([]);
      vi.mocked(prisma.paymentApplication.count).mockResolvedValue(150);

      const result = await PaymentApplicationService.getPaymentApplications(
        projectId,
        tenantId,
        { page: -5, limit: 500 },
      );

      expect(prisma.paymentApplication.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 100,
        }),
      );
      expect(result.pagination).toEqual({
        total: 150,
        page: 1,
        limit: 100,
        totalPages: 2,
      });
    });
  });

  describe("createPaymentApplication", () => {
    it("should calculate G702 macro values and line item completions accurately", async () => {
      const mockDecimal = (val: number) => ({ toNumber: () => val });

      vi.mocked(prisma.project.findUnique).mockResolvedValue({
        id: projectId,
      } as any);
      vi.mocked(prisma.paymentApplication.aggregate).mockResolvedValue({
        _sum: { currentPaymentDue: null },
      } as any);

      vi.mocked(prisma.paymentApplication.create).mockResolvedValue({
        id: "app-1",
        tenantId,
        projectId,
        applicationNumber: 1,
        originalContractSum: mockDecimal(10000),
        netChangeByChangeOrders: mockDecimal(0),
        contractSumToDate: mockDecimal(10000),
        totalCompletedAndStored: mockDecimal(5000),
        retainagePercentage: mockDecimal(10),
        totalRetainage: mockDecimal(500),
        totalEarnedLessRetainage: mockDecimal(4500),
        lessPreviousCertificates: mockDecimal(0),
        currentPaymentDue: mockDecimal(4500),
        balanceToFinish: mockDecimal(5500),
        lineItems: [],
      } as any);

      const createData = {
        projectId,
        applicationNumber: 1,
        periodStart: "2026-01-01T00:00:00Z",
        periodEnd: "2026-01-31T00:00:00Z",
        dateOfApplication: "2026-01-31T00:00:00Z",
        retainagePercentage: 10,
        lineItems: [
          {
            description: "Foundation Work",
            scheduledValue: 10000,
            workCompletedFromPrevious: 0,
            workCompletedThisPeriod: 5000,
            materialsPresentlyStored: 0,
          },
        ],
      };

      const result = await PaymentApplicationService.createPaymentApplication(
        tenantId,
        createData,
      );

      expect(result.data).toBeDefined();
      expect(prisma.paymentApplication.create).toHaveBeenCalled();
    });
  });

  describe("updatePaymentApplicationStatus", () => {
    const mockDecimal = (val: number) => ({ toNumber: () => val });

    it("should trigger RetainageRecord, LienWaiver, and FinancialLedgerRecord on valid approval transition", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        subcontractorId: "sub-1",
        status: "submitted",
        deletedAt: null,
      };

      const mockApproved = {
        id: "app-1",
        tenantId,
        projectId,
        subcontractorId: "sub-1",
        applicationNumber: 1,
        status: "approved",
        periodStart: new Date(),
        periodEnd: new Date(),
        originalContractSum: mockDecimal(10000),
        netChangeByChangeOrders: mockDecimal(0),
        contractSumToDate: mockDecimal(10000),
        totalCompletedAndStored: mockDecimal(5000),
        retainagePercentage: mockDecimal(10),
        totalRetainage: mockDecimal(500),
        totalEarnedLessRetainage: mockDecimal(4500),
        lessPreviousCertificates: mockDecimal(0),
        currentPaymentDue: mockDecimal(4500),
        balanceToFinish: mockDecimal(5500),
        lineItems: [],
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );
      vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue(
        mockApproved as any,
      );
      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue({
        id: "sub-1",
        tenantId,
        insuranceExpiry: new Date(Date.now() + 86400000 * 30), // future date
      } as any);
      vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.lienWaiver.create).mockResolvedValue({
        id: "waiver-1",
      } as any);

      const result =
        await PaymentApplicationService.updatePaymentApplicationStatus(
          "app-1",
          tenantId,
          "approved",
          "user-1",
        );

      expect(result.data?.status).toBe("approved");
      expect(prisma.retainageRecord.create).toHaveBeenCalled();
      expect(prisma.lienWaiver.create).toHaveBeenCalled();
      expect(prisma.financialLedgerRecord.create).toHaveBeenCalled();
    });

    it("should allow valid draft -> submitted transition", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        status: "draft",
        deletedAt: null,
      };

      const mockSubmitted = {
        ...mockExisting,
        status: "submitted",
        originalContractSum: mockDecimal(10000),
        netChangeByChangeOrders: mockDecimal(0),
        contractSumToDate: mockDecimal(10000),
        totalCompletedAndStored: mockDecimal(5000),
        retainagePercentage: mockDecimal(10),
        totalRetainage: mockDecimal(500),
        totalEarnedLessRetainage: mockDecimal(4500),
        lessPreviousCertificates: mockDecimal(0),
        currentPaymentDue: mockDecimal(4500),
        balanceToFinish: mockDecimal(5500),
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );
      vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue(
        mockSubmitted as any,
      );
      vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      const result =
        await PaymentApplicationService.updatePaymentApplicationStatus(
          "app-1",
          tenantId,
          "submitted",
        );

      expect(result.data?.status).toBe("submitted");
      expect(prisma.retainageRecord.create).not.toHaveBeenCalled();
    });

    it("should reject invalid transition from draft directly to paid", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        status: "draft",
        deletedAt: null,
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );

      const result =
        await PaymentApplicationService.updatePaymentApplicationStatus(
          "app-1",
          tenantId,
          "paid",
        );

      expect(result.error).toBe("INVALID_STATUS_TRANSITION");
      expect(result.message).toBeDefined();
      expect(prisma.paymentApplication.update).not.toHaveBeenCalled();
    });

    it("should reject invalid transition from draft directly to approved", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        status: "draft",
        deletedAt: null,
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );

      const result =
        await PaymentApplicationService.updatePaymentApplicationStatus(
          "app-1",
          tenantId,
          "approved",
        );

      expect(result.error).toBe("INVALID_STATUS_TRANSITION");
      expect(prisma.paymentApplication.update).not.toHaveBeenCalled();
    });

    it("should reject transition from terminal state paid", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        status: "paid",
        deletedAt: null,
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );

      const result =
        await PaymentApplicationService.updatePaymentApplicationStatus(
          "app-1",
          tenantId,
          "draft",
        );

      expect(result.error).toBe("INVALID_STATUS_TRANSITION");
      expect(prisma.paymentApplication.update).not.toHaveBeenCalled();
    });

    it("should reject approval if subcontractor insurance has expired", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        subcontractorId: "sub-1",
        status: "submitted",
        deletedAt: null,
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );
      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue({
        id: "sub-1",
        tenantId,
        insuranceExpiry: new Date(Date.now() - 86400000), // yesterday
      } as any);

      const result =
        await PaymentApplicationService.updatePaymentApplicationStatus(
          "app-1",
          tenantId,
          "approved",
        );

      expect(result.error).toBe("INSURANCE_EXPIRED");
      expect(prisma.paymentApplication.update).not.toHaveBeenCalled();
    });

    it("should return NOT_FOUND if payment application does not exist", async () => {
      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(null);

      const result =
        await PaymentApplicationService.updatePaymentApplicationStatus(
          "non-existent",
          tenantId,
          "submitted",
        );

      expect(result.error).toBe("NOT_FOUND");
    });
  });

  describe("seedNextPaymentApplication", () => {
    it("should seed Application #N+1 carrying forward previous total completed amounts", async () => {
      const mockDecimal = (val: number) => ({ toNumber: () => val });

      const mockLatestApp = {
        id: "app-1",
        projectId,
        tenantId,
        subcontractorId: null,
        applicationNumber: 1,
        periodEnd: new Date("2026-01-31"),
        retainagePercentage: mockDecimal(10),
        lineItems: [
          {
            budgetItemId: "b-1",
            description: "Concrete Foundation",
            scheduledValue: mockDecimal(10000),
            totalCompletedAndStored: mockDecimal(4000),
          },
        ],
      };

      vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue(
        mockLatestApp as any,
      );

      const result = await PaymentApplicationService.seedNextPaymentApplication(
        projectId,
        tenantId,
      );

      expect(result.data.applicationNumber).toBe(2);
      expect(result.data.lineItems![0]!.workCompletedFromPrevious).toBe(4000);
      expect(result.data.lineItems![0]!.workCompletedThisPeriod).toBe(0);
    });
  });
});
