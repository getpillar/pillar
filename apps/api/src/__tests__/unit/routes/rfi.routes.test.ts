/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { rfiRoutes } from "@/modules/rfis/routes/rfi.routes.js";
import { rfiCycleTimeRoutes } from "@/modules/rfis/routes/rfi-cycle-time.routes.js";
import * as RFIService from "@/modules/rfis/services/rfi.service.js";
import * as RfiRoutingService from "@/modules/rfis/services/rfi-routing.service.js";
import * as RfiCycleTimeService from "@/modules/rfis/services/rfi-cycle-time.service.js";

// Mock RFI Service
vi.mock("@/modules/rfis/services/rfi.service.js", () => ({
  getRFIs: vi.fn(),
  getRFIById: vi.fn(),
  createRFI: vi.fn(),
  updateRFI: vi.fn(),
  submitRFI: vi.fn(),
  respondToRFI: vi.fn(),
  closeRFI: vi.fn(),
  voidRFI: vi.fn(),
  deleteRFI: vi.fn(),
  getOverdueRFIs: vi.fn(),
  getRFIStats: vi.fn(),
  getRFIsByBallInCourt: vi.fn(),
  getRFIResponses: vi.fn(),
  uploadRFIAttachment: vi.fn(),
  createRFIAttachment: vi.fn(),
  getRFIAttachments: vi.fn(),
  getRFIAttachmentFileStream: vi.fn(),
  deleteRFIAttachment: vi.fn(),
}));

// Mock RFI Routing Service
vi.mock("@/modules/rfis/services/rfi-routing.service.js", () => ({
  getRoutingRules: vi.fn(),
  createRoutingRule: vi.fn(),
  deleteRoutingRule: vi.fn(),
  resolveAssignee: vi.fn(),
}));

// Mock RFI Cycle Time Service
vi.mock("@/modules/rfis/services/rfi-cycle-time.service.js", () => ({
  getCycleTimeIntelligence: vi.fn(),
  checkOverdueAndEscalate: vi.fn(),
}));

