/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { expenseRoutes } from "@/modules/budget/routes/expense.routes.js";
import { punchListRoutes } from "@/modules/field-ops/routes/punch-list.routes.js";
import { concretePourRoutes } from "@/modules/field-ops/routes/concrete-pour.routes.js";
import { permitRoutes } from "@/modules/permits/routes/permit.routes.js";
import { checkRunRoutes } from "@/modules/finance/routes/check-run.routes.js";
import { purchaseOrderRoutes } from "@/modules/procurement/routes/purchase-order.routes.js";
import { projectRoutes } from "@/modules/projects/routes/project.routes.js";
import { directoryRoutes } from "@/modules/projects/routes/directory.routes.js";
import * as PurchaseOrderService from "@/modules/procurement/services/purchase-order.service.js";
import * as ProjectService from "@/modules/projects/services/project.service.js";
import * as DirectoryService from "@/modules/projects/services/directory.service.js";

// Mock database and cache for project access guards
vi.mock("@pillar/database", () => ({
  prisma: {
    projectMember: {
      findFirst: vi.fn().mockResolvedValue({ id: "mock-member-id" }),
    },
    project: {
      findFirst: vi.fn().mockResolvedValue({ id: "mock-project-id" }),
    },
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
  },
}));

// Mock services
vi.mock("@/modules/budget/services/expense.service.js", () => ({
  createExpense: vi.fn().mockResolvedValue({ data: { id: "mock-expense-id" } }),
  getExpensesByProject: vi.fn().mockResolvedValue({ data: [] }),
  getExpenseById: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-expense-id" } }),
  approveExpense: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-expense-id", status: "approved" } }),
  rejectExpense: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-expense-id", status: "rejected" } }),
  transitionExpenseStatus: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-expense-id", status: "approved" } }),
  deleteExpense: vi.fn().mockResolvedValue({ data: null }),
}));

vi.mock("@/modules/field-ops/services/punch-list.service.js", () => ({
  getPunchListItems: vi.fn().mockResolvedValue({ data: [] }),
  getPunchListItemById: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-punch-id" } }),
  createPunchListItem: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-punch-id" } }),
  updatePunchListItem: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-punch-id" } }),
  resolvePunchListItem: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-punch-id", status: "resolved" } }),
  verifyPunchListItem: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-punch-id", status: "verified" } }),
  deletePunchListItem: vi.fn().mockResolvedValue({ data: null }),
}));

vi.mock("@/modules/field-ops/services/concrete-pour.service.js", () => ({
  concretePourService: {
    getPours: vi.fn().mockResolvedValue([]),
    createPour: vi.fn().mockResolvedValue({ id: "mock-pour-id" }),
    updatePour: vi.fn().mockResolvedValue({ id: "mock-pour-id" }),
  },
}));

vi.mock("@/modules/permits/services/permit.service.js", () => ({
  getProjectPermits: vi.fn().mockResolvedValue({ data: [] }),
  getPermitById: vi.fn().mockResolvedValue({ data: { id: "mock-permit-id" } }),
  createPermit: vi.fn().mockResolvedValue({ data: { id: "mock-permit-id" } }),
  updatePermit: vi.fn().mockResolvedValue({ data: { id: "mock-permit-id" } }),
  submitPermit: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-permit-id", status: "submitted" } }),
  approvePermit: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-permit-id", status: "approved" } }),
  deletePermit: vi.fn().mockResolvedValue({ data: null }),
  getExpiringPermits: vi.fn().mockResolvedValue({ data: [] }),
}));

vi.mock("@/modules/finance/services/check-run.service.js", () => ({
  clearCheckRunItem: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-item-id", status: "cleared" } }),
  clearAllCheckRunItems: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-cr-id", status: "completed" } }),
  deleteCheckRunItem: vi.fn().mockResolvedValue({ data: true }),
}));

vi.mock("@/modules/procurement/services/purchase-order.service.js", () => ({
  createPurchaseOrder: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-po-id" } }),
  deletePurchaseOrder: vi.fn().mockResolvedValue({ success: true }),
  getPurchaseOrderById: vi.fn().mockResolvedValue({
    data: {
      id: "mock-po-id",
      projectId: "11111111-2222-3333-4444-555555555555",
    },
  }),
}));

vi.mock("@/modules/projects/services/project.service.js", () => ({
  deleteProject: vi.fn().mockResolvedValue({ data: { id: "mock-project-id" } }),
  getProjectById: vi.fn().mockResolvedValue({ id: "mock-project-id" }),
}));

vi.mock("@/modules/projects/services/directory.service.js", () => ({
  deleteProjectContact: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-contact-id" } }),
  getProjectContactById: vi.fn().mockResolvedValue({
    data: {
      id: "mock-contact-id",
      projectId: "11111111-2222-3333-4444-555555555555",
    },
  }),
}));

