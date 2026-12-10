/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { expenseRoutes } from "@/modules/budget/routes/expense.routes.js";
import * as ExpenseService from "@/modules/budget/services/expense.service.js";

vi.mock("@/modules/budget/services/expense.service.js", () => ({
  getExpenses: vi.fn(),
  getExpenseById: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
  transitionExpenseStatus: vi.fn(),
  approveExpense: vi.fn(),
  rejectExpense: vi.fn(),
}));

describe("Expense Routes - Query & Body Zod Validation", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockExpenseId = "44444444-4444-4444-4444-444444444444";

  let app: any;
  let currentRole: Role | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;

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
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(expenseRoutes, { prefix: "/expenses" });
    await app.ready();
  });

  describe("GET /expenses (Querystring Pagination & Filters)", () => {
    it("uses default pagination (page=1, limit=20) and forwards to ExpenseService", async () => {
      vi.mocked(ExpenseService.getExpenses).mockResolvedValueOnce({
        data: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
      } as any);

      const response = await app.inject({
        method: "GET",
        url: "/expenses",
      });

      expect(response.statusCode).toBe(200);
      expect(ExpenseService.getExpenses).toHaveBeenCalledWith(
        undefined,
        mockTenantId,
        expect.objectContaining({
          page: 1,
          limit: 20,
        }),
      );
    });

    it("parses valid query parameters including coerced page, limit, and filters", async () => {
      vi.mocked(ExpenseService.getExpenses).mockResolvedValueOnce({
        data: [{ id: mockExpenseId, amount: 250 }],
        pagination: { page: 2, limit: 50, total: 100, totalPages: 2 },
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/expenses?projectId=${mockProjectId}&category=materials&status=pending&page=2&limit=50`,
      });

      expect(response.statusCode).toBe(200);
      expect(ExpenseService.getExpenses).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        expect.objectContaining({
          projectId: mockProjectId,
          category: "materials",
          status: "pending",
          page: 2,
          limit: 50,
        }),
      );
    });

    it("returns 400 when invalid query parameters are supplied (e.g. limit > 100 or non-uuid projectId)", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/expenses?limit=500",
      });

      expect(response.statusCode).toBe(400);
      const json = response.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("VALIDATION_ERROR");
      expect(ExpenseService.getExpenses).not.toHaveBeenCalled();
    });
  });

  describe("GET /expenses/projects/:projectId (Project Querystring Pagination)", () => {
    it("parses projectId param and valid query pagination", async () => {
      vi.mocked(ExpenseService.getExpenses).mockResolvedValueOnce({
        data: [],
        pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/expenses/projects/${mockProjectId}?page=1&limit=10&category=equipment`,
      });

      expect(response.statusCode).toBe(200);
      expect(ExpenseService.getExpenses).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        expect.objectContaining({
          category: "equipment",
          page: 1,
          limit: 10,
        }),
      );
    });

    it("returns 400 when invalid projectId format is passed in URL params", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/expenses/projects/invalid-uuid",
      });

      expect(response.statusCode).toBe(400);
      expect(ExpenseService.getExpenses).not.toHaveBeenCalled();
    });
  });

  describe("POST /expenses (Declarative Body Validation)", () => {
    const validExpenseBody = {
      projectId: mockProjectId,
      amount: 450.5,
      description: "Lumber order",
      category: "materials",
      expenseDate: "2026-10-12T10:00:00.000Z",
    };

    it("validates request body via schema.body and delegates to service", async () => {
      vi.mocked(ExpenseService.createExpense).mockResolvedValueOnce({
        data: { id: mockExpenseId, ...validExpenseBody } as any,
      });

      const response = await app.inject({
        method: "POST",
        url: "/expenses",
        payload: validExpenseBody,
      });

      expect(response.statusCode).toBe(201);
      const json = response.json();
      expect(json.success).toBe(true);
      expect(ExpenseService.createExpense).toHaveBeenCalledWith(
        expect.objectContaining({
          ...validExpenseBody,
          tenantId: mockTenantId,
          userId: mockUserId,
        }),
      );
    });

    it("returns 400 when required fields are missing", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/expenses",
        payload: {
          projectId: mockProjectId,
          // missing amount, description, category, expenseDate
        },
      });

      expect(response.statusCode).toBe(400);
      const json = response.json();
      expect(json.error.code).toBe("VALIDATION_ERROR");
      expect(ExpenseService.createExpense).not.toHaveBeenCalled();
    });

    it("returns 400 when amount is zero or negative", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/expenses",
        payload: {
          ...validExpenseBody,
          amount: -50,
        },
      });

      expect(response.statusCode).toBe(400);
      expect(ExpenseService.createExpense).not.toHaveBeenCalled();
    });

    it("returns 400 when category is not an allowed enum value", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/expenses",
        payload: {
          ...validExpenseBody,
          category: "invalid_category",
        },
      });

      expect(response.statusCode).toBe(400);
      expect(ExpenseService.createExpense).not.toHaveBeenCalled();
    });
  });

  describe("PATCH /expenses/:id (Declarative Body Validation)", () => {
    it("validates partial update body via schema.body and delegates to service", async () => {
      vi.mocked(ExpenseService.updateExpense).mockResolvedValueOnce({
        data: { id: mockExpenseId, amount: 600 } as any,
      });

      const response = await app.inject({
        method: "PATCH",
        url: `/expenses/${mockExpenseId}`,
        payload: {
          amount: 600,
          vendor: "Acme Supplies",
        },
      });

      expect(response.statusCode).toBe(200);
      expect(ExpenseService.updateExpense).toHaveBeenCalledWith(
        mockExpenseId,
        mockTenantId,
        expect.objectContaining({
          amount: 600,
          vendor: "Acme Supplies",
        }),
      );
    });

    it("returns 400 when invalid property types or values are provided in patch body", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: `/expenses/${mockExpenseId}`,
        payload: {
          amount: -10, // must be positive
        },
      });

      expect(response.statusCode).toBe(400);
      expect(ExpenseService.updateExpense).not.toHaveBeenCalled();
    });
  });

  describe("POST /expenses/:id/status (Declarative Body Validation)", () => {
    it("validates transition status body via schema.body and delegates to service", async () => {
      vi.mocked(ExpenseService.transitionExpenseStatus).mockResolvedValueOnce({
        data: { id: mockExpenseId, status: "approved" } as any,
      });

      const response = await app.inject({
        method: "POST",
        url: `/expenses/${mockExpenseId}/status`,
        payload: {
          status: "approved",
        },
      });

      expect(response.statusCode).toBe(200);
      expect(ExpenseService.transitionExpenseStatus).toHaveBeenCalledWith(
        mockExpenseId,
        mockTenantId,
        "approved",
        mockUserId,
        "admin",
      );
    });

    it("returns 400 when invalid status enum is passed", async () => {
      const response = await app.inject({
        method: "POST",
        url: `/expenses/${mockExpenseId}/status`,
        payload: {
          status: "unknown_status",
        },
      });

      expect(response.statusCode).toBe(400);
      expect(ExpenseService.transitionExpenseStatus).not.toHaveBeenCalled();
    });
  });

  describe("Path Parameter Validation on Expense Routes", () => {
    it("returns 400 when invalid id is passed to GET /expenses/:id", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/expenses/invalid-uuid",
      });

      expect(response.statusCode).toBe(400);
      expect(ExpenseService.getExpenseById).not.toHaveBeenCalled();
    });

    it("returns 400 when invalid id is passed to PATCH /expenses/:id", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: "/expenses/invalid-uuid",
        payload: { amount: 50 },
      });

      expect(response.statusCode).toBe(400);
      expect(ExpenseService.updateExpense).not.toHaveBeenCalled();
    });

    it("returns 400 when invalid id is passed to DELETE /expenses/:id", async () => {
      const response = await app.inject({
        method: "DELETE",
        url: "/expenses/invalid-uuid",
      });

      expect(response.statusCode).toBe(400);
      expect(ExpenseService.deleteExpense).not.toHaveBeenCalled();
    });

    it("returns 400 when invalid id is passed to POST /expenses/:id/approve", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/expenses/invalid-uuid/approve",
      });

      expect(response.statusCode).toBe(400);
      expect(ExpenseService.approveExpense).not.toHaveBeenCalled();
    });

    it("returns 400 when invalid id is passed to POST /expenses/:id/reject", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/expenses/invalid-uuid/reject",
      });

      expect(response.statusCode).toBe(400);
      expect(ExpenseService.rejectExpense).not.toHaveBeenCalled();
    });
  });
});
