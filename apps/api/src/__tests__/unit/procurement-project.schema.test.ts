import {
  createPurchaseOrderSchema,
  createVendorPerformanceLogSchema,
  createVendorSchema,
  updatePurchaseOrderSchema,
  vendorPerformanceLogSchema,
} from "@pillar/shared";
import { describe, expect, it } from "vitest";
import {
  addLevelingAdjustmentBodySchema,
  adjustmentIdParamSchema,
  bidIdParamSchema,
  bidPackageIdParamSchema,
  bidPackageListQuerySchema,
  changePurchaseOrderStatusSchema,
  createBidPackageBodySchema,
  createPoVendorInvoiceBodySchema,
  createVendorInvoiceBodySchema,
  createVendorLogBodySchema,
  discrepancyListQuerySchema,
  poInvoiceParamSchema,
  poItemParamSchema,
  purchaseOrderListQuerySchema,
  receivePurchaseOrderItemsSchema,
  resolveDiscrepancyBodySchema,
  vendorIdParamSchema,
  vendorInvoiceListQuerySchema,
  vendorLeaderboardQuerySchema,
  vendorListQuerySchema,
  vendorRiskLogsQuerySchema,
} from "@/modules/procurement/schemas/procurement.schema.js";
import {
  activityEntityParamSchema,
  activityStatsQuerySchema,
  addProjectMemberSchema,
  bulkImportProjectsSchema,
  createActionItemSchema,
  createMeetingSchema,
  createProjectContactSchema,
  createProjectSchema,
  createProjectUpdateSchema,
  meetingActionParamSchema,
  meetingListQuerySchema,
  projectActivityQuerySchema,
  projectDirectoryQuerySchema,
  projectListQuerySchema,
  projectMemberParamSchema,
  projectUpdatesQuerySchema,
  recentActivityQuerySchema,
  taskIdParamSchema,
  timelineQuerySchema,
  unarchiveProjectSchema,
  updateActionItemSchema,
  updateMeetingSchema,
  updateProjectContactSchema,
  updateProjectSchema,
  updateTaskDatesSchema,
  updateTaskDependenciesSchema,
  updateTaskProgressSchema,
} from "@/modules/projects/schemas/project.schema.js";

const uuid1 = "11111111-1111-4111-8111-111111111111";
const uuid2 = "22222222-2222-4222-8222-222222222222";
const uuid3 = "33333333-3333-4333-8333-333333333333";

