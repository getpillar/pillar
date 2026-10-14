/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role, Permission } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { budgetRoutes } from "@/modules/budget/routes/budget.routes.js";
import * as BudgetService from "@/modules/budget/services/budget.service.js";
import * as CostCodeService from "@/modules/budget/services/cost-code.service.js";

vi.mock("@/modules/budget/services/budget.service.js", () => ({
  getBudgetItems: vi.fn(),
  getBudgetItemById: vi.fn(),
  getBudgetSummary: vi.fn(),
  getBudgetAnalytics: vi.fn(),
  getBudgetBurndown: vi.fn(),
  createBudgetItem: vi.fn(),
  updateBudgetItem: vi.fn(),
  updateBudgetThreshold: vi.fn(),
  deleteBudgetItem: vi.fn(),
}));

vi.mock("@/modules/budget/services/cost-code.service.js", () => ({
  getCostCodes: vi.fn(),
  createCostCode: vi.fn(),
  updateCostCode: vi.fn(),
  deleteCostCode: vi.fn(),
}));

vi.mock("@/modules/budget/services/budget-transfer.service.js", () => ({
  getProjectBudgetTransfers: vi.fn(),
  createBudgetTransfer: vi.fn(),
  approveBudgetTransfer: vi.fn(),
  rejectBudgetTransfer: vi.fn(),
  getBudgetTransferById: vi.fn(),
}));

vi.mock("@/common/queues.js", () => ({
  bulkImportsQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-123" }),
  },
}));

