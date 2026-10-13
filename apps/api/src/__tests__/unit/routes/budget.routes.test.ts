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
  getBudgetBurndown: vi.fn(),
  createBudgetItem: vi.fn(),
  updateBudgetItem: vi.fn(),
  updateBudgetThreshold: vi.fn(),
  deleteBudgetItem: vi.fn(),
}));

vi.mock("@/modules/budget/services/cost-code.service.js", () => ({
  getCostCodes: vi.fn(),
  createCostCode: vi.fn(),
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
});
