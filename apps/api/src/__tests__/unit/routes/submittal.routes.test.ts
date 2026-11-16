/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { submittalRoutes } from "@/modules/submittals/routes/submittal.routes.js";
import * as SubmittalService from "@/modules/submittals/services/submittal.service.js";
import * as SubmittalWorkflowService from "@/modules/submittals/services/submittal-workflow.service.js";

// Mock Submittal Service
vi.mock("@/modules/submittals/services/submittal.service.js", () => ({
  getSubmittals: vi.fn(),
  getSubmittalStats: vi.fn(),
  getSubmittalById: vi.fn(),
  createSubmittal: vi.fn(),
  updateSubmittal: vi.fn(),
  deleteSubmittal: vi.fn(),
}));

// Mock Submittal Workflow Service
vi.mock("@/modules/submittals/services/submittal-workflow.service.js", () => ({
  submitSubmittal: vi.fn(),
  takeApprovalAction: vi.fn(),
  createRevision: vi.fn(),
  getSubmittalHistory: vi.fn(),
  addDistribution: vi.fn(),
  removeDistribution: vi.fn(),
}));

describe("Submittal Routes Unit Test Suite (/submittals)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockSubmittalId = "44444444-4444-4444-4444-444444444444";
  const mockStepId = "55555555-5555-5555-5555-555555555555";
  const mockDistId = "66666666-6666-6666-6666-666666666666";

  let app: any;
  let currentRole: Role | undefined;
  let hasTenant: boolean;
  let hasUser: boolean;

  const validCreatePayload = {
    projectId: mockProjectId,
    title: "Structural Steel Shop Drawings",
    description: "Detailed fabrication and connection drawings for Area A",
    type: "shop_drawing",
    priority: "normal",
    specSection: "05-1200",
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

    await app.register(submittalRoutes, { prefix: "/submittals" });
    await app.ready();
  });

  // ==========================================
  // 1. Authentication & Tenant Scoping Guards
  // ==========================================

  describe("Authentication & Tenant Scoping Guards", () => {
    it("returns 400 when tenant context is missing", async () => {
      hasTenant = false;
      const res = await app.inject({
        method: "GET",
        url: `/submittals/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
    });

    it("returns 401 when user context is missing", async () => {
      hasUser = false;
      const res = await app.inject({
        method: "GET",
        url: `/submittals/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe("UNAUTHORIZED");
    });
  });

  // ==========================================
  // 2. GET /submittals/projects/:projectId (List & Pagination)
  // ==========================================

  describe("GET /submittals/projects/:projectId", () => {
    it("returns 200 with list of submittals and pagination headers", async () => {
      const mockResult = {
        data: [
          {
            id: mockSubmittalId,
            submittalNumber: "SUB-001",
            title: "Steel Drawings",
            status: "draft",
            isOverdue: false,
            daysUntilDue: 14,
          },
        ],
        items: [
          {
            id: mockSubmittalId,
            submittalNumber: "SUB-001",
            title: "Steel Drawings",
            status: "draft",
            isOverdue: false,
            daysUntilDue: 14,
          },
        ],
        pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
      };

      vi.mocked(SubmittalService.getSubmittals).mockResolvedValueOnce(
        mockResult as any,
      );

      const res = await app.inject({
        method: "GET",
        url: `/submittals/projects/${mockProjectId}?status=draft&page=1&limit=50`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockResult.data });
      expect(res.headers["x-total-count"]).toBe("1");
      expect(res.headers["x-page"]).toBe("1");
      expect(res.headers["x-limit"]).toBe("50");
      expect(res.headers["x-total-pages"]).toBe("1");
      expect(SubmittalService.getSubmittals).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        expect.objectContaining({
          status: "draft",
          page: 1,
          limit: 50,
        }),
      );
    });

    it("returns 400 Bad Request on invalid project UUID", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/submittals/projects/not-a-valid-uuid",
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 3. GET /submittals/projects/:projectId/stats (Statistics)
  // ==========================================

  describe("GET /submittals/projects/:projectId/stats", () => {
    it("returns 200 with submittal aggregate statistics", async () => {
      const mockStats = {
        totalCount: 15,
        openCount: 5,
        underReviewCount: 3,
        approvedCount: 7,
        rejectedCount: 0,
        overdueCount: 1,
        avgReviewDays: 4.2,
      };

      vi.mocked(SubmittalService.getSubmittalStats).mockResolvedValueOnce({
        data: mockStats,
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/submittals/projects/${mockProjectId}/stats`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockStats });
      expect(SubmittalService.getSubmittalStats).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("returns 404 when project does not exist", async () => {
      vi.mocked(SubmittalService.getSubmittalStats).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/submittals/projects/${mockProjectId}/stats`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });
  });

  // ==========================================
  // 4. GET /submittals/:id (Get Detail)
  // ==========================================

  describe("GET /submittals/:id", () => {
    it("returns 200 with full submittal details", async () => {
      const mockSubmittal = {
        id: mockSubmittalId,
        submittalNumber: "SUB-001",
        title: "Steel Shop Drawings",
        approvalSteps: [],
        attachments: [],
      };

      vi.mocked(SubmittalService.getSubmittalById).mockResolvedValueOnce({
        data: mockSubmittal,
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/submittals/${mockSubmittalId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockSubmittal });
    });

    it("returns 404 when submittal not found", async () => {
      vi.mocked(SubmittalService.getSubmittalById).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/submittals/${mockSubmittalId}`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("returns 400 Bad Request on invalid submittal UUID", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/submittals/invalid-submittal-id",
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 5. POST /submittals (Create Submittal)
  // ==========================================

  describe("POST /submittals", () => {
    it("creates submittal and returns 201 for Member", async () => {
      currentRole = Role.Member;
      const created = {
        id: mockSubmittalId,
        submittalNumber: "SUB-001",
        ...validCreatePayload,
      };

      vi.mocked(SubmittalService.createSubmittal).mockResolvedValueOnce({
        data: created,
      } as any);

      const res = await app.inject({
        method: "POST",
        url: "/submittals",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json()).toEqual({ success: true, data: created });
      expect(SubmittalService.createSubmittal).toHaveBeenCalledWith(
        expect.objectContaining({
          ...validCreatePayload,
          tenantId: mockTenantId,
          userId: mockUserId,
        }),
      );
    });

    it("returns 403 Forbidden for Viewer role", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: "/submittals",
        payload: validCreatePayload,
      });
      expect(res.statusCode).toBe(403);
    });

    it("returns 404 when target project is not found", async () => {
      vi.mocked(SubmittalService.createSubmittal).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: "/submittals",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns 400 Bad Request when required title is missing", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/submittals",
        payload: { projectId: mockProjectId },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 6. PATCH /submittals/:id (Update Submittal)
  // ==========================================

  describe("PATCH /submittals/:id", () => {
    it("updates submittal and returns 200 for Manager", async () => {
      currentRole = Role.Manager;
      const updated = {
        id: mockSubmittalId,
        title: "Updated Steel Drawings",
      };

      vi.mocked(SubmittalService.updateSubmittal).mockResolvedValueOnce({
        data: updated,
      } as any);

      const res = await app.inject({
        method: "PATCH",
        url: `/submittals/${mockSubmittalId}`,
        payload: { title: "Updated Steel Drawings" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: updated });
    });

    it("returns 403 Forbidden for Viewer role", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "PATCH",
        url: `/submittals/${mockSubmittalId}`,
        payload: { title: "Updated Steel Drawings" },
      });
      expect(res.statusCode).toBe(403);
    });

    it("returns 404 when updating non-existent submittal", async () => {
      vi.mocked(SubmittalService.updateSubmittal).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "PATCH",
        url: `/submittals/${mockSubmittalId}`,
        payload: { title: "Updated Steel Drawings" },
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 7. DELETE /submittals/:id (Delete Submittal)
  // ==========================================

  describe("DELETE /submittals/:id", () => {
    it("soft deletes submittal and returns 204 for Admin", async () => {
      vi.mocked(SubmittalService.deleteSubmittal).mockResolvedValueOnce({
        data: true,
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/submittals/${mockSubmittalId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(SubmittalService.deleteSubmittal).toHaveBeenCalledWith(
        mockSubmittalId,
        mockTenantId,
      );
    });

    it("returns 403 Forbidden for Manager role (only Owner/Admin can delete)", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "DELETE",
        url: `/submittals/${mockSubmittalId}`,
      });
      expect(res.statusCode).toBe(403);
    });

    it("returns 404 when deleting non-existent submittal", async () => {
      vi.mocked(SubmittalService.deleteSubmittal).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/submittals/${mockSubmittalId}`,
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 8. Workflow: POST /submittals/:id/submit
  // ==========================================

  describe("POST /submittals/:id/submit", () => {
    it("submits draft submittal and returns 200", async () => {
      const submitted = {
        id: mockSubmittalId,
        status: "submitted",
        ballInCourt: "architect",
      };

      vi.mocked(SubmittalWorkflowService.submitSubmittal).mockResolvedValueOnce(
        {
          data: submitted,
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/submittals/${mockSubmittalId}/submit`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: submitted });
      expect(SubmittalWorkflowService.submitSubmittal).toHaveBeenCalledWith(
        mockSubmittalId,
        mockTenantId,
        mockUserId,
      );
    });

    it("returns 400 Bad Request when already submitted (INVALID_STATE)", async () => {
      vi.mocked(SubmittalWorkflowService.submitSubmittal).mockResolvedValueOnce(
        {
          error: "INVALID_STATE",
          message: "Submittal is already submitted",
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/submittals/${mockSubmittalId}/submit`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("INVALID_STATE");
    });

    it("returns 404 when submittal to submit not found", async () => {
      vi.mocked(SubmittalWorkflowService.submitSubmittal).mockResolvedValueOnce(
        {
          error: "NOT_FOUND",
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/submittals/${mockSubmittalId}/submit`,
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 9. Workflow: POST /submittals/:id/approval-steps/:stepId/action
  // ==========================================

  describe("POST /submittals/:id/approval-steps/:stepId/action", () => {
    it("takes action on approval step and returns 200", async () => {
      const actionResult = {
        id: mockSubmittalId,
        status: "approved",
      };

      vi.mocked(
        SubmittalWorkflowService.takeApprovalAction,
      ).mockResolvedValueOnce({
        data: actionResult,
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/submittals/${mockSubmittalId}/approval-steps/${mockStepId}/action`,
        payload: {
          action: "approve",
          comments: "Approved as specified in Section 05.",
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: actionResult });
      expect(SubmittalWorkflowService.takeApprovalAction).toHaveBeenCalledWith(
        mockSubmittalId,
        mockStepId,
        mockTenantId,
        mockUserId,
        expect.objectContaining({ action: "approve" }),
      );
    });

    it("returns 404 when approval step is not found", async () => {
      vi.mocked(
        SubmittalWorkflowService.takeApprovalAction,
      ).mockResolvedValueOnce({
        error: "STEP_NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/submittals/${mockSubmittalId}/approval-steps/${mockStepId}/action`,
        payload: { action: "approve" },
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns 400 Bad Request when step is not open for action", async () => {
      vi.mocked(
        SubmittalWorkflowService.takeApprovalAction,
      ).mockResolvedValueOnce({
        error: "INVALID_STEP_STATE",
        message: "Step not open for action",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/submittals/${mockSubmittalId}/approval-steps/${mockStepId}/action`,
        payload: { action: "reject" },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("INVALID_STEP_STATE");
    });

    it("returns 400 Bad Request on invalid action enum value", async () => {
      const res = await app.inject({
        method: "POST",
        url: `/submittals/${mockSubmittalId}/approval-steps/${mockStepId}/action`,
        payload: { action: "invalid_action_value" },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 10. Workflow: POST /submittals/:id/revisions
  // ==========================================

  describe("POST /submittals/:id/revisions", () => {
    it("creates revision and returns 201", async () => {
      const revision = {
        id: "77777777-7777-7777-7777-777777777777",
        submittalNumber: "SUB-001.R2",
        revisionNumber: 2,
      };

      vi.mocked(SubmittalWorkflowService.createRevision).mockResolvedValueOnce({
        data: revision,
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/submittals/${mockSubmittalId}/revisions`,
        payload: { notes: "Addressing engineer redlines" },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json()).toEqual({ success: true, data: revision });
      expect(SubmittalWorkflowService.createRevision).toHaveBeenCalledWith(
        mockSubmittalId,
        mockTenantId,
        mockUserId,
        "Addressing engineer redlines",
      );
    });

    it("returns 404 when original submittal not found", async () => {
      vi.mocked(SubmittalWorkflowService.createRevision).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/submittals/${mockSubmittalId}/revisions`,
        payload: {},
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 11. Workflow: GET /submittals/:id/history
  // ==========================================

  describe("GET /submittals/:id/history", () => {
    it("returns 200 with revision history", async () => {
      const history = {
        current: { id: mockSubmittalId },
        revisions: [{ id: "77777777-7777-7777-7777-777777777777" }],
      };

      vi.mocked(
        SubmittalWorkflowService.getSubmittalHistory,
      ).mockResolvedValueOnce({
        data: history,
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/submittals/${mockSubmittalId}/history`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: history });
    });

    it("returns 404 when submittal not found", async () => {
      vi.mocked(
        SubmittalWorkflowService.getSubmittalHistory,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/submittals/${mockSubmittalId}/history`,
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 12. Distribution Endpoints
  // ==========================================

  describe("Distribution Endpoints", () => {
    it("POST /submittals/:id/distribution adds recipient and returns 201", async () => {
      const distEntry = {
        id: mockDistId,
        email: "consultant@example.com",
        role: "consultant",
      };

      vi.mocked(SubmittalWorkflowService.addDistribution).mockResolvedValueOnce(
        {
          data: distEntry,
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/submittals/${mockSubmittalId}/distribution`,
        payload: {
          email: "consultant@example.com",
          role: "consultant",
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json()).toEqual({ success: true, data: distEntry });
    });

    it("DELETE /submittals/distribution/:distId removes recipient and returns 204", async () => {
      vi.mocked(
        SubmittalWorkflowService.removeDistribution,
      ).mockResolvedValueOnce({
        data: true,
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/submittals/distribution/${mockDistId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(SubmittalWorkflowService.removeDistribution).toHaveBeenCalledWith(
        mockDistId,
        mockTenantId,
      );
    });

    it("DELETE /submittals/distribution/:distId returns 403 Forbidden for Member", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "DELETE",
        url: `/submittals/distribution/${mockDistId}`,
      });
      expect(res.statusCode).toBe(403);
    });

    it("DELETE /submittals/distribution/:distId returns 404 when entry not found", async () => {
      vi.mocked(
        SubmittalWorkflowService.removeDistribution,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/submittals/distribution/${mockDistId}`,
      });

      expect(res.statusCode).toBe(404);
    });
  });
});
