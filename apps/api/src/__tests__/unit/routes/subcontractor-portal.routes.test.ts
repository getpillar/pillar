/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { errorHandler } from "@/plugins/error.plugin.js";
import { tenantContext } from "@pillar/database";
import {
  subcontractorPortalRoutes,
  portalLoginLimiter,
  portalAccountLockout,
} from "@/modules/subcontractors/routes/subcontractor-portal.routes.js";
import { buildAccountLockoutKey } from "@/common/utils/rate-limiter.util.js";
import * as SubcontractorPortalService from "@/modules/subcontractors/services/subcontractor-portal.service.js";

vi.mock(
  "@/modules/subcontractors/services/subcontractor-portal.service.js",
  () => ({
    loginSubcontractor: vi.fn(),
    verifyActiveSubcontractor: vi.fn(),
    getSubcontractorProfile: vi.fn(),
    getSubcontractorTasks: vi.fn(),
    updateTaskProgress: vi.fn(),
  }),
);

describe("Subcontractor Portal Routes", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const subcontractorId = "22222222-2222-2222-2222-222222222222";
  const jwtSecret = "super-secret-key-at-least-32-characters-long";

  const buildApp = async () => {
    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);

    app.addHook("onRequest", (_request, _reply, done) => {
      tenantContext.run(
        {
          tenantId: undefined,
          userId: undefined,
          telemetry: { queryCount: 0, slowQueries: 0, querySignatures: {} },
        },
        done,
      );
    });

    await app.register(errorHandler);

    await app.register(jwt, {
      secret: jwtSecret,
    });

    await app.register(subcontractorPortalRoutes, {
      prefix: "/subcontractor/portal",
    });
    return app;
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await portalLoginLimiter.reset("127.0.0.1");
    await portalLoginLimiter.reset("192.168.1.100");
    await portalAccountLockout.reset(
      buildAccountLockoutKey("acme@example.com", tenantId),
    );
  });

  describe("POST /subcontractor/portal/auth/login", () => {
    it("returns 200 and token on successful credentials", async () => {
      vi.mocked(
        SubcontractorPortalService.loginSubcontractor,
      ).mockResolvedValue({
        data: {
          subcontractor: {
            id: subcontractorId,
            companyName: "Acme Concrete",
            contactName: "John Doe",
            email: "acme@example.com",
            trade: "CONCRETE",
          } as any,
          token: "jwt-token-xyz",
        },
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/subcontractor/portal/auth/login",
        payload: {
          tenantId,
          email: "acme@example.com",
          accessToken: "valid-portal-token",
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.token).toBe("jwt-token-xyz");
      expect(body.data.subcontractor.id).toBe(subcontractorId);
      expect(body.data.subcontractor.companyName).toBe("Acme Concrete");
    });

    it("returns 401 when credentials are invalid", async () => {
      vi.mocked(
        SubcontractorPortalService.loginSubcontractor,
      ).mockResolvedValue({
        error: "INVALID_CREDENTIALS",
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/subcontractor/portal/auth/login",
        payload: {
          tenantId,
          email: "acme@example.com",
          accessToken: "wrong-token",
        },
      });

      expect(res.statusCode).toBe(401);
      const body = res.json();
      expect(body.success).toBe(false);
      expect(body.error?.code).toBe("INVALID_CREDENTIALS");
    });

    it("returns 400 when required fields are missing", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/subcontractor/portal/auth/login",
        payload: {
          email: "not-an-email",
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it("rate limits after 5 failed attempts from the same IP (returns 429)", async () => {
      vi.mocked(
        SubcontractorPortalService.loginSubcontractor,
      ).mockResolvedValue({
        error: "INVALID_CREDENTIALS",
      });

      const app = await buildApp();

      // Attempts 1 through 5 should fail with 401
      for (let i = 1; i <= 5; i++) {
        const res = await app.inject({
          method: "POST",
          url: "/subcontractor/portal/auth/login",
          remoteAddress: "192.168.1.100",
          payload: {
            tenantId,
            email: "acme@example.com",
            accessToken: `bad-pass-${i}`,
          },
        });
        expect(res.statusCode).toBe(401);
      }

      // 6th attempt should be blocked by rate limiter with 429
      const limitedRes = await app.inject({
        method: "POST",
        url: "/subcontractor/portal/auth/login",
        remoteAddress: "192.168.1.100",
        payload: {
          tenantId,
          email: "acme@example.com",
          accessToken: "bad-pass-6",
        },
      });

      expect(limitedRes.statusCode).toBe(429);
      const body = limitedRes.json();
      expect(body.success).toBe(false);
      expect(body.error?.code).toBe("TOO_MANY_REQUESTS");
      expect(body.error?.message).toContain("Too many login attempts");

      // Verify that loginSubcontractor service was only called 5 times, NOT on the 6th
      expect(
        SubcontractorPortalService.loginSubcontractor,
      ).toHaveBeenCalledTimes(5);
    });

    it("resets rate limit on successful login", async () => {
      vi.mocked(
        SubcontractorPortalService.loginSubcontractor,
      ).mockResolvedValueOnce({
        error: "INVALID_CREDENTIALS",
      });

      const app = await buildApp();

      // 1 failed attempt
      const failRes = await app.inject({
        method: "POST",
        url: "/subcontractor/portal/auth/login",
        remoteAddress: "192.168.1.100",
        payload: {
          tenantId,
          email: "acme@example.com",
          accessToken: "wrong-token",
        },
      });
      expect(failRes.statusCode).toBe(401);

      // Now successful login
      vi.mocked(
        SubcontractorPortalService.loginSubcontractor,
      ).mockResolvedValueOnce({
        data: {
          subcontractor: {
            id: subcontractorId,
            companyName: "Acme Concrete",
            contactName: "John Doe",
            email: "acme@example.com",
            trade: "CONCRETE",
          } as any,
          token: "jwt-token-xyz",
        },
      });

      const successRes = await app.inject({
        method: "POST",
        url: "/subcontractor/portal/auth/login",
        remoteAddress: "192.168.1.100",
        payload: {
          tenantId,
          email: "acme@example.com",
          accessToken: "correct-token",
        },
      });
      expect(successRes.statusCode).toBe(200);

      // Since limiter was reset, 5 more attempts are available
      vi.mocked(
        SubcontractorPortalService.loginSubcontractor,
      ).mockResolvedValue({
        error: "INVALID_CREDENTIALS",
      });

      for (let i = 1; i <= 5; i++) {
        const res = await app.inject({
          method: "POST",
          url: "/subcontractor/portal/auth/login",
          remoteAddress: "192.168.1.100",
          payload: {
            tenantId,
            email: "acme@example.com",
            accessToken: `bad-pass-${i}`,
          },
        });
        expect(res.statusCode).toBe(401);
      }
    });
  });

  describe("Protected routes token verification", () => {
    it("returns 401 when Authorization header is missing", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "GET",
        url: "/subcontractor/portal/profile",
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error?.code).toBe("UNAUTHORIZED");
    });

    it("returns 403 when token type is not 'subcontractor'", async () => {
      const app = await buildApp();
      const invalidToken = app.jwt.sign({
        subcontractorId,
        tenantId,
        type: "customer", // Wrong type
      });

      const res = await app.inject({
        method: "GET",
        url: "/subcontractor/portal/profile",
        headers: {
          authorization: `Bearer ${invalidToken}`,
        },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error?.code).toBe("FORBIDDEN");
    });

    it("allows access with valid subcontractor token and syncs tenantContext ALS store", async () => {
      let alsTenantDuringActiveCheck: string | undefined;
      let alsTenantDuringProfileFetch: string | undefined;

      vi.mocked(
        SubcontractorPortalService.verifyActiveSubcontractor,
      ).mockImplementation(async () => {
        alsTenantDuringActiveCheck = tenantContext.getStore()?.tenantId;
        return true;
      });

      vi.mocked(
        SubcontractorPortalService.getSubcontractorProfile,
      ).mockImplementation(async () => {
        alsTenantDuringProfileFetch = tenantContext.getStore()?.tenantId;
        return {
          data: {
            id: subcontractorId,
            companyName: "Acme Concrete",
          } as any,
        };
      });

      const app = await buildApp();
      const validToken = app.jwt.sign({
        subcontractorId,
        tenantId,
        type: "subcontractor",
      });

      const res = await app.inject({
        method: "GET",
        url: "/subcontractor/portal/profile",
        headers: {
          authorization: `Bearer ${validToken}`,
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.id).toBe(subcontractorId);
      expect(alsTenantDuringActiveCheck).toBe(tenantId);
      expect(alsTenantDuringProfileFetch).toBe(tenantId);
      expect(
        SubcontractorPortalService.verifyActiveSubcontractor,
      ).toHaveBeenCalledWith(subcontractorId, tenantId);
      expect(
        SubcontractorPortalService.getSubcontractorProfile,
      ).toHaveBeenCalledWith(subcontractorId, tenantId);
      expect(tenantContext.getStore()).toBeUndefined();
    });

    it("awaits async JWT verification when jwtVerify resolves asynchronously", async () => {
      vi.mocked(
        SubcontractorPortalService.verifyActiveSubcontractor,
      ).mockResolvedValue(true);
      vi.mocked(
        SubcontractorPortalService.getSubcontractorProfile,
      ).mockResolvedValue({
        data: { id: subcontractorId, companyName: "Async Concrete" } as any,
      });

      const app = await buildApp();
      app.addHook("onRequest", async (request) => {
        (request as any).jwtVerify = async () => ({
          subcontractorId,
          tenantId,
          type: "subcontractor",
        });
      });

      const res = await app.inject({
        method: "GET",
        url: "/subcontractor/portal/profile",
        headers: {
          authorization: "Bearer async-verified-token",
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.companyName).toBe("Async Concrete");
    });

    it("returns 401 and clears tenantContext when subcontractor is inactive or portal access is revoked", async () => {
      let alsTenantOnResponse: string | undefined = "sentinel";

      vi.mocked(
        SubcontractorPortalService.verifyActiveSubcontractor,
      ).mockResolvedValue(false);

      const app = await buildApp();
      app.addHook("onResponse", (_request, _reply, done) => {
        alsTenantOnResponse = tenantContext.getStore()?.tenantId;
        done();
      });

      const validToken = app.jwt.sign({
        subcontractorId,
        tenantId,
        type: "subcontractor",
      });

      const res = await app.inject({
        method: "GET",
        url: "/subcontractor/portal/profile",
        headers: {
          authorization: `Bearer ${validToken}`,
        },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error?.code).toBe("UNAUTHORIZED");
      expect(alsTenantOnResponse).toBeUndefined();
      expect(
        SubcontractorPortalService.getSubcontractorProfile,
      ).not.toHaveBeenCalled();
    });

    it("returns 401 when token payload is missing subcontractorId or has non-UUID tenantId", async () => {
      const app = await buildApp();
      const malformedToken = app.jwt.sign({
        subcontractorId: "",
        tenantId: "not-a-uuid",
        type: "subcontractor",
      });

      const res = await app.inject({
        method: "GET",
        url: "/subcontractor/portal/profile",
        headers: {
          authorization: `Bearer ${malformedToken}`,
        },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error?.code).toBe("UNAUTHORIZED");
      expect(
        SubcontractorPortalService.verifyActiveSubcontractor,
      ).not.toHaveBeenCalled();
    });

    it("returns 401 for malformed or invalid JWT signatures", async () => {
      const app = await buildApp();
      const res = await app.inject({
        method: "GET",
        url: "/subcontractor/portal/profile",
        headers: {
          authorization: "Bearer invalid.jwt.signature",
        },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error?.code).toBe("UNAUTHORIZED");
    });

    it("syncs tenantId into tenantContext during login and clears it on invalid credentials", async () => {
      let alsTenantDuringLogin: string | undefined;
      let alsTenantAfterFailedLogin: string | undefined = "sentinel";

      vi.mocked(
        SubcontractorPortalService.loginSubcontractor,
      ).mockImplementation(async () => {
        alsTenantDuringLogin = tenantContext.getStore()?.tenantId;
        return { error: "INVALID_CREDENTIALS" };
      });

      const app = await buildApp();
      app.addHook("onResponse", (_request, _reply, done) => {
        alsTenantAfterFailedLogin = tenantContext.getStore()?.tenantId;
        done();
      });

      const res = await app.inject({
        method: "POST",
        url: "/subcontractor/portal/auth/login",
        payload: {
          tenantId,
          email: "acme@example.com",
          accessToken: "wrong-token",
        },
      });

      expect(res.statusCode).toBe(401);
      expect(alsTenantDuringLogin).toBe(tenantId);
      expect(alsTenantAfterFailedLogin).toBeUndefined();
    });
  });
});
