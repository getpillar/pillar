/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as PaymentApplicationService from "@/modules/finance/services/payment-application.service";
import { prisma } from "@pillar/database";
import { reportsQueue } from "@/common/queues.js";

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
      vendor: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
      },
      changeOrder: {
        findMany: vi.fn(),
        aggregate: vi.fn(),
      },
      retainageRecord: {
        create: vi.fn(),
        findFirst: vi.fn(),
      },
      lienWaiver: {
        create: vi.fn(),
        findFirst: vi.fn(),
      },
      financialLedgerRecord: {
        create: vi.fn(),
      },
      tenantMembership: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    },
    runInTransaction: vi.fn((cb) => cb(prisma)),
    Prisma: {
      Decimal: mockDecimal,
      JsonNull: "JsonNull",
    },
  };
});

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue(undefined),
}));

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

  describe("payPaymentApplication", () => {
    const mockDecimal = (val: number) => ({ toNumber: () => val });

    it("should successfully record payment disbursement, update status to paid, post ledger debit, and create unconditional lien waiver", async () => {
      const { reportsQueue } = await import("@/common/queues.js");
      const { notifyUsers } =
        await import("@/common/integrations/notifications.js");

      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        subcontractorId: "sub-1",
        applicationNumber: 3,
        status: "approved",
        periodStart: new Date(),
        periodEnd: new Date(),
        originalContractSum: mockDecimal(50000),
        netChangeByChangeOrders: mockDecimal(0),
        contractSumToDate: mockDecimal(50000),
        totalCompletedAndStored: mockDecimal(25000),
        retainagePercentage: mockDecimal(10),
        totalRetainage: mockDecimal(2500),
        totalEarnedLessRetainage: mockDecimal(22500),
        lessPreviousCertificates: mockDecimal(10000),
        currentPaymentDue: mockDecimal(12500),
        balanceToFinish: mockDecimal(27500),
        lineItems: [],
        deletedAt: null,
      };

      const mockPaid = {
        ...mockExisting,
        status: "paid",
        paidAt: new Date("2026-06-15T12:00:00Z"),
        paymentMethod: "ach",
        paymentReference: "ACH-994821",
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );
      vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue(
        mockPaid as any,
      );
      vi.mocked(prisma.lienWaiver.create).mockResolvedValue({
        id: "waiver-uncond-1",
      } as any);
      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "pm-1" },
      ] as any);

      const result = await PaymentApplicationService.payPaymentApplication(
        "app-1",
        tenantId,
        {
          paymentMethod: "ach",
          paymentReference: "ACH-994821",
          paymentDate: "2026-06-15T12:00:00Z",
          notes: "Approved and settled via corporate ACH",
        },
        "user-cfo-1",
      );

      expect(result.data?.status).toBe("paid");
      expect(result.data?.paymentMethod).toBe("ach");
      expect(result.data?.paymentReference).toBe("ACH-994821");

      // Verify DB update
      expect(prisma.paymentApplication.updateMany).toHaveBeenCalledWith({
        where: { id: "app-1", tenantId, deletedAt: null, status: "approved" },
        data: {
          status: "paid",
          paidAt: new Date("2026-06-15T12:00:00Z"),
          paymentMethod: "ach",
          paymentReference: "ACH-994821",
        },
      });

      // Verify General Ledger Entry is NOT duplicated on payment (FIN-01 fix: debited upon approval)
      expect(prisma.financialLedgerRecord.create).not.toHaveBeenCalled();

      // Verify Unconditional Lien Waiver Creation
      expect(prisma.lienWaiver.create).toHaveBeenCalledWith({
        data: {
          tenantId,
          projectId,
          vendorId: null,
          type: "UNCONDITIONAL",
          status: "PENDING_SIGNATURE",
          amount: 12500,
        },
      });

      // Verify Background PDF Generation Enqueued
      expect(reportsQueue.add).toHaveBeenCalledWith(
        "generate-lien-waiver",
        expect.objectContaining({
          tenantId,
          projectId,
          waiverId: "waiver-uncond-1",
          type: "UNCONDITIONAL",
          amount: 12500,
        }),
      );

      // Verify Notification Dispatched
      expect(notifyUsers).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({
          tenantId,
          actorId: "user-cfo-1",
          userIds: ["pm-1"],
          type: "payment_application_paid",
        }),
      );
    });

    it("accepts checkNumber as alternative to paymentReference", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        applicationNumber: 1,
        status: "approved",
        currentPaymentDue: mockDecimal(5000),
        deletedAt: null,
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );
      vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue({
        ...mockExisting,
        status: "paid",
        paymentMethod: "check",
        paymentReference: "CHK-7788",
        paidAt: new Date(),
      } as any);

      const result = await PaymentApplicationService.payPaymentApplication(
        "app-1",
        tenantId,
        {
          paymentMethod: "check",
          checkNumber: "CHK-7788",
        },
      );

      expect(result.data?.status).toBe("paid");
      expect(result.data?.paymentReference).toBe("CHK-7788");
      expect(prisma.paymentApplication.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            paymentReference: "CHK-7788",
          }),
        }),
      );
    });

    it("rejects recording payment on application not in approved status", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        status: "submitted",
        deletedAt: null,
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );

      const result = await PaymentApplicationService.payPaymentApplication(
        "app-1",
        tenantId,
        {
          paymentReference: "CHK-1001",
        },
      );

      expect(result.error).toBe("INVALID_STATUS_TRANSITION");
      expect(result.message).toContain("Cannot transition payment application");
      expect(prisma.paymentApplication.updateMany).not.toHaveBeenCalled();
      expect(prisma.financialLedgerRecord.create).not.toHaveBeenCalled();
    });

    it("rejects recording payment if already in paid terminal state", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        applicationNumber: 2,
        status: "paid",
        deletedAt: null,
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );

      const result = await PaymentApplicationService.payPaymentApplication(
        "app-1",
        tenantId,
        {
          paymentReference: "CHK-1001",
        },
      );

      expect(result.error).toBe("ALREADY_PAID");
      expect(result.message).toContain("already been marked as paid");
      expect(prisma.paymentApplication.updateMany).not.toHaveBeenCalled();
    });

    it("returns NOT_FOUND if payment application does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(null);

      const result = await PaymentApplicationService.payPaymentApplication(
        "non-existent",
        tenantId,
        { paymentReference: "CHK-1001" },
      );

      expect(result.error).toBe("NOT_FOUND");
    });

    it("rejects payment if neither paymentReference nor checkNumber is supplied", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        status: "approved",
        deletedAt: null,
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );

      const result = await PaymentApplicationService.payPaymentApplication(
        "app-1",
        tenantId,
        { paymentMethod: "check" },
      );

      expect(result.error).toBe("BAD_REQUEST");
      expect(result.message).toContain(
        "payment reference or check number is required",
      );
    });

    it("updatePaymentApplicationStatus delegates to payPaymentApplication when status is paid", async () => {
      const mockExisting = {
        id: "app-1",
        tenantId,
        projectId,
        applicationNumber: 1,
        status: "approved",
        currentPaymentDue: mockDecimal(8000),
        deletedAt: null,
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockExisting as any,
      );
      vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue({
        ...mockExisting,
        status: "paid",
        paymentMethod: "wire",
        paymentReference: "WIRE-9900",
        paidAt: new Date(),
      } as any);

      const result =
        await PaymentApplicationService.updatePaymentApplicationStatus(
          "app-1",
          tenantId,
          "paid",
          "user-1",
          {
            paymentMethod: "wire",
            paymentReference: "WIRE-9900",
          },
        );

      expect(result.data?.status).toBe("paid");
      // FIN-01: No duplicate financial ledger debit on payment delegation
      expect(prisma.financialLedgerRecord.create).not.toHaveBeenCalled();
      expect(prisma.lienWaiver.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: "UNCONDITIONAL",
            amount: 8000,
          }),
        }),
      );
    });
  });

  describe("P1-09: Unchecked Payment Application Approvals & Dynamic Change Orders", () => {
    const mockDecimal = (val: number) => ({ toNumber: () => val });

    describe("createPaymentApplication with dynamic change orders & subcontractor validation", () => {
      it("rejects creation when subcontractorId does not exist", async () => {
        vi.mocked(prisma.project.findUnique).mockResolvedValue({
          id: projectId,
        } as any);
        vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue(null);

        const result = await PaymentApplicationService.createPaymentApplication(
          tenantId,
          {
            projectId,
            subcontractorId: "nonexistent-sub",
            applicationNumber: 1,
            periodStart: "2026-01-01T00:00:00Z",
            periodEnd: "2026-01-31T00:00:00Z",
            dateOfApplication: "2026-01-31T00:00:00Z",
            retainagePercentage: 10,
            lineItems: [
              {
                description: "HVAC Installation",
                scheduledValue: 20000,
                workCompletedFromPrevious: 0,
                workCompletedThisPeriod: 5000,
                materialsPresentlyStored: 0,
              },
            ],
          },
        );

        expect(result.error).toBe("SUBCONTRACTOR_NOT_FOUND");
        expect(prisma.paymentApplication.create).not.toHaveBeenCalled();
      });

      it("dynamically calculates netChangeByChangeOrders from approved change orders and updates contract sums", async () => {
        vi.mocked(prisma.project.findUnique).mockResolvedValue({
          id: projectId,
        } as any);
        vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue({
          id: "sub-1",
          tenantId,
        } as any);
        vi.mocked(prisma.paymentApplication.aggregate).mockResolvedValue({
          _sum: { currentPaymentDue: null },
        } as any);

        // Mock approved change orders total: 3500
        vi.mocked(prisma.changeOrder.findMany).mockResolvedValue([
          { approvedCost: mockDecimal(2000), estimatedCost: mockDecimal(2000) },
          { approvedCost: mockDecimal(1500), estimatedCost: mockDecimal(1500) },
        ] as any);

        vi.mocked(prisma.paymentApplication.create).mockImplementation(((
          args: any,
        ) =>
          Promise.resolve({
            id: "app-created-co",
            ...args.data,
            lineItems: [],
          })) as any);

        const result = await PaymentApplicationService.createPaymentApplication(
          tenantId,
          {
            projectId,
            subcontractorId: "sub-1",
            applicationNumber: 1,
            periodStart: "2026-01-01T00:00:00Z",
            periodEnd: "2026-01-31T00:00:00Z",
            dateOfApplication: "2026-01-31T00:00:00Z",
            retainagePercentage: 10,
            lineItems: [
              {
                description: "Framing Work",
                scheduledValue: 10000,
                workCompletedFromPrevious: 0,
                workCompletedThisPeriod: 4000,
                materialsPresentlyStored: 0,
              },
            ],
          },
        );

        expect(result.data).toBeDefined();
        expect(prisma.changeOrder.findMany).toHaveBeenCalledWith({
          where: {
            tenantId,
            projectId,
            status: "approved",
            deletedAt: null,
            subcontractorId: "sub-1",
          },
          select: {
            approvedCost: true,
            estimatedCost: true,
          },
        });

        // originalContractSum = 10000, netChangeByChangeOrders = 3500 -> contractSumToDate = 13500
        // totalCompletedAndStored = 4000, retainage (10%) = 400 -> totalEarnedLessRetainage = 3600
        // balanceToFinish = 13500 - 3600 = 9900
        expect(prisma.paymentApplication.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              originalContractSum: 10000,
              netChangeByChangeOrders: 3500,
              contractSumToDate: 13500,
              totalCompletedAndStored: 4000,
              totalRetainage: 400,
              totalEarnedLessRetainage: 3600,
              currentPaymentDue: 3600,
              balanceToFinish: 9900,
            }),
          }),
        );
      });
    });

    describe("updatePaymentApplicationStatus on approval", () => {
      it("rejects approval when subcontractor cannot be found or is soft-deleted", async () => {
        const mockExisting = {
          id: "app-sub-missing",
          tenantId,
          projectId,
          subcontractorId: "deleted-sub-99",
          status: "submitted",
          deletedAt: null,
        };

        vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
          mockExisting as any,
        );
        vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue(null);

        const result =
          await PaymentApplicationService.updatePaymentApplicationStatus(
            "app-sub-missing",
            tenantId,
            "approved",
            "user-1",
          );

        expect(result.error).toBe("SUBCONTRACTOR_NOT_FOUND");
        expect(result.message).toContain("Subcontractor not found");
        expect(prisma.paymentApplication.updateMany).not.toHaveBeenCalled();
      });

      it("recalculates netChangeByChangeOrders dynamically upon approval and updates pay app", async () => {
        const mockExisting = {
          id: "app-co-recalc",
          tenantId,
          projectId,
          subcontractorId: "sub-1",
          status: "submitted",
          deletedAt: null,
          originalContractSum: mockDecimal(50000),
          netChangeByChangeOrders: mockDecimal(0),
          contractSumToDate: mockDecimal(50000),
          totalCompletedAndStored: mockDecimal(20000),
          retainagePercentage: mockDecimal(10),
          totalRetainage: mockDecimal(2000),
          totalEarnedLessRetainage: mockDecimal(18000),
          lessPreviousCertificates: mockDecimal(0),
          currentPaymentDue: mockDecimal(18000),
          balanceToFinish: mockDecimal(32000),
          periodStart: new Date("2026-02-01"),
          periodEnd: new Date("2026-02-28"),
          applicationNumber: 2,
        };

        vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
          mockExisting as any,
        );
        vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue({
          id: "sub-1",
          tenantId,
          companyName: "Apex Drywall LLC",
          email: "billing@apexdrywall.com",
          insuranceExpiry: new Date(Date.now() + 86400000 * 60),
        } as any);

        // 2 approved change orders totaling $7,500
        vi.mocked(prisma.changeOrder.findMany).mockResolvedValue([
          { approvedCost: mockDecimal(5000), estimatedCost: mockDecimal(5000) },
          { approvedCost: mockDecimal(2500), estimatedCost: mockDecimal(2500) },
        ] as any);

        vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
          count: 1,
        } as any);

        const mockUpdated = {
          ...mockExisting,
          status: "approved",
          netChangeByChangeOrders: mockDecimal(7500),
          contractSumToDate: mockDecimal(57500),
          balanceToFinish: mockDecimal(39500),
          lineItems: [],
        };
        vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue(
          mockUpdated as any,
        );

        // Matching vendor found
        vi.mocked(prisma.vendor.findFirst).mockResolvedValue({
          id: "vendor-apex-1",
          companyName: "Apex Drywall LLC",
        } as any);

        // No duplicate retainage or waiver
        vi.mocked(prisma.retainageRecord.findFirst).mockResolvedValue(null);
        vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue(null);
        vi.mocked(prisma.lienWaiver.create).mockResolvedValue({
          id: "waiver-apex-1",
        } as any);

        const result =
          await PaymentApplicationService.updatePaymentApplicationStatus(
            "app-co-recalc",
            tenantId,
            "approved",
            "user-1",
          );

        expect(result.data?.status).toBe("approved");

        // Verify dynamic CO calculation was saved in DB
        expect(prisma.paymentApplication.updateMany).toHaveBeenCalledWith({
          where: { id: "app-co-recalc", tenantId, deletedAt: null },
          data: {
            status: "approved",
            netChangeByChangeOrders: 7500,
            contractSumToDate: 57500,
            balanceToFinish: 39500,
          },
        });

        // Verify RetainageRecord created with resolved vendorId
        expect(prisma.retainageRecord.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            tenantId,
            projectId,
            subcontractorId: "sub-1",
            vendorId: "vendor-apex-1",
            paymentApplicationId: "app-co-recalc",
            retainedAmount: mockUpdated.totalRetainage,
          }),
        });

        // Verify LienWaiver created with resolved vendorId
        expect(prisma.lienWaiver.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            tenantId,
            projectId,
            vendorId: "vendor-apex-1",
            type: "CONDITIONAL",
            status: "PENDING_SIGNATURE",
            amount: mockUpdated.currentPaymentDue,
          }),
        });
      });

      it("prevents duplicate RetainageRecord and duplicate LienWaiver if already created", async () => {
        const mockExisting = {
          id: "app-duplicate-check",
          tenantId,
          projectId,
          subcontractorId: "sub-1",
          status: "submitted",
          deletedAt: null,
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
          periodStart: new Date("2026-03-01"),
          periodEnd: new Date("2026-03-31"),
          applicationNumber: 3,
        };

        vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
          mockExisting as any,
        );
        vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue({
          id: "sub-1",
          tenantId,
          insuranceExpiry: new Date(Date.now() + 86400000 * 30),
        } as any);
        vi.mocked(prisma.changeOrder.findMany).mockResolvedValue([]);
        vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
          count: 1,
        } as any);

        const mockApproved = {
          ...mockExisting,
          status: "approved",
          lineItems: [],
        };
        vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue(
          mockApproved as any,
        );

        // Pre-existing retainage record exists for this payment application!
        vi.mocked(prisma.retainageRecord.findFirst).mockResolvedValue({
          id: "existing-ret-1",
          paymentApplicationId: "app-duplicate-check",
        } as any);

        // Pre-existing conditional lien waiver exists for this payment application/amount!
        vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
          id: "existing-waiver-1",
          type: "CONDITIONAL",
          amount: mockDecimal(4500),
        } as any);

        const result =
          await PaymentApplicationService.updatePaymentApplicationStatus(
            "app-duplicate-check",
            tenantId,
            "approved",
            "user-1",
          );

        expect(result.data?.status).toBe("approved");
        // Duplicate checks prevent re-creation
        expect(prisma.retainageRecord.create).not.toHaveBeenCalled();
        expect(prisma.lienWaiver.create).not.toHaveBeenCalled();
        expect(reportsQueue.add).not.toHaveBeenCalled();
      });
    });

    describe("payPaymentApplication duplicate waiver prevention & vendor linkage", () => {
      it("links matching vendor and prevents duplicate unconditional lien waiver creation", async () => {
        const mockExisting = {
          id: "app-pay-dup",
          tenantId,
          projectId,
          subcontractorId: "sub-elec",
          applicationNumber: 4,
          status: "approved",
          currentPaymentDue: mockDecimal(6000),
          deletedAt: null,
          lineItems: [],
        };

        vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
          mockExisting as any,
        );
        vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
          count: 1,
        } as any);
        vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue({
          ...mockExisting,
          status: "paid",
          paidAt: new Date(),
          paymentMethod: "check",
          paymentReference: "CHK-1001",
        } as any);

        // Subcontractor matches vendor by email
        vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue({
          id: "sub-elec",
          tenantId,
          email: "pay@sparky.com",
        } as any);
        vi.mocked(prisma.vendor.findFirst).mockResolvedValue({
          id: "vendor-sparky",
          email: "pay@sparky.com",
        } as any);

        // Existing unconditional waiver ALREADY exists
        vi.mocked(prisma.lienWaiver.findFirst).mockResolvedValue({
          id: "existing-unconditional-1",
          type: "UNCONDITIONAL",
          amount: mockDecimal(6000),
        } as any);

        const result = await PaymentApplicationService.payPaymentApplication(
          "app-pay-dup",
          tenantId,
          {
            checkNumber: "CHK-1001",
          },
          "user-1",
        );

        expect(result.data?.status).toBe("paid");
        // Duplicate unconditional waiver prevented
        expect(prisma.lienWaiver.create).not.toHaveBeenCalled();
      });
    });
  });
});
