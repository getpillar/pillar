/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { clientPortalRoutes } from "@/modules/portals/routes/client-portal.routes.js";
import * as ClientPortalService from "@/modules/portals/services/client-portal.service.js";
import { verifyUserProjectAccess } from "@/plugins/rbac.plugin.js";

vi.mock("@/plugins/rbac.plugin.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/plugins/rbac.plugin.js")>();
  return {
    ...actual,
    verifyUserProjectAccess: vi.fn().mockResolvedValue(true),
    requireProjectAccess:
      () =>
      async (request: any, reply: any): Promise<void> => {
        const projectId = (request.params as Record<string, string>)?.projectId;
        if (projectId) {
          await verifyUserProjectAccess(request, reply, projectId);
        }
      },
  };
});

// Mock ClientPortalService
vi.mock("@/modules/portals/services/client-portal.service.js", () => ({
  enableClientAccess: vi.fn(),
  disableClientAccess: vi.fn(),
  regenerateAccessToken: vi.fn(),
  getProjectOverview: vi.fn(),
  getProjectProgress: vi.fn(),
  getProjectPhotos: vi.fn(),
  getProjectTimeline: vi.fn(),
  getProjectUpdates: vi.fn(),
  getProjectBudget: vi.fn(),
}));

describe("Client Portal Routes — Security, Rate Limiting & OpenAPI Schemas", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockValidHexToken =
    "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(verifyUserProjectAccess).mockResolvedValue(true);
    currentTenantId = undefined;
    currentUserId = undefined;
    currentRole = undefined;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("preHandler", async (request: any) => {
      request.tenantId = currentTenantId;
      request.userId = currentUserId;
      request.userRole = currentRole;
    });

    await app.register(clientPortalRoutes, { prefix: "/api/v1/client" });
    await app.ready();
  });

  const setAuthContext = (
    role: Role = Role.Manager,
    tenantId = mockTenantId,
    userId = mockUserId,
  ) => {
    currentTenantId = tenantId;
    currentUserId = userId;
    currentRole = role;
  };

  describe("POST /api/v1/client/projects/:projectId/enable", () => {
    it("enables client access with 200 OK for authorized manager", async () => {
      setAuthContext(Role.Manager);
      (ClientPortalService.enableClientAccess as any).mockResolvedValue({
        data: {
          clientAccessEnabled: true,
          clientAccessToken: mockValidHexToken,
          portalUrl: `https://example.com/client/${mockValidHexToken}`,
        },
      });

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/client/projects/${mockProjectId}/enable`,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.data.clientAccessEnabled).toBe(true);
      expect(ClientPortalService.enableClientAccess).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("returns 404 when project is not found for tenant", async () => {
      setAuthContext(Role.Manager);
      (ClientPortalService.enableClientAccess as any).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/client/projects/${mockProjectId}/enable`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("forbids viewers from enabling client portal", async () => {
      setAuthContext(Role.Viewer);
      const res = await app.inject({
        method: "POST",
        url: `/api/v1/client/projects/${mockProjectId}/enable`,
      });

      expect(res.statusCode).toBe(403);
    });

    it("forbids unassigned manager from enabling client portal on another project", async () => {
      setAuthContext(Role.Manager);
      vi.mocked(verifyUserProjectAccess).mockImplementationOnce(
        async (_req, reply) => {
          reply.status(403).send({
            success: false,
            error: {
              code: "FORBIDDEN",
              message: "You do not have access to this project",
            },
          });
          return false;
        },
      );

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/client/projects/${mockProjectId}/enable`,
      });

      expect(res.statusCode).toBe(403);
      expect(ClientPortalService.enableClientAccess).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/v1/client/projects/:projectId/disable", () => {
    it("disables client access for Manager and scopes by tenantId", async () => {
      setAuthContext(Role.Manager);
      (ClientPortalService.disableClientAccess as any).mockResolvedValue({
        data: true,
      });

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/client/projects/${mockProjectId}/disable`,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.success).toBe(true);
      expect(json.data.message).toBe("Client access disabled");
      expect(ClientPortalService.disableClientAccess).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("forbids viewers from disabling client portal", async () => {
      setAuthContext(Role.Viewer);
      const res = await app.inject({
        method: "POST",
        url: `/api/v1/client/projects/${mockProjectId}/disable`,
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe("POST /api/v1/client/projects/:projectId/regenerate", () => {
    it("regenerates client access token for Admin", async () => {
      setAuthContext(Role.Admin);
      (ClientPortalService.regenerateAccessToken as any).mockResolvedValue({
        data: {
          clientAccessEnabled: true,
          clientAccessToken: mockValidHexToken,
          accessToken: mockValidHexToken,
          portalUrl: `https://app.pillar.test/client/${mockValidHexToken}`,
        },
      });

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/client/projects/${mockProjectId}/regenerate`,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.data.accessToken).toBe(mockValidHexToken);
      expect(ClientPortalService.regenerateAccessToken).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("returns 404 when project or client access is not enabled", async () => {
      setAuthContext(Role.Admin);
      (ClientPortalService.regenerateAccessToken as any).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/client/projects/${mockProjectId}/regenerate`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("forbids viewers from regenerating access token", async () => {
      setAuthContext(Role.Viewer);
      const res = await app.inject({
        method: "POST",
        url: `/api/v1/client/projects/${mockProjectId}/regenerate`,
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe("GET /api/v1/client/view/:token (Public View)", () => {
    it("returns project overview without requiring Bearer authentication", async () => {
      (ClientPortalService.getProjectOverview as any).mockResolvedValue({
        data: {
          id: mockProjectId,
          name: "Skyline Tower",
          metrics: {
            totalTasks: 10,
            completedTasks: 8,
            progressPercentage: 80,
          },
        },
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/client/view/${mockValidHexToken}`,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.data.name).toBe("Skyline Tower");
      expect(json.data.metrics.progressPercentage).toBe(80);
    });

    it("returns 404 when token is invalid or access link is disabled", async () => {
      (ClientPortalService.getProjectOverview as any).mockResolvedValue({
        error: "INVALID_TOKEN",
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/client/view/${mockValidHexToken}`,
      });

      expect(res.statusCode).toBe(404);
      const json = JSON.parse(res.payload);
      expect(json.error.code).toBe("NOT_FOUND");
    });
  });

  describe("GET /api/v1/client/view/:token/photos", () => {
    it("validates querystring and passes parsed parameters to service", async () => {
      (ClientPortalService.getProjectPhotos as any).mockResolvedValue({
        data: [
          {
            id: "photo-1",
            url: "https://cdn.example.com/photo1.jpg",
            category: "progress",
          },
        ],
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/client/view/${mockValidHexToken}/photos?category=progress&limit=15`,
      });

      expect(res.statusCode).toBe(200);
      expect(ClientPortalService.getProjectPhotos).toHaveBeenCalledWith(
        mockValidHexToken,
        "progress",
        15,
      );
    });
  });

  describe("GET /api/v1/client/view/:token/updates", () => {
    it("validates querystring limit parameter", async () => {
      (ClientPortalService.getProjectUpdates as any).mockResolvedValue({
        data: [],
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/client/view/${mockValidHexToken}/updates?limit=10`,
      });

      expect(res.statusCode).toBe(200);
      expect(ClientPortalService.getProjectUpdates).toHaveBeenCalledWith(
        mockValidHexToken,
        10,
      );
    });
  });

  describe("GET /api/v1/client/view/:token/budget", () => {
    it("returns budget summary", async () => {
      (ClientPortalService.getProjectBudget as any).mockResolvedValue({
        data: {
          totalBudget: 500000,
          percentSpent: 45,
          isOnBudget: true,
          currency: "USD",
        },
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/client/view/${mockValidHexToken}/budget`,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.data.isOnBudget).toBe(true);
    });

    it("returns project progress and milestones for /progress", async () => {
      (ClientPortalService.getProjectProgress as any).mockResolvedValue({
        data: {
          overallProgress: 60,
          totalTasks: 5,
          completedTasks: 3,
          statusBreakdown: { pending: 1, in_progress: 1, completed: 3 },
          milestones: [
            {
              title: "Framing",
              dueDate: "2026-05-01T00:00:00.000Z",
              status: "completed",
              progress: 100,
            },
          ],
        },
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/client/view/${mockValidHexToken}/progress`,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.data.overallProgress).toBe(60);
      expect(json.data.milestones).toHaveLength(1);
      expect(ClientPortalService.getProjectProgress).toHaveBeenCalledWith(
        mockValidHexToken,
      );
    });

    it("returns 404 for /progress when token is invalid or disabled", async () => {
      (ClientPortalService.getProjectProgress as any).mockResolvedValue({
        error: "INVALID_TOKEN",
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/client/view/${mockValidHexToken}/progress`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("returns project timeline for /timeline", async () => {
      (ClientPortalService.getProjectTimeline as any).mockResolvedValue({
        data: [
          {
            id: "task-1",
            title: "Site Preparation",
            status: "completed",
            startDate: "2026-01-10T00:00:00.000Z",
            dueDate: "2026-02-15T00:00:00.000Z",
            progressPercent: 100,
            color: "#10b981",
          },
        ],
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/client/view/${mockValidHexToken}/timeline`,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.data).toHaveLength(1);
      expect(json.data[0].title).toBe("Site Preparation");
      expect(ClientPortalService.getProjectTimeline).toHaveBeenCalledWith(
        mockValidHexToken,
      );
    });

    it("returns 404 for /timeline when token is invalid or disabled", async () => {
      (ClientPortalService.getProjectTimeline as any).mockResolvedValue({
        error: "INVALID_TOKEN",
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/client/view/${mockValidHexToken}/timeline`,
      });

      expect(res.statusCode).toBe(404);
    });
  });
});
