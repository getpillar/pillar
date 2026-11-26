/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import fastifyCookie from "@fastify/cookie";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { authRoutes } from "@/modules/auth/routes/auth.routes.js";
import * as AuthService from "@/modules/auth/services/auth.service.js";
import { invitationRoutes } from "@/modules/invitations/routes/invitation.routes.js";
import * as InvitationService from "@/modules/invitations/services/invitation.service.js";
import { authGuardPlugin } from "@/plugins/auth-guard.plugin.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    tenantMembership: {
      findUnique: vi.fn(),
    },
  },
  tenantContext: {
    getStore: vi
      .fn()
      .mockReturnValue({ tenantId: undefined, userId: undefined }),
    enterWith: vi.fn(),
  },
}));

vi.mock("@/modules/auth/services/auth.service.js", () => ({
  registerUser: vi.fn(),
  loginUser: vi.fn(),
  refreshAccessToken: vi.fn(),
  revokeRefreshToken: vi.fn(),
  getUserProfile: vi.fn(),
  createTenantForUser: vi.fn(),
  switchTenant: vi.fn(),
  changePassword: vi.fn(),
}));

vi.mock("@/modules/invitations/services/invitation.service.js", () => ({
  validateInvitationToken: vi.fn(),
  acceptInvitation: vi.fn(),
  getPendingInvitations: vi.fn(),
  createInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
  resendInvitation: vi.fn(),
}));

vi.mock("@/common/redis.js", () => ({
  redis: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
  },
}));