describe("Procurement Shared & Module Schemas", () => {
  it("enforces bounds and trims shared vendor and PO schemas", () => {
    const vendor = createVendorSchema.parse({
      companyName: "  Acme Steel Co.  ",
      email: "  bids@acmesteel.com  ",
      phone: " 555-0199 ",
    });
    expect(vendor.companyName).toBe("Acme Steel Co.");
    expect(vendor.email).toBe("bids@acmesteel.com");

    expect(
      createVendorSchema.safeParse({
        companyName: "a".repeat(256),
      }).success,
    ).toBe(false);

    const poWithoutItems = createPurchaseOrderSchema.parse({
      projectId: uuid1,
      title: "  Structural Steel Package  ",
    });
    expect(poWithoutItems.title).toBe("Structural Steel Package");
    expect(poWithoutItems.items).toBeUndefined();

    const parsedUpdate = updatePurchaseOrderSchema.parse({
      title: "Updated Title",
      projectId: uuid2,
      items: [],
    });
    expect(parsedUpdate).toEqual({ title: "Updated Title" });
    expect("projectId" in parsedUpdate).toBe(false);
    expect("items" in parsedUpdate).toBe(false);
  });

  it("enforces shared vendor performance log bounds while preserving vendorId", () => {
    const valid = createVendorPerformanceLogSchema.parse({
      vendorId: uuid1,
      category: "delivery_on_time",
      score: 90,
      weight: 1.5,
      daysVariance: -2,
    });
    expect(valid.vendorId).toBe(uuid1);

    expect(
      vendorPerformanceLogSchema.safeParse({
        id: uuid1,
        tenantId: uuid2,
        vendorId: uuid3,
        category: "delivery_on_time",
        score: 80,
        weight: 0.05,
        loggedBy: "user-1",
        loggedAt: "2026-03-01T00:00:00.000Z",
      }).success,
    ).toBe(false);

    expect(
      createVendorPerformanceLogSchema.safeParse({
        vendorId: uuid1,
        category: "delivery_on_time",
        score: 80,
        weight: 11,
      }).success,
    ).toBe(false);

    expect(
      createVendorPerformanceLogSchema.safeParse({
        vendorId: uuid1,
        category: "delivery_on_time",
        score: 80,
        weight: 1,
        daysVariance: 4000,
      }).success,
    ).toBe(false);

    const backendLog = createVendorLogBodySchema.parse({
      category: "quality_pass",
      score: 95,
      weight: 2,
    });
    expect(backendLog.vendorId).toBeUndefined();
  });

  it("validates procurement UUID param and query schemas", () => {
    expect(
      poItemParamSchema.safeParse({ id: uuid1, itemId: uuid2 }).success,
    ).toBe(true);
    expect(
      poItemParamSchema.safeParse({ id: uuid1, itemId: "bad" }).success,
    ).toBe(false);

    expect(
      poInvoiceParamSchema.safeParse({ id: uuid1, invoiceId: uuid2 }).success,
    ).toBe(true);
    expect(vendorIdParamSchema.safeParse({ vendorId: uuid1 }).success).toBe(
      true,
    );
    expect(
      bidPackageIdParamSchema.safeParse({ projectId: uuid1, id: uuid2 })
        .success,
    ).toBe(true);
    expect(bidIdParamSchema.safeParse({ bidId: uuid1 }).success).toBe(true);
    expect(
      adjustmentIdParamSchema.safeParse({ adjustmentId: uuid1 }).success,
    ).toBe(true);

    const poQuery = purchaseOrderListQuerySchema.parse({
      page: "2",
      limit: "25",
      status: "approved",
      vendorId: uuid1,
    });
    expect(poQuery).toEqual({
      page: 2,
      limit: 25,
      status: "approved",
      vendorId: uuid1,
    });

    expect(purchaseOrderListQuerySchema.safeParse({ limit: 500 }).success).toBe(
      false,
    );

    expect(
      vendorListQuerySchema.parse({ isActive: "true", search: "  steel " }),
    ).toEqual({
      page: 1,
      limit: 20,
      isActive: true,
      search: "steel",
    });

    expect(
      vendorRiskLogsQuerySchema.parse({ category: "price_competitive" })
        .category,
    ).toBe("price_competitive");
    expect(
      vendorLeaderboardQuerySchema.parse({ riskCategory: "high" }).riskCategory,
    ).toBe("high");
    expect(bidPackageListQuerySchema.parse({ status: "OPEN" }).status).toBe(
      "OPEN",
    );
    expect(
      vendorInvoiceListQuerySchema.parse({ matchStatus: "MATCHED" })
        .matchStatus,
    ).toBe("MATCHED");
    expect(
      discrepancyListQuerySchema.parse({
        status: "OPEN",
        severity: "CRITICAL",
        discrepancyType: "PRICE_VARIANCE",
      }).severity,
    ).toBe("CRITICAL");
  });

  it("validates procurement body schemas including invoice dates and bid plugs", () => {
    expect(
      changePurchaseOrderStatusSchema.safeParse({ status: "submitted" })
        .success,
    ).toBe(true);
    expect(
      receivePurchaseOrderItemsSchema.safeParse({ items: [] }).success,
    ).toBe(false);

    expect(
      createPoVendorInvoiceBodySchema.safeParse({
        projectId: uuid1,
        invoiceNumber: "INV-100",
        invoiceDate: "2026-03-15",
        dueDate: "2026-04-15T00:00:00.000Z",
        lineItems: [
          {
            description: "Concrete",
            quantityInvoiced: 10,
            unitCostInvoiced: 120,
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      createVendorInvoiceBodySchema.safeParse({
        projectId: uuid1,
        purchaseOrderId: uuid2,
        invoiceNumber: "INV-101",
        invoiceDate: "2026-03-15",
        dueDate: "2026-03-10",
        lineItems: [
          {
            description: "Concrete",
            quantityInvoiced: 10,
            unitCostInvoiced: 120,
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      createVendorInvoiceBodySchema.safeParse({
        projectId: uuid1,
        purchaseOrderId: uuid2,
        invoiceNumber: "INV-102",
        invoiceDate: "2026-02-30",
        lineItems: [
          {
            description: "Concrete",
            quantityInvoiced: 10,
            unitCostInvoiced: 120,
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      resolveDiscrepancyBodySchema.safeParse({ status: "WAIVED" }).success,
    ).toBe(true);

    expect(
      createBidPackageBodySchema.safeParse({
        title: "MEP Rough-In",
        dueDate: "2026-06-01T12:00:00.000Z",
        items: [{ description: "HVAC Ductwork", estimatedQuantity: 100 }],
      }).success,
    ).toBe(true);

    expect(
      addLevelingAdjustmentBodySchema.parse({
        amount: -2500,
        reason: "  Value engineering credit  ",
      }).reason,
    ).toBe("Value engineering credit");
  });
});

describe("Projects Module Schemas", () => {
  it("validates create, update, archive status, and bulk import schemas", () => {
    const created = createProjectSchema.parse({
      name: "  Harbor Tower  ",
      projectType: "commercial",
      startDate: "2026-01-10",
      estimatedEnd: "2026-12-20",
      budget: 5_000_000,
      currency: "USD",
    });
    expect(created.name).toBe("Harbor Tower");

    expect(
      createProjectSchema.safeParse({
        name: "Bad Dates",
        startDate: "2026-05-10",
        estimatedEnd: "2026-05-01",
      }).success,
    ).toBe(false);

    expect(
      createProjectSchema.safeParse({
        name: "Invalid Calendar Date",
        startDate: "2026-02-30",
      }).success,
    ).toBe(false);

    expect(updateProjectSchema.safeParse({ status: "archived" }).success).toBe(
      true,
    );
    expect(
      updateProjectSchema.safeParse({
        startDate: "2026-06-01",
        estimatedEnd: "2026-05-31",
      }).success,
    ).toBe(false);

    expect(
      projectListQuerySchema.parse({
        status: "active",
        includeArchived: "true",
      }),
    ).toEqual({
      page: 1,
      limit: 20,
      status: "active",
      includeArchived: true,
    });

    expect(unarchiveProjectSchema.safeParse({ status: "active" }).success).toBe(
      true,
    );
    expect(bulkImportProjectsSchema.safeParse([]).success).toBe(false);
    expect(
      bulkImportProjectsSchema.safeParse(
        Array.from({ length: 101 }, (_, i) => ({ name: `Project ${i}` })),
      ).success,
    ).toBe(false);
  });

  it("validates activity, directory, meeting, update, and timeline schemas", () => {
    expect(
      activityEntityParamSchema.safeParse({
        entityType: "project",
        entityId: uuid1,
      }).success,
    ).toBe(true);
    expect(projectActivityQuerySchema.parse({}).limit).toBe(20);
    expect(recentActivityQuerySchema.parse({}).limit).toBe(20);
    expect(activityStatsQuerySchema.parse({}).days).toBe(7);

    expect(
      projectDirectoryQuerySchema.parse({ type: "subcontractor" }).type,
    ).toBe("subcontractor");
    expect(
      projectMemberParamSchema.safeParse({ projectId: uuid1, userId: uuid2 })
        .success,
    ).toBe(true);
    expect(addProjectMemberSchema.parse({ userId: uuid1 }).role).toBe("member");
    expect(
      addProjectMemberSchema.safeParse({ userId: uuid1, role: "owner" })
        .success,
    ).toBe(false);

    const contact = createProjectContactSchema.parse({
      projectId: uuid1,
      name: "  Jane Doe  ",
      role: "Architect",
      email: "",
    });
    expect(contact.email).toBeNull();
    expect(
      updateProjectContactSchema.safeParse({ name: "Jane Smith" }).success,
    ).toBe(true);

    expect(
      meetingListQuerySchema.parse({ status: "published", meetingType: "oac" })
        .meetingType,
    ).toBe("oac");
    expect(
      meetingActionParamSchema.safeParse({ id: uuid1, actionId: uuid2 })
        .success,
    ).toBe(true);

    const meeting = createMeetingSchema.parse({
      projectId: uuid1,
      title: "OAC Weekly #1",
      meetingType: "oac",
      date: "2026-04-01",
      attendees: [{ name: "Alex", email: "" }],
    });
    expect(meeting.attendees?.[0]?.email).toBeUndefined();
    expect(updateMeetingSchema.safeParse({ status: "approved" }).success).toBe(
      true,
    );
    expect(
      createActionItemSchema.parse({ description: "Confirm rebar delivery" })
        .priority,
    ).toBe("medium");
    expect(
      updateActionItemSchema.safeParse({ status: "completed" }).success,
    ).toBe(true);

    expect(
      createProjectUpdateSchema.safeParse({
        title: "Milestone",
        body: "Foundation poured.",
        audience: "client",
      }).success,
    ).toBe(true);
    expect(
      projectUpdatesQuerySchema.parse({ audience: "internal" }).audience,
    ).toBe("internal");

    expect(taskIdParamSchema.safeParse({ taskId: uuid1 }).success).toBe(true);
    expect(timelineQuerySchema.parse({ includeCompleted: "false" })).toEqual({
      page: 1,
      limit: 50,
      includeCompleted: false,
    });
    expect(updateTaskDatesSchema.safeParse({}).success).toBe(false);
    expect(
      updateTaskDatesSchema.safeParse({
        startDate: "2026-04-10",
        dueDate: "2026-04-01",
      }).success,
    ).toBe(false);
    expect(
      updateTaskDatesSchema.safeParse({
        startDate: "2026-04-01",
        dueDate: "2026-04-10",
      }).success,
    ).toBe(true);
    expect(
      updateTaskDependenciesSchema.safeParse({ dependsOn: [uuid1, uuid2] })
        .success,
    ).toBe(true);
    expect(updateTaskProgressSchema.safeParse({ progress: 105 }).success).toBe(
      false,
    );
  });
});
