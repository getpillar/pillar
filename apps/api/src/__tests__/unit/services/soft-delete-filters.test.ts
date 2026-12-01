/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";

// Import services under test
import { calculateSubcontractorGenome } from "@/modules/subcontractors/services/genome.service.js";
import * as ChangeOrderService from "@/modules/change-orders/services/change-order.service.js";
import * as DailyReportService from "@/modules/reports/services/daily-report.service.js";
import * as WeatherDelayService from "@/modules/reports/services/weather-delay.service.js";
import { dependencyService } from "@/modules/tasks/services/dependency.service.js";
import * as BudgetService from "@/modules/budget/services/budget.service.js";
import * as RetainageService from "@/modules/finance/services/retainage.service.js";
import * as PaymentAppService from "@/modules/finance/services/payment-application.service.js";
import * as PurchaseOrderService from "@/modules/procurement/services/purchase-order.service.js";
import * as VendorService from "@/modules/procurement/services/vendor.service.js";
import * as VendorRiskService from "@/modules/procurement/services/vendor-risk.service.js";
import * as PermitService from "@/modules/permits/services/permit.service.js";
import * as WasteManagementService from "@/modules/field-ops/services/waste-management.service.js";
import * as UtilityLocateService from "@/modules/field-ops/services/utility-locate.service.js";
import * as ResourceBookingService from "@/modules/field-ops/services/resource-booking.service.js";
import * as SiteLogisticsService from "@/modules/field-ops/services/site-logistics.service.js";
import * as PunchListService from "@/modules/field-ops/services/punch-list.service.js";
import { concretePourService } from "@/modules/field-ops/services/concrete-pour.service.js";
import * as ToolCribService from "@/modules/field-ops/services/tool-crib.service.js";
import * as FipChecklistService from "@/modules/field-ops/services/fip-checklist.service.js";
import * as InspectionService from "@/modules/field-ops/services/inspection.service.js";
import * as SafetyIncidentService from "@/modules/field-ops/services/safety-incident.service.js";
import * as ProjectService from "@/modules/projects/services/project.service.js";
import * as ProjectHealthService from "@/modules/projects/services/project-health.service.js";
import * as ScopeCreepService from "@/modules/projects/services/scope-creep.service.js";
import * as DirectoryService from "@/modules/projects/services/directory.service.js";
import * as MeetingMinutesService from "@/modules/projects/services/meeting-minutes.service.js";
import * as ProjectUpdatesService from "@/modules/projects/services/project-updates.service.js";
import * as TimelineService from "@/modules/projects/services/timeline.service.js";
import * as ActivityService from "@/modules/projects/services/activity.service.js";

vi.mock("@pillar/database", () => {
  const mockDelegate = () => ({
    findMany: vi.fn().mockResolvedValue([]),
    findFirst: vi.fn().mockResolvedValue(null),
    findUnique: vi.fn().mockResolvedValue(null),
    aggregate: vi.fn().mockResolvedValue({ _sum: {}, _count: {} }),
    count: vi.fn().mockResolvedValue(0),
    create: vi.fn().mockResolvedValue({ id: "new-id" }),
    update: vi.fn().mockResolvedValue({ id: "updated-id" }),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    upsert: vi.fn().mockResolvedValue({ id: "upsert-id" }),
  });

  const mockPrisma = {
    task: mockDelegate(),
    inspection: mockDelegate(),
    punchListItem: mockDelegate(),
    safetyIncident: mockDelegate(),
    insuranceCertificate: mockDelegate(),
    changeOrder: mockDelegate(),
    changeOrderItem: mockDelegate(),
    subcontractor: mockDelegate(),
    subcontractorGenome: mockDelegate(),
    dailyReport: mockDelegate(),
    weatherDelay: mockDelegate(),
    budgetItem: mockDelegate(),
    retainageRecord: mockDelegate(),
    retainageRelease: mockDelegate(),
    paymentApplication: mockDelegate(),
    purchaseOrder: mockDelegate(),
    vendor: mockDelegate(),
    vendorPerformanceLog: mockDelegate(),
    permit: mockDelegate(),
    dumpsterSwap: mockDelegate(),
    utilityLocate: mockDelegate(),
    resourceBooking: mockDelegate(),
    siteLogisticsPlan: mockDelegate(),
    concretePour: mockDelegate(),
    toolCribItem: mockDelegate(),
    toolCheckout: mockDelegate(),
    fipChecklist: mockDelegate(),
    fipChecklistItem: mockDelegate(),
    project: mockDelegate(),
    tenantMembership: mockDelegate(),
    photo: mockDelegate(),
    rFI: mockDelegate(),
    projectContact: mockDelegate(),
    projectMember: mockDelegate(),
    meetingMinutes: mockDelegate(),
    meetingActionItem: mockDelegate(),
    projectUpdate: mockDelegate(),
    activityLog: mockDelegate(),
    $transaction: vi.fn((cb) => cb(mockPrisma)),
  };

  return {
    prisma: mockPrisma,
    runInTransaction: vi.fn((cb) => cb(mockPrisma)),
  };
});

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(null),
    generateListCacheKey: vi.fn().mockReturnValue("mock-cache-key"),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("SEQ-001"),
  generateSequenceInt: vi.fn().mockResolvedValue(1),
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue(null),
}));

