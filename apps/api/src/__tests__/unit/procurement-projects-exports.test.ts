import { describe, expect, it } from "vitest";
import * as ProcurementModule from "@/modules/procurement/index.js";
import * as ProjectsModule from "@/modules/projects/index.js";

describe("Procurement Module Index Exports", () => {
  it("exports all 4 procurement routes", () => {
    expect(typeof ProcurementModule.purchaseOrderRoutes).toBe("function");
    expect(typeof ProcurementModule.vendorRiskRoutes).toBe("function");
    expect(typeof ProcurementModule.vendorRoutes).toBe("function");
    expect(typeof ProcurementModule.biddingRoutes).toBe("function");
  });

  it("exports all 6 procurement service namespaces", () => {
    expect(
      typeof ProcurementModule.PurchaseOrderService.createPurchaseOrder,
    ).toBe("function");
    expect(typeof ProcurementModule.VendorRiskService.getVendorProfile).toBe(
      "function",
    );
    expect(typeof ProcurementModule.VendorService.getVendors).toBe("function");
    expect(
      typeof ProcurementModule.BidPackageService.bidPackageService
        .createBidPackage,
    ).toBe("function");
    expect(
      typeof ProcurementModule.BidLevelingService.bidLevelingService
        .addAdjustment,
    ).toBe("function");
    expect(
      typeof ProcurementModule.ThreeWayMatchService.performThreeWayMatch,
    ).toBe("function");
  });

  it("exports procurement domain rules and schemas", () => {
    expect(ProcurementModule.PURCHASE_ORDER_TRANSITIONS).toBeDefined();
    expect(typeof ProcurementModule.isValidPurchaseOrderTransition).toBe(
      "function",
    );
    expect(typeof ProcurementModule.validatePurchaseOrderTransition).toBe(
      "function",
    );
    expect(typeof ProcurementModule.calculatePurchaseOrderTotals).toBe(
      "function",
    );
    expect(typeof ProcurementModule.calculateWeightedAvg).toBe("function");
    expect(typeof ProcurementModule.generateLevelingMatrix).toBe("function");
    expect(ProcurementModule.changePurchaseOrderStatusSchema).toBeDefined();
    expect(ProcurementModule.createVendorInvoiceBodySchema).toBeDefined();
    expect(ProcurementModule.createBidPackageBodySchema).toBeDefined();
  });
});

describe("Projects Module Index Exports", () => {
  it("exports all 6 projects routes and logActivity", () => {
    expect(typeof ProjectsModule.activityRoutes).toBe("function");
    expect(typeof ProjectsModule.logActivity).toBe("function");
    expect(typeof ProjectsModule.directoryRoutes).toBe("function");
    expect(typeof ProjectsModule.meetingMinutesRoutes).toBe("function");
    expect(typeof ProjectsModule.projectUpdateRoutes).toBe("function");
    expect(typeof ProjectsModule.projectRoutes).toBe("function");
    expect(typeof ProjectsModule.timelineRoutes).toBe("function");
  });

  it("exports all 8 projects service namespaces", () => {
    expect(typeof ProjectsModule.ActivityService.getProjectActivity).toBe(
      "function",
    );
    expect(typeof ProjectsModule.DirectoryService.getProjectDirectory).toBe(
      "function",
    );
    expect(typeof ProjectsModule.MeetingMinutesService.getMeetings).toBe(
      "function",
    );
    expect(typeof ProjectsModule.ProjectUpdatesService.getProjectUpdates).toBe(
      "function",
    );
    expect(typeof ProjectsModule.ProjectService.getProjects).toBe("function");
    expect(typeof ProjectsModule.TimelineService.getTimelineData).toBe(
      "function",
    );
    expect(typeof ProjectsModule.ProjectHealthService.getProjectHealth).toBe(
      "function",
    );
    expect(typeof ProjectsModule.ScopeCreepService.getScopeCreepData).toBe(
      "function",
    );
  });

  it("exports projects domain rules and schemas", () => {
    expect(typeof ProjectsModule.detectDependencyCycle).toBe("function");
    expect(typeof ProjectsModule.extractCriticalPath).toBe("function");
    expect(ProjectsModule.createProjectSchema).toBeDefined();
    expect(ProjectsModule.updateProjectSchema).toBeDefined();
    expect(ProjectsModule.bulkImportProjectsSchema).toBeDefined();
    expect(ProjectsModule.updateTaskDatesSchema).toBeDefined();
  });
});