describe("RFI Routes Unit Test Suite (/api/v1/rfis)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockRfiId = "44444444-4444-4444-4444-444444444444";
  const mockAssigneeId = "55555555-5555-5555-5555-555555555555";
  const mockRuleId = "66666666-6666-6666-6666-666666666666";
  const mockAttachmentId = "77777777-7777-7777-7777-777777777777";

  let app: any;
  let currentRole: Role | undefined;
  let hasTenant: boolean;
  let hasUser: boolean;

  const validCreatePayload = {
    projectId: mockProjectId,
    subject: "Foundation Rebar Clearance",
    question:
      "Request clarification on clearance between footing rebar and formwork.",
    dateRequired: "2026-04-01T12:00:00.000Z",
    priority: "high",
    specSection: "03-3000",
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;
    hasTenant = true;
    hasUser = true;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = hasTenant ? mockTenantId : undefined;
      req.userId = hasUser ? mockUserId : undefined;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    // Register routes under /rfis prefix matching production v1 router
    await app.register(rfiRoutes, { prefix: "/rfis" });
    await app.register(rfiCycleTimeRoutes, { prefix: "/rfis" });
    await app.ready();
  });

  // 1. Project-Scoped & Aggregate Routes

  describe("GET /rfis/projects/:projectId", () => {
    it("returns 200 with paginated RFIs and metadata", async () => {
      const mockResult = {
        data: [
          {
            id: mockRfiId,
            rfiNumber: 101,
            subject: "Foundation Rebar Clearance",
            status: "open",
          },
        ],
        items: [
          {
            id: mockRfiId,
            rfiNumber: 101,
            subject: "Foundation Rebar Clearance",
            status: "open",
          },
        ],
        pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
      };

      vi.mocked(RFIService.getRFIs).mockResolvedValueOnce({
        data: mockResult,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/projects/${mockProjectId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockResult });
      expect(RFIService.getRFIs).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: mockProjectId,
          tenantId: mockTenantId,
        }),
      );
    });

    it("parses and passes query filters and search string", async () => {
      vi.mocked(RFIService.getRFIs).mockResolvedValueOnce({
        data: { items: [], pagination: { total: 0 } },
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/projects/${mockProjectId}?status=open&priority=urgent&search=rebar&page=2&limit=20`,
      });

      expect(response.statusCode).toBe(200);
      expect(RFIService.getRFIs).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: mockProjectId,
          tenantId: mockTenantId,
          status: "open",
          priority: "urgent",
          search: "rebar",
          page: 2,
          limit: 20,
        }),
      );
    });

    it("rejects invalid projectId with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/rfis/projects/non-uuid-project",
      });

      expect(response.statusCode).toBe(400);
      expect(RFIService.getRFIs).not.toHaveBeenCalled();
    });
  });

  describe("GET /rfis/projects/:projectId/stats", () => {
    it("returns 200 with project statistics", async () => {
      const mockStats = {
        total: 10,
        byStatus: { draft: 2, open: 5, answered: 2, closed: 1 },
        byPriority: { normal: 8, urgent: 2 },
        overdue: 1,
        avgResponseDays: 2.5,
      };

      vi.mocked(RFIService.getRFIStats).mockResolvedValueOnce({
        data: mockStats,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/projects/${mockProjectId}/stats`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockStats });
      expect(RFIService.getRFIStats).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("returns 404 when project not found", async () => {
      vi.mocked(RFIService.getRFIStats).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/projects/${mockProjectId}/stats`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("GET /rfis/overdue (Static Route Precedence)", () => {
    it("returns 200 with overdue RFIs across tenant without hitting /:id wildcard", async () => {
      const mockOverdue = [
        { id: mockRfiId, subject: "Overdue Structural Beam", daysOverdue: 4 },
      ];

      vi.mocked(RFIService.getOverdueRFIs).mockResolvedValueOnce({
        data: mockOverdue,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: "/rfis/overdue",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockOverdue });
      expect(RFIService.getOverdueRFIs).toHaveBeenCalledWith(
        mockTenantId,
        mockUserId,
        currentRole,
      );
      expect(RFIService.getRFIById).not.toHaveBeenCalled();
    });
  });

  describe("GET /rfis/ball-in-court/:party", () => {
    it("returns 200 for valid ball-in-court party role", async () => {
      const mockList = [{ id: mockRfiId, ballInCourt: "architect" }];

      vi.mocked(RFIService.getRFIsByBallInCourt).mockResolvedValueOnce({
        data: mockList,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: "/rfis/ball-in-court/architect",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockList });
      expect(RFIService.getRFIsByBallInCourt).toHaveBeenCalledWith(
        "architect",
        mockTenantId,
        mockUserId,
        currentRole,
      );
    });

    it("rejects invalid party with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/rfis/ball-in-court/invalid_role_name",
      });

      expect(response.statusCode).toBe(400);
      expect(RFIService.getRFIsByBallInCourt).not.toHaveBeenCalled();
    });
  });

  // ==========================================
  // 2. Individual RFI Lifecycle Operations
  // ==========================================

  describe("POST /rfis (Create RFI)", () => {
    it("returns 201 Created with valid payload", async () => {
      const mockCreated = {
        id: mockRfiId,
        ...validCreatePayload,
        rfiNumber: 1,
      };

      vi.mocked(RFIService.createRFI).mockResolvedValueOnce({
        data: mockCreated,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: "/rfis",
        payload: validCreatePayload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: mockCreated });
      expect(RFIService.createRFI).toHaveBeenCalledWith(
        expect.objectContaining({
          ...validCreatePayload,
          tenantId: mockTenantId,
          userId: mockUserId,
        }),
      );
    });

    it("returns 404 when project not found", async () => {
      vi.mocked(RFIService.createRFI).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "POST",
        url: "/rfis",
        payload: validCreatePayload,
      });

      expect(response.statusCode).toBe(404);
    });

    it("rejects payload missing required subject with 400 Bad Request", async () => {
      const { subject: _, ...invalidPayload } = validCreatePayload;

      const response = await app.inject({
        method: "POST",
        url: "/rfis",
        payload: invalidPayload,
      });

      expect(response.statusCode).toBe(400);
      expect(RFIService.createRFI).not.toHaveBeenCalled();
    });

    it("rejects unauthorized role (Viewer) with 403 Forbidden", async () => {
      currentRole = Role.Viewer;

      const response = await app.inject({
        method: "POST",
        url: "/rfis",
        payload: validCreatePayload,
      });

      expect(response.statusCode).toBe(403);
      expect(RFIService.createRFI).not.toHaveBeenCalled();
    });
  });

  describe("GET /rfis/:id", () => {
    it("returns 200 with full RFI detail", async () => {
      const mockRfi = { id: mockRfiId, subject: "Foundation Rebar Clearance" };

      vi.mocked(RFIService.getRFIById).mockResolvedValueOnce({
        data: mockRfi,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/${mockRfiId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockRfi });
      expect(RFIService.getRFIById).toHaveBeenCalledWith(
        mockRfiId,
        mockTenantId,
        expect.anything(),
      );
    });

    it("returns 404 when RFI not found", async () => {
      vi.mocked(RFIService.getRFIById).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/${mockRfiId}`,
      });

      expect(response.statusCode).toBe(404);
    });

    it("rejects non-uuid id with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/rfis/not-a-valid-uuid",
      });

      expect(response.statusCode).toBe(400);
      expect(RFIService.getRFIById).not.toHaveBeenCalled();
    });
  });

  describe("GET /rfis/:id/responses", () => {
    it("returns 200 with paginated responses", async () => {
      const mockResponses = [
        {
          id: "resp-1",
          response: "Clearance should be 3 inches",
          isOfficial: true,
        },
      ];

      vi.mocked(RFIService.getRFIResponses).mockResolvedValueOnce({
        data: mockResponses,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/${mockRfiId}/responses?page=1&limit=20`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockResponses });
      expect(RFIService.getRFIResponses).toHaveBeenCalledWith(
        mockRfiId,
        mockTenantId,
        expect.objectContaining({ page: 1, limit: 20 }),
      );
    });

    it("returns 404 when RFI not found", async () => {
      vi.mocked(RFIService.getRFIResponses).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/${mockRfiId}/responses`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("PATCH /rfis/:id", () => {
    it("returns 200 with updated RFI", async () => {
      const updatePayload = {
        priority: "urgent",
        impactNotes: "Potential delay",
      };
      const updatedRfi = { id: mockRfiId, ...updatePayload };

      vi.mocked(RFIService.updateRFI).mockResolvedValueOnce({
        data: updatedRfi,
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/rfis/${mockRfiId}`,
        payload: updatePayload,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: updatedRfi });
      expect(RFIService.updateRFI).toHaveBeenCalledWith(
        mockRfiId,
        mockTenantId,
        mockUserId,
        expect.objectContaining(updatePayload),
      );
    });

    it("returns 400 when RFI is in invalid state for editing", async () => {
      vi.mocked(RFIService.updateRFI).mockResolvedValueOnce({
        error: "INVALID_STATE",
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/rfis/${mockRfiId}`,
        payload: { priority: "urgent" },
      });

      expect(response.statusCode).toBe(400);
    });

    it("rejects unauthorized role (Viewer) with 403 Forbidden", async () => {
      currentRole = Role.Viewer;

      const response = await app.inject({
        method: "PATCH",
        url: `/rfis/${mockRfiId}`,
        payload: { priority: "urgent" },
      });

      expect(response.statusCode).toBe(403);
      expect(RFIService.updateRFI).not.toHaveBeenCalled();
    });
  });

  describe("POST /rfis/:id/submit", () => {
    it("returns 200 with submitted RFI", async () => {
      const submittedRfi = { id: mockRfiId, status: "open" };

      vi.mocked(RFIService.submitRFI).mockResolvedValueOnce({
        data: submittedRfi,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/rfis/${mockRfiId}/submit`,
      });

      expect(response.statusCode).toBe(200);
      expect(RFIService.submitRFI).toHaveBeenCalledWith(
        mockRfiId,
        mockTenantId,
        mockUserId,
      );
    });

    it("returns 400 on INVALID_TRANSITION", async () => {
      vi.mocked(RFIService.submitRFI).mockResolvedValueOnce({
        error: "INVALID_TRANSITION",
        status: "closed",
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/rfis/${mockRfiId}/submit`,
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe("POST /rfis/:id/respond", () => {
    it("returns 201 Created with posted response", async () => {
      const respondPayload = {
        response: "Use Grade 60 rebar with minimum 3-inch cover.",
        isOfficial: true,
      };
      const createdResp = { id: "resp-2", ...respondPayload };

      vi.mocked(RFIService.respondToRFI).mockResolvedValueOnce({
        data: createdResp,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/rfis/${mockRfiId}/respond`,
        payload: respondPayload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: createdResp });
      expect(RFIService.respondToRFI).toHaveBeenCalledWith(
        mockRfiId,
        mockTenantId,
        mockUserId,
        expect.objectContaining(respondPayload),
      );
    });

    it("returns 400 when empty response is submitted", async () => {
      const response = await app.inject({
        method: "POST",
        url: `/rfis/${mockRfiId}/respond`,
        payload: { response: "" },
      });

      expect(response.statusCode).toBe(400);
      expect(RFIService.respondToRFI).not.toHaveBeenCalled();
    });
  });

  describe("POST /rfis/:id/close", () => {
    it("returns 200 with closed RFI for Role.Manager", async () => {
      currentRole = Role.Manager;
      const closedRfi = { id: mockRfiId, status: "closed" };

      vi.mocked(RFIService.closeRFI).mockResolvedValueOnce({
        data: closedRfi,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/rfis/${mockRfiId}/close`,
        payload: { officialAnswer: "Resolved as specified." },
      });

      expect(response.statusCode).toBe(200);
      expect(RFIService.closeRFI).toHaveBeenCalledWith(
        mockRfiId,
        mockTenantId,
        mockUserId,
        "Resolved as specified.",
      );
    });

    it("rejects Role.Member with 403 Forbidden on close", async () => {
      currentRole = Role.Member;

      const response = await app.inject({
        method: "POST",
        url: `/rfis/${mockRfiId}/close`,
        payload: {},
      });

      expect(response.statusCode).toBe(403);
      expect(RFIService.closeRFI).not.toHaveBeenCalled();
    });
  });

  describe("POST /rfis/:id/void", () => {
    it("returns 200 with voided RFI for Role.Admin", async () => {
      currentRole = Role.Admin;
      const voidedRfi = { id: mockRfiId, status: "void" };

      vi.mocked(RFIService.voidRFI).mockResolvedValueOnce({
        data: voidedRfi,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/rfis/${mockRfiId}/void`,
      });

      expect(response.statusCode).toBe(200);
      expect(RFIService.voidRFI).toHaveBeenCalledWith(
        mockRfiId,
        mockTenantId,
        mockUserId,
      );
    });

    it("rejects Role.Member with 403 Forbidden on void", async () => {
      currentRole = Role.Member;

      const response = await app.inject({
        method: "POST",
        url: `/rfis/${mockRfiId}/void`,
      });

      expect(response.statusCode).toBe(403);
      expect(RFIService.voidRFI).not.toHaveBeenCalled();
    });
  });

  describe("DELETE /rfis/:id (Draft Deletion)", () => {
    it("returns 204 No Content for Role.Admin on draft RFI", async () => {
      currentRole = Role.Admin;

      vi.mocked(RFIService.deleteRFI).mockResolvedValueOnce({
        data: { success: true },
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/rfis/${mockRfiId}`,
      });

      expect(response.statusCode).toBe(204);
      expect(RFIService.deleteRFI).toHaveBeenCalledWith(
        mockRfiId,
        mockTenantId,
      );
    });

    it("returns 400 when attempting to delete non-draft RFI", async () => {
      currentRole = Role.Admin;

      vi.mocked(RFIService.deleteRFI).mockResolvedValueOnce({
        error: "INVALID_STATE",
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/rfis/${mockRfiId}`,
      });

      expect(response.statusCode).toBe(400);
    });

    it("rejects Role.Manager with 403 Forbidden (requires Owner or Admin)", async () => {
      currentRole = Role.Manager;

      const response = await app.inject({
        method: "DELETE",
        url: `/rfis/${mockRfiId}`,
      });

      expect(response.statusCode).toBe(403);
      expect(RFIService.deleteRFI).not.toHaveBeenCalled();
    });
  });

  // ==========================================
  // 3. Specification Routing Rules Sub-Routes
  // ==========================================

  describe("Routing Rules (/projects/:projectId/routing-rules & Legacy Alias)", () => {
    it("returns 200 with routing rules list on standard path", async () => {
      const mockRules = [
        { id: mockRuleId, specSection: "03-3000", assigneeId: mockAssigneeId },
      ];

      vi.mocked(RfiRoutingService.getRoutingRules).mockResolvedValueOnce({
        data: mockRules,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/projects/${mockProjectId}/routing-rules`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockRules });
      expect(RfiRoutingService.getRoutingRules).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("returns 200 with routing rules on legacy alias path (/:projectId/rfis/routing-rules)", async () => {
      const mockRules = [{ id: mockRuleId, specSection: "03-3000" }];

      vi.mocked(RfiRoutingService.getRoutingRules).mockResolvedValueOnce({
        data: mockRules,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/${mockProjectId}/rfis/routing-rules`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockRules });
    });

    it("creates routing rule with 201 Created for Role.Manager", async () => {
      currentRole = Role.Manager;
      const rulePayload = {
        specSection: "03-3000",
        assigneeId: mockAssigneeId,
        defaultBallInCourt: "architect",
      };
      const createdRule = {
        id: mockRuleId,
        projectId: mockProjectId,
        ...rulePayload,
      };

      vi.mocked(RfiRoutingService.createRoutingRule).mockResolvedValueOnce({
        data: createdRule,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/rfis/projects/${mockProjectId}/routing-rules`,
        payload: rulePayload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: createdRule });
      expect(RfiRoutingService.createRoutingRule).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          projectId: mockProjectId,
          ...rulePayload,
        }),
      );
    });

    it("returns 400 when assignee does not belong to tenant", async () => {
      currentRole = Role.Admin;

      vi.mocked(RfiRoutingService.createRoutingRule).mockResolvedValueOnce({
        error: "INVALID_ASSIGNEE",
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/rfis/projects/${mockProjectId}/routing-rules`,
        payload: {
          specSection: "03-3000",
          assigneeId: mockAssigneeId,
        },
      });

      expect(response.statusCode).toBe(400);
    });

    it("deletes routing rule with 200 on standard path", async () => {
      currentRole = Role.Admin;

      vi.mocked(RfiRoutingService.deleteRoutingRule).mockResolvedValueOnce({
        data: { success: true },
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/rfis/projects/${mockProjectId}/routing-rules/${mockRuleId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(RfiRoutingService.deleteRoutingRule).toHaveBeenCalledWith(
        mockRuleId,
        mockTenantId,
      );
    });

    it("deletes routing rule with 200 on legacy alias path", async () => {
      currentRole = Role.Admin;

      vi.mocked(RfiRoutingService.deleteRoutingRule).mockResolvedValueOnce({
        data: { success: true },
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/rfis/${mockProjectId}/rfis/routing-rules/${mockRuleId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(RfiRoutingService.deleteRoutingRule).toHaveBeenCalledWith(
        mockRuleId,
        mockTenantId,
      );
    });

    it("rejects Role.Member on routing rule creation with 403 Forbidden", async () => {
      currentRole = Role.Member;

      const response = await app.inject({
        method: "POST",
        url: `/rfis/projects/${mockProjectId}/routing-rules`,
        payload: {
          specSection: "03-3000",
          assigneeId: mockAssigneeId,
        },
      });

      expect(response.statusCode).toBe(403);
      expect(RfiRoutingService.createRoutingRule).not.toHaveBeenCalled();
    });
  });

  // ==========================================
  // 4. Cycle Time Intelligence Routes
  // ==========================================

  describe("Cycle Time Routes (/rfis/cycle-time)", () => {
    it("returns 200 with cycle time intelligence metrics", async () => {
      const mockMetrics = {
        totalRfis: 25,
        avgDaysToRespond: 3.2,
        avgDaysToClose: 5.6,
        healthScore: 88,
      };

      vi.mocked(
        RfiCycleTimeService.getCycleTimeIntelligence,
      ).mockResolvedValueOnce({
        data: mockMetrics,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/rfis/cycle-time?projectId=${mockProjectId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockMetrics });
      expect(RfiCycleTimeService.getCycleTimeIntelligence).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
      );
    });

    it("triggers overdue escalations with 200 for Role.Manager", async () => {
      currentRole = Role.Manager;

      vi.mocked(
        RfiCycleTimeService.checkOverdueAndEscalate,
      ).mockResolvedValueOnce({
        data: { escalatedCount: 3 },
      } as any);

      const response = await app.inject({
        method: "POST",
        url: "/rfis/cycle-time/escalate",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        success: true,
        data: { escalatedCount: 3 },
      });
      expect(RfiCycleTimeService.checkOverdueAndEscalate).toHaveBeenCalledWith(
        mockTenantId,
      );
    });

    it("rejects Role.Member with 403 Forbidden on escalation", async () => {
      currentRole = Role.Member;

      const response = await app.inject({
        method: "POST",
        url: "/rfis/cycle-time/escalate",
      });

      expect(response.statusCode).toBe(403);
      expect(
        RfiCycleTimeService.checkOverdueAndEscalate,
      ).not.toHaveBeenCalled();
    });
  });

  // RFI Attachments

  describe("RFI Attachments", () => {
    const mockAttachment = {
      id: mockAttachmentId,
      rfiId: mockRfiId,
      tenantId: mockTenantId,
      filename: "drawing_v2.pdf",
      fileUrl: `/api/v1/rfis/${mockRfiId}/attachments/${mockAttachmentId}/download`,
      fileSize: 1048576,
      mimeType: "application/pdf",
      description: "Updated foundation drawing",
      uploadedById: mockUserId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      downloadUrl: `/api/v1/rfis/${mockRfiId}/attachments/${mockAttachmentId}/download`,
    };

    describe("POST /rfis/:id/attachments", () => {
      it("creates an attachment via JSON payload and returns 201", async () => {
        vi.mocked(RFIService.createRFIAttachment).mockResolvedValueOnce({
          data: mockAttachment,
        } as any);

        const response = await app.inject({
          method: "POST",
          url: `/rfis/${mockRfiId}/attachments`,
          payload: {
            fileName: "drawing_v2.pdf",
            fileUrl: "rfis/mock-path/drawing_v2.pdf",
            fileSize: 1048576,
            fileType: "application/pdf",
            description: "Updated foundation drawing",
          },
        });

        expect(response.statusCode).toBe(201);
        expect(response.json()).toEqual({
          success: true,
          data: mockAttachment,
        });
        expect(RFIService.createRFIAttachment).toHaveBeenCalledWith(
          expect.objectContaining({
            rfiId: mockRfiId,
            tenantId: mockTenantId,
            userId: mockUserId,
            fileName: "drawing_v2.pdf",
          }),
        );
      });

      it("returns 404 when RFI does not exist", async () => {
        vi.mocked(RFIService.createRFIAttachment).mockResolvedValueOnce({
          error: "NOT_FOUND",
        } as any);

        const response = await app.inject({
          method: "POST",
          url: `/rfis/${mockRfiId}/attachments`,
          payload: {
            fileName: "drawing_v2.pdf",
            fileUrl: "rfis/mock-path/drawing_v2.pdf",
            fileSize: 1048576,
            fileType: "application/pdf",
          },
        });

        expect(response.statusCode).toBe(404);
      });

      it("rejects unauthorized role (Viewer) with 403 Forbidden", async () => {
        currentRole = Role.Viewer;

        const response = await app.inject({
          method: "POST",
          url: `/rfis/${mockRfiId}/attachments`,
          payload: {
            fileName: "drawing_v2.pdf",
            fileUrl: "rfis/mock-path/drawing_v2.pdf",
            fileSize: 1048576,
            fileType: "application/pdf",
          },
        });

        expect(response.statusCode).toBe(403);
        expect(RFIService.createRFIAttachment).not.toHaveBeenCalled();
      });
    });

    describe("GET /rfis/:id/attachments", () => {
      it("returns list of attachments with 200 OK", async () => {
        vi.mocked(RFIService.getRFIAttachments).mockResolvedValueOnce({
          data: [mockAttachment],
        } as any);

        const response = await app.inject({
          method: "GET",
          url: `/rfis/${mockRfiId}/attachments`,
        });

        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({
          success: true,
          data: [mockAttachment],
        });
        expect(RFIService.getRFIAttachments).toHaveBeenCalledWith(
          mockRfiId,
          mockTenantId,
        );
      });

      it("returns 404 when RFI does not exist", async () => {
        vi.mocked(RFIService.getRFIAttachments).mockResolvedValueOnce({
          error: "NOT_FOUND",
        } as any);

        const response = await app.inject({
          method: "GET",
          url: `/rfis/${mockRfiId}/attachments`,
        });

        expect(response.statusCode).toBe(404);
      });
    });

    describe("GET /rfis/:id/attachments/:attachmentId/download", () => {
      it("streams physical file with proper disposition headers", async () => {
        const { Readable } = await import("stream");
        const fakeStream = Readable.from(["file binary content chunk"]);

        vi.mocked(RFIService.getRFIAttachmentFileStream).mockResolvedValueOnce({
          data: {
            stream: fakeStream as any,
            filename: "drawing_v2.pdf",
            mimeType: "application/pdf",
          },
        } as any);

        const response = await app.inject({
          method: "GET",
          url: `/rfis/${mockRfiId}/attachments/${mockAttachmentId}/download`,
        });

        expect(response.statusCode).toBe(200);
        expect(response.headers["content-type"]).toBe("application/pdf");
        expect(response.headers["content-disposition"]).toContain(
          'attachment; filename="drawing_v2.pdf"',
        );
        expect(response.body).toBe("file binary content chunk");
      });

      it("redirects when redirectUrl is provided (e.g., S3 presigned URL)", async () => {
        vi.mocked(RFIService.getRFIAttachmentFileStream).mockResolvedValueOnce({
          data: {
            redirectUrl:
              "https://s3.amazonaws.com/bucket/drawing_v2.pdf?signed=1",
            filename: "drawing_v2.pdf",
            mimeType: "application/pdf",
          },
        } as any);

        const response = await app.inject({
          method: "GET",
          url: `/rfis/${mockRfiId}/attachments/${mockAttachmentId}/download`,
        });

        expect(response.statusCode).toBe(302);
        expect(response.headers.location).toBe(
          "https://s3.amazonaws.com/bucket/drawing_v2.pdf?signed=1",
        );
      });

      it("returns 404 when attachment not found", async () => {
        vi.mocked(RFIService.getRFIAttachmentFileStream).mockResolvedValueOnce({
          error: "NOT_FOUND",
        } as any);

        const response = await app.inject({
          method: "GET",
          url: `/rfis/${mockRfiId}/attachments/${mockAttachmentId}/download`,
        });

        expect(response.statusCode).toBe(404);
      });
    });

    describe("DELETE /rfis/:id/attachments/:attachmentId", () => {
      it("soft-deletes attachment and returns 204 No Content", async () => {
        vi.mocked(RFIService.deleteRFIAttachment).mockResolvedValueOnce({
          data: true,
        } as any);

        const response = await app.inject({
          method: "DELETE",
          url: `/rfis/${mockRfiId}/attachments/${mockAttachmentId}`,
        });

        expect(response.statusCode).toBe(204);
        expect(RFIService.deleteRFIAttachment).toHaveBeenCalledWith({
          rfiId: mockRfiId,
          attachmentId: mockAttachmentId,
          tenantId: mockTenantId,
          userId: mockUserId,
        });
      });

      it("returns 404 when attachment not found", async () => {
        vi.mocked(RFIService.deleteRFIAttachment).mockResolvedValueOnce({
          error: "NOT_FOUND",
        } as any);

        const response = await app.inject({
          method: "DELETE",
          url: `/rfis/${mockRfiId}/attachments/${mockAttachmentId}`,
        });

        expect(response.statusCode).toBe(404);
      });

      it("rejects unauthorized role (Viewer) with 403 Forbidden", async () => {
        currentRole = Role.Viewer;

        const response = await app.inject({
          method: "DELETE",
          url: `/rfis/${mockRfiId}/attachments/${mockAttachmentId}`,
        });

        expect(response.statusCode).toBe(403);
        expect(RFIService.deleteRFIAttachment).not.toHaveBeenCalled();
      });
    });
  });

  // ==========================================
  // 5. Tenant & User Guard Enforcement
  // ==========================================

  describe("Tenant & User Guard Enforcement", () => {
    it("rejects request without tenant context with 400 Bad Request", async () => {
      hasTenant = false;

      const response = await app.inject({
        method: "GET",
        url: `/rfis/projects/${mockProjectId}`,
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            code: "NO_TENANT",
          }),
        }),
      );
      expect(RFIService.getRFIs).not.toHaveBeenCalled();
    });

    it("rejects request without user context with 401 Unauthorized", async () => {
      hasUser = false;

      const response = await app.inject({
        method: "GET",
        url: `/rfis/projects/${mockProjectId}`,
      });

      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            code: "UNAUTHORIZED",
          }),
        }),
      );
      expect(RFIService.getRFIs).not.toHaveBeenCalled();
    });
  });
});