describe("Rank 11: Missing Soft-Delete Filter on findMany and Aggregate Queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Subcontractor Genome Service", () => {
    it("should filter deletedAt: null on all scoring queries", async () => {
      await calculateSubcontractorGenome("tenant-1", "sub-1");

      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            subcontractorId: "sub-1",
            deletedAt: null,
          }),
        }),
      );

      expect(prisma.inspection.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            subcontractorId: "sub-1",
            deletedAt: null,
          }),
        }),
      );

      expect(prisma.punchListItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            subcontractorId: "sub-1",
            deletedAt: null,
          }),
        }),
      );

      expect(prisma.safetyIncident.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            subcontractorId: "sub-1",
            deletedAt: null,
          }),
        }),
      );

      expect(prisma.insuranceCertificate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            subcontractorId: "sub-1",
            deletedAt: null,
          }),
        }),
      );

      expect(prisma.changeOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            subcontractorId: "sub-1",
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe("Change Orders Service", () => {
    it("should filter deletedAt: null in getProjectChangeOrders and validateBudgetItemIds", async () => {
      await ChangeOrderService.getProjectChangeOrders("proj-1", "tenant-1", {});
      expect(prisma.changeOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await ChangeOrderService.validateBudgetItemIds("tenant-1", "proj-1", [
        "b-1",
        "b-2",
      ]);
      expect(prisma.budgetItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            projectId: "proj-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in getChangeOrderById", async () => {
      await ChangeOrderService.getChangeOrderById("co-1", "tenant-1");
      expect(prisma.changeOrder.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "co-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe("Daily Report & Weather Delay Services", () => {
    it("should filter deletedAt: null in getDailyReports, getDailyReportById, and getDailyReportCalendar", async () => {
      await DailyReportService.getDailyReports({
        projectId: "proj-1",
        tenantId: "tenant-1",
      });
      expect(prisma.dailyReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await DailyReportService.getDailyReportById("dr-1", "tenant-1");
      expect(prisma.dailyReport.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "dr-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await DailyReportService.getDailyReportCalendar("proj-1", "tenant-1");
      expect(prisma.dailyReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in getWeatherDelays and getWeatherDelaySummary", async () => {
      await WeatherDelayService.getWeatherDelays("proj-1", "tenant-1", {});
      expect(prisma.weatherDelay.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await WeatherDelayService.getWeatherDelaySummary("proj-1", "tenant-1");
      expect(prisma.weatherDelay.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe("Tasks Dependency & Auto-Assignment", () => {
    it("should filter deletedAt: null in validateNoCycles and calculateCriticalPath", async () => {
      await dependencyService.validateNoCycles(
        "tenant-1",
        "proj-1",
        "t-1",
        "t-2",
      );
      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            projectId: "proj-1",
            deletedAt: null,
          }),
        }),
      );

      await dependencyService.calculateCriticalPath("tenant-1", "proj-1");
      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            projectId: "proj-1",
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe("Budget Items Service", () => {
    it("should filter deletedAt: null in getBudgetItems", async () => {
      await BudgetService.getBudgetItems("proj-1", "tenant-1", {});
      expect(prisma.budgetItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe("Retainage Service", () => {
    it("should filter deletedAt: null in getProjectRetainageRecords and getProjectRetainageSummary", async () => {
      await RetainageService.getProjectRetainageRecords("proj-1", "tenant-1");
      expect(prisma.retainageRecord.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await RetainageService.getProjectRetainageSummary("proj-1", "tenant-1");
      expect(prisma.retainageRecord.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe("Payment Application Service", () => {
    it("should filter lineItems with deletedAt: null in getPaymentApplications and getPaymentApplicationById", async () => {
      await PaymentAppService.getPaymentApplications("proj-1", "tenant-1");
      expect(prisma.paymentApplication.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            lineItems: { where: { deletedAt: null } },
          }),
        }),
      );

      await PaymentAppService.getPaymentApplicationById("app-1", "tenant-1");
      expect(prisma.paymentApplication.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            lineItems: { where: { deletedAt: null } },
          }),
        }),
      );
    });
  });

  describe("Procurement: Purchase Orders, Vendors, Vendor Risk", () => {
    it("should filter deletedAt: null in getPurchaseOrders and getPurchaseOrderById", async () => {
      await PurchaseOrderService.getPurchaseOrders("proj-1", "tenant-1", {});
      expect(prisma.purchaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            projectId: "proj-1",
            deletedAt: null,
          }),
        }),
      );

      await PurchaseOrderService.getPurchaseOrderById("po-1", "tenant-1");
      expect(prisma.purchaseOrder.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "po-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in getVendors and getVendorById", async () => {
      await VendorService.getVendors("tenant-1");
      expect(prisma.vendor.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            isActive: true,
            deletedAt: null,
          }),
        }),
      );

      await VendorService.getVendorById("vendor-1", "tenant-1");
      expect(prisma.vendor.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "vendor-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in computeVendorScore and getLeaderboard", async () => {
      await VendorRiskService.computeVendorScore("vendor-1", "tenant-1");
      expect(prisma.vendorPerformanceLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            vendorId: "vendor-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await VendorRiskService.getLeaderboard("tenant-1");
      expect(prisma.vendor.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            isActive: true,
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe("Permits Service", () => {
    it("should filter deletedAt: null in getProjectPermits, getPermitById, and getExpiringPermits", async () => {
      await PermitService.getProjectPermits("proj-1", "tenant-1", {});
      expect(prisma.permit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await PermitService.getPermitById("permit-1", "tenant-1");
      expect(prisma.permit.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "permit-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await PermitService.getExpiringPermits("tenant-1");
      expect(prisma.permit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            status: "approved",
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe("Field Ops Services", () => {
    it("should filter deletedAt: null in dumpster swaps", async () => {
      await WasteManagementService.getDumpsterSwaps("proj-1", "tenant-1");
      expect(prisma.dumpsterSwap.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in utility locates", async () => {
      await UtilityLocateService.getUtilityLocates("proj-1", "tenant-1");
      expect(prisma.utilityLocate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in resource bookings", async () => {
      await ResourceBookingService.getResourceBookings("proj-1", "tenant-1");
      expect(prisma.resourceBooking.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in site logistics plans", async () => {
      await SiteLogisticsService.getSiteLogisticsPlans("proj-1", "tenant-1");
      expect(prisma.siteLogisticsPlan.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in punch list items", async () => {
      await PunchListService.getPunchListItems("proj-1", "tenant-1", {});
      expect(prisma.punchListItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in concrete pours", async () => {
      await concretePourService.getPours("tenant-1", "proj-1");
      expect(prisma.concretePour.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            projectId: "proj-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in tool crib items", async () => {
      await ToolCribService.getToolCribItems("proj-1", "tenant-1");
      expect(prisma.toolCribItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            isActive: true,
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in FIP checklists", async () => {
      await FipChecklistService.getFipChecklists("proj-1", "tenant-1", {});
      expect(prisma.fipChecklist.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in inspections", async () => {
      await InspectionService.getInspections("proj-1", "tenant-1", {});
      expect(prisma.inspection.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await InspectionService.requestReinspection(
        "insp-1",
        "tenant-1",
        "user-1",
        {
          scheduledDate: "2026-03-01T00:00:00.000Z",
        },
      );
      expect(prisma.inspection.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "insp-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in safety incidents", async () => {
      await SafetyIncidentService.getSafetyIncidents("tenant-1", {});
      expect(prisma.safetyIncident.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await SafetyIncidentService.getSafetyIncidentsByProject(
        "proj-1",
        "tenant-1",
        {
          type: "near_miss",
        },
      );
      expect(prisma.safetyIncident.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
            incidentType: "near_miss",
          }),
        }),
      );

      await SafetyIncidentService.deleteSafetyIncident("inc-1", "tenant-1");
      expect(prisma.safetyIncident.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "inc-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
          data: expect.objectContaining({
            deletedAt: expect.any(Date),
          }),
        }),
      );
    });
  });

  describe("Projects Services: Core, Health, Scope Creep, Directory, Meetings, Updates, Timeline", () => {
    it("should filter deletedAt: null in ProjectService.getProjects, getProjectById, and getProjectDashboard", async () => {
      await ProjectService.getProjects({
        tenantId: "tenant-1",
        page: 1,
        limit: 10,
      });
      expect(prisma.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await ProjectService.getProjectById("proj-1", "tenant-1");
      expect(prisma.project.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );

      await ProjectService.getProjectDashboard("proj-1", "tenant-1");
      expect(prisma.project.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in ProjectHealthService.getProjectHealth", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: "proj-1",
        tenantId: "tenant-1",
        budget: 100000,
        startDate: new Date(),
        estimatedEnd: new Date(),
      } as any);

      await ProjectHealthService.getProjectHealth("proj-1", "tenant-1");
      expect(prisma.project.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in ScopeCreepService.getScopeCreepData", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: "proj-1",
        tenantId: "tenant-1",
        budget: 100000,
      } as any);

      await ScopeCreepService.getScopeCreepData("proj-1", "tenant-1");
      expect(prisma.project.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in DirectoryService.getProjectDirectory", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: "proj-1",
        tenantId: "tenant-1",
      } as any);
      vi.mocked(prisma.projectContact.count).mockResolvedValueOnce(1);

      await DirectoryService.getProjectDirectory("proj-1", "tenant-1", {});
      expect(prisma.projectContact.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in MeetingMinutesService.getMeetings", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: "proj-1",
        tenantId: "tenant-1",
      } as any);

      await MeetingMinutesService.getMeetings("proj-1", "tenant-1", {});
      expect(prisma.meetingMinutes.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in ProjectUpdatesService.getProjectUpdates", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: "proj-1",
        tenantId: "tenant-1",
      } as any);

      await ProjectUpdatesService.getProjectUpdates({
        projectId: "proj-1",
        tenantId: "tenant-1",
      });
      expect(prisma.projectUpdate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in TimelineService.getTimelineData", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: "proj-1",
        tenantId: "tenant-1",
      } as any);

      await TimelineService.getTimelineData("proj-1", "tenant-1", {});
      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });

    it("should filter deletedAt: null in ActivityService.getProjectActivity", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: "proj-1",
        tenantId: "tenant-1",
      } as any);

      await ActivityService.getProjectActivity({
        projectId: "proj-1",
        tenantId: "tenant-1",
      });
      expect(prisma.activityLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId: "tenant-1",
            deletedAt: null,
          }),
        }),
      );
    });
  });
});