describe("Budget Routes - requireUser Enforcement & Mutation Guards", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockBudgetItemId = "44444444-4444-4444-4444-444444444444";

  let app: any;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;
  let currentPermissions: Permission[];

  beforeEach(async () => {
    vi.clearAllMocks();
    currentUserId = mockUserId;
    currentRole = Role.Admin;
    currentPermissions = [Permission.MANAGE_BUDGET];

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);
    app.decorate(
      "requireIdempotency",
      vi.fn(async () => {}),
    );

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = currentPermissions;
    });

    await app.register(budgetRoutes, { prefix: "/budget" });
    await app.ready();
  });

  describe("requireUser Guard Enforcement on Mutation Routes", () => {
    it("POST /budget rejects with 401 UNAUTHORIZED when userId is missing", async () => {
      currentUserId = undefined;

      const response = await app.inject({
        method: "POST",
        url: "/budget",
        payload: {
          projectId: mockProjectId,
          category: "materials",
          description: "Steel beams",
          estimatedCost: 15000,
        },
      });

      expect(response.statusCode).toBe(401);
      const body = response.json();
      expect(body.error?.code).toBe("UNAUTHORIZED");
      expect(BudgetService.createBudgetItem).not.toHaveBeenCalled();
    });

    it("POST /budget/cost-codes rejects with 401 UNAUTHORIZED when userId is missing", async () => {
      currentUserId = undefined;

      const response = await app.inject({
        method: "POST",
        url: "/budget/cost-codes",
        payload: {
          code: "03-3000",
          description: "Cast-in-Place Concrete",
          division: "Concrete",
        },
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error?.code).toBe("UNAUTHORIZED");
      expect(CostCodeService.createCostCode).not.toHaveBeenCalled();
    });

    it("POST /budget/bulk-import rejects with 401 UNAUTHORIZED when userId is missing", async () => {
      currentUserId = undefined;

      const response = await app.inject({
        method: "POST",
        url: "/budget/bulk-import",
        payload: [
          {
            projectId: mockProjectId,
            category: "materials",
            description: "Steel beams",
            estimatedCost: 15000,
          },
        ],
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error?.code).toBe("UNAUTHORIZED");
    });

    it("PATCH /budget/:id rejects with 401 UNAUTHORIZED when userId is missing", async () => {
      currentUserId = undefined;

      const response = await app.inject({
        method: "PATCH",
        url: `/budget/${mockBudgetItemId}`,
        payload: {
          description: "Updated steel order",
        },
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error?.code).toBe("UNAUTHORIZED");
      expect(BudgetService.updateBudgetItem).not.toHaveBeenCalled();
    });

    it("PATCH /budget/:id/threshold rejects with 401 UNAUTHORIZED when userId is missing", async () => {
      currentUserId = undefined;

      const response = await app.inject({
        method: "PATCH",
        url: `/budget/${mockBudgetItemId}/threshold`,
        payload: {
          alertThreshold: 90,
        },
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error?.code).toBe("UNAUTHORIZED");
      expect(BudgetService.updateBudgetThreshold).not.toHaveBeenCalled();
    });

    it("DELETE /budget/:id rejects with 401 UNAUTHORIZED when userId is missing", async () => {
      currentUserId = undefined;

      const response = await app.inject({
        method: "DELETE",
        url: `/budget/${mockBudgetItemId}`,
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error?.code).toBe("UNAUTHORIZED");
      expect(BudgetService.deleteBudgetItem).not.toHaveBeenCalled();
    });
  });

  describe("POST /budget (Happy Path & Schema Validation)", () => {
    it("creates budget item successfully when user is authenticated with MANAGE_BUDGET permission", async () => {
      const mockResult = {
        id: mockBudgetItemId,
        projectId: mockProjectId,
        category: "materials",
        description: "Steel beams",
        estimatedCost: 15000,
      };
      vi.mocked(BudgetService.createBudgetItem).mockResolvedValueOnce({
        data: mockResult,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: "/budget",
        payload: {
          projectId: mockProjectId,
          category: "materials",
          description: "Steel beams",
          estimatedCost: 15000,
        },
      });

      expect(response.statusCode).toBe(201);
      expect(BudgetService.createBudgetItem).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: mockProjectId,
          category: "materials",
          description: "Steel beams",
          estimatedCost: 15000,
          tenantId: mockTenantId,
        }),
      );
      expect(response.json().data).toEqual(mockResult);
    });

    it("returns 400 when body fails schema validation", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/budget",
        payload: {
          projectId: "invalid-uuid",
          category: "invalid-cat",
        },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("VALIDATION_ERROR");
      expect(BudgetService.createBudgetItem).not.toHaveBeenCalled();
    });

    it("returns 404 when project does not exist", async () => {
      vi.mocked(BudgetService.createBudgetItem).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "POST",
        url: "/budget",
        payload: {
          projectId: mockProjectId,
          category: "materials",
          description: "Steel beams",
          estimatedCost: 15000,
        },
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error?.code).toBe("NOT_FOUND");
    });
  });

  describe("PATCH /budget/:id & Params Validation", () => {
    it("updates budget item when authenticated and valid payload provided", async () => {
      vi.mocked(BudgetService.updateBudgetItem).mockResolvedValueOnce({
        data: { id: mockBudgetItemId, description: "Updated" },
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/budget/${mockBudgetItemId}`,
        payload: {
          description: "Updated description",
        },
      });

      expect(response.statusCode).toBe(200);
      expect(BudgetService.updateBudgetItem).toHaveBeenCalledWith(
        mockBudgetItemId,
        mockTenantId,
        { description: "Updated description" },
      );
    });

    it("returns 400 when id param is an invalid UUID", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: "/budget/not-a-uuid",
        payload: {
          description: "Updated description",
        },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("VALIDATION_ERROR");
      expect(BudgetService.updateBudgetItem).not.toHaveBeenCalled();
    });
  });

  describe("PATCH /budget/cost-codes/:id (Point 2.10)", () => {
    const mockCostCodeId = "55555555-5555-5555-5555-555555555555";

    it("rejects with 401 UNAUTHORIZED when userId is missing", async () => {
      currentUserId = undefined;

      const response = await app.inject({
        method: "PATCH",
        url: `/budget/cost-codes/${mockCostCodeId}`,
        payload: { description: "Updated Code" },
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error?.code).toBe("UNAUTHORIZED");
      expect(CostCodeService.updateCostCode).not.toHaveBeenCalled();
    });

    it("rejects with 403 FORBIDDEN when user has insufficient role (e.g. Viewer)", async () => {
      currentRole = Role.Viewer;

      const response = await app.inject({
        method: "PATCH",
        url: `/budget/cost-codes/${mockCostCodeId}`,
        payload: { description: "Updated Code" },
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error?.code).toBe("FORBIDDEN");
      expect(CostCodeService.updateCostCode).not.toHaveBeenCalled();
    });

    it("updates cost code successfully when Admin", async () => {
      vi.mocked(CostCodeService.updateCostCode).mockResolvedValueOnce({
        data: { id: mockCostCodeId, description: "Updated Code" },
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/budget/cost-codes/${mockCostCodeId}`,
        payload: { description: "Updated Code" },
      });

      expect(response.statusCode).toBe(200);
      expect(CostCodeService.updateCostCode).toHaveBeenCalledWith(
        mockCostCodeId,
        mockTenantId,
        { description: "Updated Code" },
      );
    });

    it("returns 404 when cost code not found", async () => {
      vi.mocked(CostCodeService.updateCostCode).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/budget/cost-codes/${mockCostCodeId}`,
        payload: { description: "Updated Code" },
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error?.code).toBe("NOT_FOUND");
    });

    it("returns 400 when code already exists", async () => {
      vi.mocked(CostCodeService.updateCostCode).mockResolvedValueOnce({
        error: "CODE_EXISTS",
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/budget/cost-codes/${mockCostCodeId}`,
        payload: { code: "03-3100" },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("CODE_EXISTS");
    });

    it("returns 400 when parentCostCodeId is itself (INVALID_PARENT)", async () => {
      vi.mocked(CostCodeService.updateCostCode).mockResolvedValueOnce({
        error: "INVALID_PARENT",
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/budget/cost-codes/${mockCostCodeId}`,
        payload: { parentCostCodeId: mockCostCodeId },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("INVALID_PARENT");
    });

    it("returns 400 when id param is an invalid UUID", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: "/budget/cost-codes/not-a-uuid",
        payload: { description: "Updated" },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("DELETE /budget/cost-codes/:id (Point 2.10)", () => {
    const mockCostCodeId = "55555555-5555-5555-5555-555555555555";

    it("rejects with 401 UNAUTHORIZED when userId is missing", async () => {
      currentUserId = undefined;

      const response = await app.inject({
        method: "DELETE",
        url: `/budget/cost-codes/${mockCostCodeId}`,
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error?.code).toBe("UNAUTHORIZED");
      expect(CostCodeService.deleteCostCode).not.toHaveBeenCalled();
    });

    it("rejects with 403 FORBIDDEN when user has insufficient role (e.g. Viewer)", async () => {
      currentRole = Role.Viewer;

      const response = await app.inject({
        method: "DELETE",
        url: `/budget/cost-codes/${mockCostCodeId}`,
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error?.code).toBe("FORBIDDEN");
      expect(CostCodeService.deleteCostCode).not.toHaveBeenCalled();
    });

    it("deletes cost code successfully (returns 204)", async () => {
      vi.mocked(CostCodeService.deleteCostCode).mockResolvedValueOnce({
        data: null,
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/budget/cost-codes/${mockCostCodeId}`,
      });

      expect(response.statusCode).toBe(204);
      expect(CostCodeService.deleteCostCode).toHaveBeenCalledWith(
        mockCostCodeId,
        mockTenantId,
      );
    });

    it("returns 404 when cost code not found", async () => {
      vi.mocked(CostCodeService.deleteCostCode).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/budget/cost-codes/${mockCostCodeId}`,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error?.code).toBe("NOT_FOUND");
    });

    it("returns 400 when cost code is IN_USE by budget items", async () => {
      vi.mocked(CostCodeService.deleteCostCode).mockResolvedValueOnce({
        error: "IN_USE",
        message: "Cost code is assigned to active budget line items.",
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/budget/cost-codes/${mockCostCodeId}`,
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("IN_USE");
    });

    it("returns 400 when cost code HAS_CHILDREN", async () => {
      vi.mocked(CostCodeService.deleteCostCode).mockResolvedValueOnce({
        error: "HAS_CHILDREN",
        message: "Cost code has active child cost codes.",
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/budget/cost-codes/${mockCostCodeId}`,
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("HAS_CHILDREN");
    });

    it("returns 400 when id param is an invalid UUID", async () => {
      const response = await app.inject({
        method: "DELETE",
        url: "/budget/cost-codes/invalid-uuid",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("GET /budget/:id - Single Budget Item (Point 5.1)", () => {
    it("returns 200 with budget item data when item exists", async () => {
      const mockItem = {
        id: mockBudgetItemId,
        tenantId: mockTenantId,
        projectId: mockProjectId,
        category: "materials",
        description: "Structural steel",
        estimatedCost: "50000.00",
        actualCost: "12500.00",
        costCode: {
          id: "cc-1",
          code: "05-1000",
          description: "Structural Metal",
        },
        expenses: [],
        transfersFrom: [],
        transfersTo: [],
      };
      vi.mocked(BudgetService.getBudgetItemById).mockResolvedValueOnce({
        data: mockItem,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/budget/${mockBudgetItemId}`,
      });

      expect(response.statusCode).toBe(200);
      const json = response.json();
      expect(json.success).toBe(true);
      expect(json.data.id).toBe(mockBudgetItemId);
      expect(json.data.costCode.code).toBe("05-1000");
      expect(BudgetService.getBudgetItemById).toHaveBeenCalledWith(
        mockBudgetItemId,
        mockTenantId,
      );
    });

    it("returns 404 when budget item is not found", async () => {
      vi.mocked(BudgetService.getBudgetItemById).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/budget/${mockBudgetItemId}`,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error?.code).toBe("NOT_FOUND");
    });

    it("returns 400 when id is not a valid UUID", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/budget/not-a-valid-uuid",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("GET /budget/projects/:projectId/summary - Lightweight Summary", () => {
    it("returns 200 with lightweight summary metrics when project exists", async () => {
      const mockSummary = {
        currency: "USD",
        totalBudget: 150000,
        totalEstimated: 140000,
        totalActual: 45000,
        totalVariance: 95000,
        variancePercent: 67.86,
        isOverBudget: false,
        percentSpent: "32.1",
        itemCount: 8,
      };
      vi.mocked(BudgetService.getBudgetSummary).mockResolvedValueOnce({
        data: mockSummary,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/budget/projects/${mockProjectId}/summary`,
      });

      expect(response.statusCode).toBe(200);
      const json = response.json();
      expect(json.success).toBe(true);
      expect(json.data.totalBudget).toBe(150000);
      expect(json.data.itemCount).toBe(8);
      expect(BudgetService.getBudgetSummary).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("returns 404 when project is not found", async () => {
      vi.mocked(BudgetService.getBudgetSummary).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/budget/projects/${mockProjectId}/summary`,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error?.code).toBe("NOT_FOUND");
    });

    it("returns 400 when projectId is not a valid UUID", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/budget/projects/not-a-uuid/summary",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("VALIDATION_ERROR");
    });
  });
});