describe("Route-Level RBAC Enforcement Suite", () => {
  let app: any;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockItemId = "99999999-8888-7777-6666-555555555555";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = undefined;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorate("requireIdempotency", async () => {});
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    // Middleware simulating JWT authentication and tenant identification
    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(expenseRoutes, { prefix: "/expenses" });
    await app.register(punchListRoutes, { prefix: "/punch-lists" });
    await app.register(concretePourRoutes, { prefix: "/concrete" });
    await app.register(permitRoutes, { prefix: "/permits" });
    await app.register(checkRunRoutes, { prefix: "/check-runs" });
    await app.register(purchaseOrderRoutes, { prefix: "/purchase-orders" });
    await app.register(projectRoutes, { prefix: "/projects" });
    await app.register(directoryRoutes, { prefix: "/directory" });
    await app.ready();
  });

  describe("Punch List Routes", () => {
    it("rejects Viewer from creating a punch list item with 403 Forbidden", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: "/punch-lists",
        payload: {
          projectId: mockProjectId,
          title: "Fix outlet",
        },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("allows Member to create a punch list item", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "POST",
        url: "/punch-lists",
        payload: {
          projectId: mockProjectId,
          title: "Fix outlet",
        },
      });

      expect(res.statusCode).toBe(201);
    });

    it("rejects Member from verifying a punch list item (requires Owner, Admin, Manager)", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "POST",
        url: `/punch-lists/${mockItemId}/verify`,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("allows Manager to verify a punch list item", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "POST",
        url: `/punch-lists/${mockItemId}/verify`,
      });

      expect(res.statusCode).toBe(200);
    });

    it("rejects Member and Manager from deleting a punch list item (requires Owner, Admin)", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "DELETE",
        url: `/punch-lists/${mockItemId}`,
      });

      expect(res.statusCode).toBe(403);
    });

    it("allows Admin to delete a punch list item", async () => {
      currentRole = Role.Admin;
      const res = await app.inject({
        method: "DELETE",
        url: `/punch-lists/${mockItemId}`,
      });

      expect(res.statusCode).toBe(204);
    });
  });

  describe("Expense Routes", () => {
    it("rejects Viewer from creating an expense with 403 Forbidden", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: "/expenses",
        payload: {
          projectId: mockProjectId,
          budgetItemId: mockItemId,
          amount: 500,
          category: "equipment",
          description: "Safety gear",
          expenseDate: "2026-09-08",
        },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("rejects Member from approving an expense (requires Owner, Admin, Manager)", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "POST",
        url: `/expenses/${mockItemId}/approve`,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("allows Manager to approve an expense", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "POST",
        url: `/expenses/${mockItemId}/approve`,
      });

      expect(res.statusCode).toBe(200);
    });

    it("returns 400 with BUDGET_ITEM_DELETED when approving expense against a deleted budget item", async () => {
      currentRole = Role.Manager;
      const { approveExpense } =
        await import("@/modules/budget/services/expense.service.js");
      vi.mocked(approveExpense).mockResolvedValueOnce({
        error: "BUDGET_ITEM_DELETED",
        message: "Cannot approve expense: assigned budget item was deleted",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/expenses/${mockItemId}/approve`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("BUDGET_ITEM_DELETED");
    });

    it("returns 400 with BUDGET_ITEM_DELETED when transition status to approved against a deleted budget item", async () => {
      currentRole = Role.Manager;
      const { transitionExpenseStatus } =
        await import("@/modules/budget/services/expense.service.js");
      vi.mocked(transitionExpenseStatus).mockResolvedValueOnce({
        error: "BUDGET_ITEM_DELETED",
        message: "Cannot approve expense: assigned budget item was deleted",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/expenses/${mockItemId}/status`,
        payload: { status: "approved" },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("BUDGET_ITEM_DELETED");
    });

    it("rejects Manager from deleting an expense (requires Owner, Admin)", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "DELETE",
        url: `/expenses/${mockItemId}`,
      });

      expect(res.statusCode).toBe(403);
    });

    it("allows Owner to delete an expense", async () => {
      currentRole = Role.Owner;
      const res = await app.inject({
        method: "DELETE",
        url: `/expenses/${mockItemId}`,
      });

      expect(res.statusCode).toBe(204);
    });
  });

  describe("Concrete Pour Routes", () => {
    it("rejects Viewer from logging a concrete pour with 403 Forbidden", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: `/concrete/projects/${mockProjectId}/concrete-pours`,
        payload: {
          ticketNumber: "T-101",
          supplier: "Cemex",
          mixDesign: "C30/37",
          volume: 25,
        },
      });

      expect(res.statusCode).toBe(403);
    });

    it("allows Member to log a concrete pour", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "POST",
        url: `/concrete/projects/${mockProjectId}/concrete-pours`,
        payload: {
          ticketNumber: "T-101",
          supplier: "Cemex",
          mixDesign: "C30/37",
          volume: 25,
        },
      });

      expect(res.statusCode).toBe(201);
    });
  });

  describe("Permit Routes", () => {
    it("rejects Member from creating a permit (requires Owner, Admin, Manager)", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "POST",
        url: "/permits",
        payload: {
          projectId: mockProjectId,
          permitType: "Building",
        },
      });

      expect(res.statusCode).toBe(403);
    });

    it("allows Manager to create a permit", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "POST",
        url: "/permits",
        payload: {
          projectId: mockProjectId,
          permitType: "Building",
        },
      });

      expect(res.statusCode).toBe(201);
    });
  });

  describe("Check Run Clearance Routes", () => {
    it("rejects Viewer from clearing an individual check run item with 403", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: `/check-runs/${mockItemId}/items/${mockItemId}/clear`,
      });

      expect(res.statusCode).toBe(403);
    });

    it("allows Manager to clear an individual check run item with 200", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "POST",
        url: `/check-runs/${mockItemId}/items/${mockItemId}/clear`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.status).toBe("cleared");
    });

    it("rejects Viewer from clearing all check run items with 403", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: `/check-runs/${mockItemId}/clear-all`,
      });

      expect(res.statusCode).toBe(403);
    });

    it("allows Admin to clear all check run items with 200", async () => {
      currentRole = Role.Admin;
      const res = await app.inject({
        method: "POST",
        url: `/check-runs/${mockItemId}/clear-all`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.status).toBe("completed");
    });

    it("rejects Manager from deleting a check run item (requires Owner, Admin) with 403", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "DELETE",
        url: `/check-runs/${mockItemId}/items/${mockItemId}`,
      });

      expect(res.statusCode).toBe(403);
    });

    it("allows Admin to delete a check run item with 200", async () => {
      currentRole = Role.Admin;
      const res = await app.inject({
        method: "DELETE",
        url: `/check-runs/${mockItemId}/items/${mockItemId}`,
      });

      expect(res.statusCode).toBe(200);
    });
  });

  describe("Procurement: Purchase Order RBAC", () => {
    it("rejects Viewer from creating a purchase order with 403", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: "/purchase-orders",
        payload: {
          title: "Structural Steel",
          projectId: mockProjectId,
          vendorId: mockItemId,
          items: [
            {
              description: "Steel",
              quantity: 1,
              unitCost: 100,
              category: "materials",
              unit: "ton",
            },
          ],
        },
      });
      expect(res.statusCode).toBe(403);
    });

    it("rejects Manager from deleting a purchase order (requires Owner, Admin) with 403", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "DELETE",
        url: `/purchase-orders/${mockItemId}`,
      });
      expect(res.statusCode).toBe(403);
    });

    it("allows Admin to delete a purchase order", async () => {
      currentRole = Role.Admin;
      vi.mocked(PurchaseOrderService.deletePurchaseOrder).mockResolvedValueOnce(
        {
          success: true,
        } as any,
      );
      const res = await app.inject({
        method: "DELETE",
        url: `/purchase-orders/${mockItemId}`,
      });
      expect(res.statusCode).toBe(204);
    });
  });

  describe("Projects: Core Projects RBAC", () => {
    it("rejects Member from deleting a project with 403", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "DELETE",
        url: `/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(403);
    });

    it("rejects Manager from deleting a project with 403", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "DELETE",
        url: `/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(403);
    });

    it("allows Admin to delete a project", async () => {
      currentRole = Role.Admin;
      vi.mocked(ProjectService.deleteProject).mockResolvedValueOnce({
        data: { id: mockProjectId },
      } as any);
      const res = await app.inject({
        method: "DELETE",
        url: `/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(204);
    });
  });

  describe("Projects: Directory RBAC", () => {
    it("rejects Member from deleting a project contact with 403", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "DELETE",
        url: `/directory/${mockItemId}`,
      });
      expect(res.statusCode).toBe(403);
    });

    it("allows Admin to delete a project contact", async () => {
      currentRole = Role.Admin;
      vi.mocked(DirectoryService.getProjectContactById).mockResolvedValueOnce({
        data: { id: mockItemId, projectId: mockProjectId },
      } as any);
      vi.mocked(DirectoryService.deleteProjectContact).mockResolvedValueOnce({
        data: { id: mockItemId },
      } as any);
      const res = await app.inject({
        method: "DELETE",
        url: `/directory/${mockItemId}`,
      });
      expect(res.statusCode).toBe(204);
    });
  });
});
