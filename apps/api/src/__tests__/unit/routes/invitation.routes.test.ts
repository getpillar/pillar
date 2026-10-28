import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance, FastifyRequest } from "fastify";
import jwt from "@fastify/jwt";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { invitationRoutes } from "@/modules/invitations/routes/invitation.routes.js";
import * as InvitationService from "@/modules/invitations/services/invitation.service.js";

vi.mock("@/modules/invitations/services/invitation.service.js", () => ({
  getPendingInvitations: vi.fn().mockResolvedValue({
    data: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
  }),
  createInvitation: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-invite-id" } }),
  validateInvitationToken: vi.fn().mockResolvedValue({ data: { valid: true } }),
  acceptInvitation: vi
    .fn()
    .mockResolvedValue({ data: { user: {}, token: "new-token" } }),
  revokeInvitation: vi.fn().mockResolvedValue({ data: true }),
  resendInvitation: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-invite-id" } }),
}));

describe("Invitation Routes — Authentication Guard & Public/Protected Scoping (Point 3.1)", () => {
  let app: FastifyInstance;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockInviteId = "33333333-3333-3333-3333-333333333333";
  const validToken = "sample-secret-token-12345678901234567890123456789012";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentTenantId = undefined;
    currentUserId = undefined;
    currentRole = undefined;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    await app.register(jwt, {
      secret: "test-secret-key-at-least-32-characters-long",
    });

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: FastifyRequest) => {
      req.tenantId = currentTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(invitationRoutes, { prefix: "/invitations" });
    await app.ready();
  });

  const generateAuthToken = (payload: Record<string, unknown> = {}) => {
    return app.jwt.sign({
      sub: mockUserId,
      tenantId: mockTenantId,
      ...payload,
    });
  };

  describe("Public Routes Accessibility", () => {
    it("allows unauthenticated access to GET /invitations/validate/:token", async () => {
      const res = await app.inject({
        method: "GET",
        url: `/invitations/validate/${validToken}`,
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(InvitationService.validateInvitationToken).toHaveBeenCalledWith(
        validToken,
      );
    });

    it("allows unauthenticated access to POST /invitations/accept/:token", async () => {
      const res = await app.inject({
        method: "POST",
        url: `/invitations/accept/${validToken}`,
        payload: {
          name: "New Member",
          password: "SecurePassword123!",
        },
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(InvitationService.acceptInvitation).toHaveBeenCalled();
    });
  });

  describe("Protected Routes Guarding", () => {
    it("rejects unauthenticated GET /invitations with 401 UNAUTHORIZED", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/invitations",
      });

      expect(res.statusCode).toBe(401);
      const json = res.json();
      expect(json.error.code).toBe("UNAUTHORIZED");
      expect(InvitationService.getPendingInvitations).not.toHaveBeenCalled();
    });

    it("rejects external portal tokens with 403 FORBIDDEN", async () => {
      const portalToken = generateAuthToken({ type: "subcontractor" });

      const res = await app.inject({
        method: "GET",
        url: "/invitations",
        headers: {
          authorization: `Bearer ${portalToken}`,
        },
      });

      expect(res.statusCode).toBe(403);
      const json = res.json();
      expect(json.error.code).toBe("FORBIDDEN");
      expect(json.error.message).toContain("Portal tokens are not allowed");
    });

    it("allows authenticated user with valid tenant to GET /invitations", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;
      const token = generateAuthToken();

      const res = await app.inject({
        method: "GET",
        url: "/invitations",
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.pagination).toBeDefined();
      expect(InvitationService.getPendingInvitations).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({ page: 1, limit: 20 }),
      );
    });

    it("parses ?page=2&limit=10 and passes them to getPendingInvitations", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;
      const token = generateAuthToken();

      const res = await app.inject({
        method: "GET",
        url: "/invitations?page=2&limit=10",
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(res.statusCode).toBe(200);
      expect(InvitationService.getPendingInvitations).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({ page: 2, limit: 10 }),
      );
    });

    it("rejects unauthorized roles (Viewer) on POST /invitations with 403", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;
      const token = generateAuthToken();

      const res = await app.inject({
        method: "POST",
        url: "/invitations",
        headers: {
          authorization: `Bearer ${token}`,
        },
        payload: {
          email: "colleague@example.com",
          role: "member",
        },
      });

      expect(res.statusCode).toBe(403);
      expect(InvitationService.createInvitation).not.toHaveBeenCalled();
    });

    it("allows authorized role (Admin) to POST /invitations", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;
      const token = generateAuthToken();

      const res = await app.inject({
        method: "POST",
        url: "/invitations",
        headers: {
          authorization: `Bearer ${token}`,
        },
        payload: {
          email: "colleague@example.com",
          role: "member",
        },
      });

      expect(res.statusCode).toBe(201);
      expect(InvitationService.createInvitation).toHaveBeenCalledWith(
        mockTenantId,
        mockUserId,
        expect.objectContaining({ email: "colleague@example.com" }),
      );
    });

    it("rejects unauthenticated DELETE /invitations/:id with 401 UNAUTHORIZED", async () => {
      const res = await app.inject({
        method: "DELETE",
        url: `/invitations/${mockInviteId}`,
      });

      expect(res.statusCode).toBe(401);
      expect(InvitationService.revokeInvitation).not.toHaveBeenCalled();
    });

    it("rejects unauthenticated POST /invitations/:id/resend with 401 UNAUTHORIZED", async () => {
      const res = await app.inject({
        method: "POST",
        url: `/invitations/${mockInviteId}/resend`,
      });

      expect(res.statusCode).toBe(401);
      expect(InvitationService.resendInvitation).not.toHaveBeenCalled();
    });
  });
});