describe("P0-03: Portal Token Isolation & Type-Confusion Prevention", () => {
  const jwtSecret = "super-secret-jwt-signing-key-for-tests-32-chars";
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const employeeUserId = "22222222-2222-2222-2222-222222222222";
  const customerId = "33333333-3333-3333-3333-333333333333";
  const subcontractorId = "44444444-4444-4444-4444-444444444444";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const buildApp = async () => {
    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(fastifyCookie);
    await app.register(jwt, { secret: jwtSecret });

    // Mount Auth routes
    await app.register(authRoutes, { prefix: "/api/v1/auth" });

    // Mount Invitation routes
    await app.register(invitationRoutes, { prefix: "/api/v1/invitations" });

    // Mount a protected internal route scope with authGuardPlugin
    await app.register(async (protectedScope) => {
      await protectedScope.register(authGuardPlugin);
      protectedScope.get("/api/v1/protected-data", async (req) => ({
        status: "ok",
        tenantId: req.tenantId,
      }));
    });

    return app;
  };

  describe("GET /api/v1/auth/me", () => {
    it("rejects subcontractor token with 403 Forbidden", async () => {
      const app = await buildApp();
      const subToken = app.jwt.sign({
        sub: subcontractorId,
        tenantId,
        type: "subcontractor",
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { authorization: `Bearer ${subToken}` },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe(
        "Portal tokens are not allowed on this route",
      );
      expect(AuthService.getUserProfile).not.toHaveBeenCalled();
    });

    it("rejects customer token with 403 Forbidden", async () => {
      const app = await buildApp();
      const customerToken = app.jwt.sign({
        sub: customerId,
        tenantId,
        type: "customer",
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { authorization: `Bearer ${customerToken}` },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe(
        "Portal tokens are not allowed on this route",
      );
      expect(AuthService.getUserProfile).not.toHaveBeenCalled();
    });

    it("rejects non-employee arbitrary token type with 403 Forbidden", async () => {
      const app = await buildApp();
      const alienToken = app.jwt.sign({
        sub: "alien-user-id",
        tenantId,
        type: "vendor",
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { authorization: `Bearer ${alienToken}` },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe(
        "Portal tokens are not allowed on this route",
      );
    });

    it("allows valid employee token with type undefined", async () => {
      const app = await buildApp();
      const employeeToken = app.jwt.sign({
        sub: employeeUserId,
        tenantId,
      });

      vi.mocked(AuthService.getUserProfile).mockResolvedValueOnce({
        data: {
          id: employeeUserId,
          email: "employee@example.com",
          name: "John Doe",
          avatarUrl: null,
          phone: null,
          isActive: true,
          memberships: [
            {
              id: "mem-1",
              userId: employeeUserId,
              tenantId,
              role: "owner" as any,
              permissions: "[]",
              createdAt: new Date(),
              updatedAt: new Date(),
              tenant: {
                id: tenantId,
                name: "Acme Corp",
                slug: "acme-corp",
              } as any,
            },
          ],
        } as any,
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { authorization: `Bearer ${employeeToken}` },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.id).toBe(employeeUserId);
      expect(body.data.email).toBe("employee@example.com");
    });
  });

  describe("POST /api/v1/auth/switch-tenant", () => {
    it("rejects customer portal token with 403 Forbidden", async () => {
      const app = await buildApp();
      const customerToken = app.jwt.sign({
        sub: customerId,
        tenantId,
        type: "customer",
      });

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/auth/switch-tenant",
        headers: { authorization: `Bearer ${customerToken}` },
        payload: { tenantId: "22222222-2222-2222-2222-222222222222" },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe(
        "Portal tokens are not allowed on this route",
      );
      expect(AuthService.switchTenant).not.toHaveBeenCalled();
    });

    it("rejects subcontractor portal token with 403 Forbidden", async () => {
      const app = await buildApp();
      const subToken = app.jwt.sign({
        sub: subcontractorId,
        tenantId,
        type: "subcontractor",
      });

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/auth/switch-tenant",
        headers: { authorization: `Bearer ${subToken}` },
        payload: { tenantId: "22222222-2222-2222-2222-222222222222" },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe(
        "Portal tokens are not allowed on this route",
      );
      expect(AuthService.switchTenant).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/v1/auth/organization", () => {
    it("rejects customer portal token with 403 Forbidden", async () => {
      const app = await buildApp();
      const customerToken = app.jwt.sign({
        sub: customerId,
        tenantId,
        type: "customer",
      });

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/auth/organization",
        headers: { authorization: `Bearer ${customerToken}` },
        payload: { name: "Rogue Portal Org" },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe(
        "Portal tokens are not allowed on this route",
      );
      expect(AuthService.createTenantForUser).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/v1/auth/change-password", () => {
    it("rejects subcontractor portal token with 403 Forbidden", async () => {
      const app = await buildApp();
      const subToken = app.jwt.sign({
        sub: subcontractorId,
        tenantId,
        type: "subcontractor",
      });

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/auth/change-password",
        headers: { authorization: `Bearer ${subToken}` },
        payload: {
          currentPassword: "Password123!",
          newPassword: "NewStrongPassword123!",
        },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe(
        "Portal tokens are not allowed on this route",
      );
      expect(AuthService.changePassword).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/v1/invitations/accept/:token", () => {
    it("does not attach authenticatedUserId when called with customer portal token", async () => {
      const app = await buildApp();
      const customerToken = app.jwt.sign({
        sub: customerId,
        tenantId,
        type: "customer",
      });

      vi.mocked(InvitationService.acceptInvitation).mockResolvedValueOnce({
        data: {
          user: {
            id: employeeUserId,
            email: "accepted@example.com",
            name: "Accepted User",
          },
          tenantId,
          tokens: { accessToken: "tok", refreshToken: "ref", expiresIn: 900 },
        },
      });

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/invitations/accept/valid-invitation-token",
        headers: { authorization: `Bearer ${customerToken}` },
        payload: {
          name: "Accepted User",
          password: "SecurePassword123!",
        },
      });

      expect(res.statusCode).toBe(200);
      // Fourth argument is authenticatedUserId - must be undefined for portal token
      expect(InvitationService.acceptInvitation).toHaveBeenCalledWith(
        "valid-invitation-token",
        expect.any(Object),
        expect.any(Function),
        undefined,
      );
    });

    it("attaches authenticatedUserId when called with legitimate employee token", async () => {
      const app = await buildApp();
      const employeeToken = app.jwt.sign({
        sub: employeeUserId,
        tenantId,
      });

      vi.mocked(InvitationService.acceptInvitation).mockResolvedValueOnce({
        data: {
          user: {
            id: employeeUserId,
            email: "accepted@example.com",
            name: "Accepted User",
          },
          tenantId,
          tokens: { accessToken: "tok", refreshToken: "ref", expiresIn: 900 },
        },
      });

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/invitations/accept/valid-invitation-token",
        headers: { authorization: `Bearer ${employeeToken}` },
        payload: {},
      });

      expect(res.statusCode).toBe(200);
      expect(InvitationService.acceptInvitation).toHaveBeenCalledWith(
        "valid-invitation-token",
        expect.any(Object),
        expect.any(Function),
        employeeUserId,
      );
    });
  });

  describe("authGuardPlugin protected scope", () => {
    it("rejects customer portal token with 403 Forbidden", async () => {
      const app = await buildApp();
      const customerToken = app.jwt.sign({
        sub: customerId,
        tenantId,
        type: "customer",
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/protected-data",
        headers: { authorization: `Bearer ${customerToken}` },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe(
        "Portal tokens are not allowed on this route",
      );
    });

    it("rejects subcontractor portal token with 403 Forbidden", async () => {
      const app = await buildApp();
      const subToken = app.jwt.sign({
        sub: subcontractorId,
        tenantId,
        type: "subcontractor",
      });

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/protected-data",
        headers: { authorization: `Bearer ${subToken}` },
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe(
        "Portal tokens are not allowed on this route",
      );
    });
  });
});
