import { describe, it, expect, vi, beforeEach } from "vitest";
import * as SubcontractorService from "../../../modules/subcontractors/services/subcontractor.service.js";
import * as PaymentAppService from "../../../modules/finance/services/payment-application.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    subcontractor: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    paymentApplication: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    retainageRecord: {
      create: vi.fn(),
    },
    lienWaiver: {
      create: vi.fn(),
    },
  },
  runInTransaction: vi.fn((fn) => fn(prisma)),
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(null),
    generateListCacheKey: vi.fn().mockReturnValue("key"),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock("@/modules/finance/services/ledger.service.js", () => ({
  ledgerService: {
    recordEntry: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock("@/common/queues.js", () => ({
  reportsQueue: {
    add: vi.fn().mockResolvedValue({}),
  },
}));

describe("Subcontractor Prequalification & Compliance Unit Tests (Task 10)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("calculateSubcontractorPrequalScore", () => {
    it("should assign max score (100) and APPROVED status for pristine metrics", () => {
      const result = SubcontractorService.calculateSubcontractorPrequalScore({
        emrRating: 0.75,
        safetyIncidentsCount: 0,
        workingCapital: 600000,
        singleProjectBondingLimit: 1500000,
      });

      expect(result.score).toBe(100);
      expect(result.status).toBe("APPROVED");
      expect(result.breakdown).toEqual({
        emrScore: 30,
        safetyScore: 25,
        financialScore: 25,
        bondingScore: 20,
      });
    });

    it("should assign REJECTED status for high EMR and safety incidents", () => {
      const result = SubcontractorService.calculateSubcontractorPrequalScore({
        emrRating: 1.3,
        safetyIncidentsCount: 3,
        workingCapital: 50000,
        singleProjectBondingLimit: 50000,
      });

      expect(result.score).toBe(10);
      expect(result.status).toBe("REJECTED");
    });
  });

  describe("Insurance Compliance Blocking on Payment Applications", () => {
    it("should block pay app approval if subcontractor insurance is expired", async () => {
      const mockPayApp = {
        id: "app-1",
        tenantId: "tenant-1",
        subcontractorId: "sub-expired",
        status: "submitted",
        totalRetainage: 0,
        currentPaymentDue: 5000,
      };

      const mockSub = {
        id: "sub-expired",
        tenantId: "tenant-1",
        insuranceExpiry: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000), // Expired 5 days ago
      };

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue(
        mockPayApp as unknown as Awaited<
          ReturnType<typeof prisma.paymentApplication.findUnique>
        >,
      );
      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue(
        mockSub as unknown as Awaited<
          ReturnType<typeof prisma.subcontractor.findFirst>
        >,
      );

      const result = await PaymentAppService.updatePaymentApplicationStatus(
        "app-1",
        "tenant-1",
        "approved",
      );

      expect(result).toEqual({
        error: "INSURANCE_EXPIRED",
        message:
          "Cannot approve payment application: Subcontractor insurance certificate has expired.",
      });
      expect(prisma.paymentApplication.update).not.toHaveBeenCalled();
    });
  });

  describe("getVendorScorecard", () => {
    it("should aggregate inspection pass rate, safety incidents, and compliance status", async () => {
      const mockSub = {
        id: "sub-1",
        tenantId: "tenant-1",
        companyName: "Apex Steel",
        trade: "Steel",
        rating: 4.5,
        completedJobs: 12,
        onTimePercent: 95,
        insuranceExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        licenseExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        tasks: [{ status: "completed" }],
        inspections: [{ status: "passed" }, { status: "passed" }],
        safetyIncidents: [],
      };

      vi.mocked(prisma.subcontractor.findFirst).mockResolvedValue(
        mockSub as unknown as Awaited<
          ReturnType<typeof prisma.subcontractor.findFirst>
        >,
      );

      const result = await SubcontractorService.getVendorScorecard(
        "sub-1",
        "tenant-1",
      );

      expect(result.data).toEqual({
        subcontractorId: "sub-1",
        companyName: "Apex Steel",
        trade: "Steel",
        overallRating: 4.5,
        completedJobsCount: 12,
        onTimePercent: 95,
        inspectionPassRate: 100,
        openSafetyIncidents: 0,
        complianceStatus: {
          insuranceValid: true,
          licenseValid: true,
          prequalificationStatus: "APPROVED",
        },
      });
    });
  });
});
