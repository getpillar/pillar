import EventEmitter from "node:events";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { authConfig, pillarAIConfig } from "@pillar/config";
import { Role } from "@pillar/shared";
import { prisma } from "@pillar/database";
import {
  verifyHS256Jwt,
  signHS256Jwt,
  verifyM2MServiceKey,
  membershipCache,
  getTenantMembershipRole,
  invalidateMembershipCache,
  aiAuthInvalidationSubscriber,
  MEMBERSHIP_INVALIDATE_CHANNEL,
} from "../common/auth.js";
import { redis } from "../common/redis.js";
import { buildApp } from "../server.js";

describe("PillarAI Authentication & Authorization System (Phase 1.1)", () => {
  const secret = authConfig.jwtSecret;
  const tenantId1 = "11111111-1111-1111-1111-111111111111";
  const tenantId2 = "22222222-2222-2222-2222-222222222222";
  const userId = "33333333-3333-3333-3333-333333333333";
  const projectId = "44444444-4444-4444-4444-444444444444";

  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    membershipCache.clear();
    vi.restoreAllMocks();
    vi.spyOn(prisma, "$queryRaw").mockResolvedValue([{ 1: 1 }]);
    vi.spyOn(prisma.pillarAIRunLog, "create").mockResolvedValue({
      id: "mock_run_log_id",
    } as unknown as Awaited<ReturnType<typeof prisma.pillarAIRunLog.create>>);
    vi.spyOn(prisma.documentEmbedding, "deleteMany").mockResolvedValue({
      count: 0,
    } as unknown as Awaited<
      ReturnType<typeof prisma.documentEmbedding.deleteMany>
    >);
    vi.spyOn(prisma.documentEmbedding, "createMany").mockResolvedValue({
      count: 1,
    } as unknown as Awaited<
      ReturnType<typeof prisma.documentEmbedding.createMany>
    >);
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        embedding: { values: new Array(768).fill(0.01) },
      }),
    } as Response);
    app = await buildApp();
  });

  afterEach(async () => {
    await app.close();
  });

  describe("Unit: Pure Cryptographic HS256 JWT Verification", () => {
    it("successfully decodes a valid HS256 token", () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      const decoded = verifyHS256Jwt(token, secret);
      expect(decoded.sub).toBe(userId);
      expect(decoded.tenantId).toBe(tenantId1);
    });

    it("rejects a token with an invalid signature (tampered payload)", () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      const parts = token.split(".");
      // Tamper with payload
      const tamperedPayload = Buffer.from(
        JSON.stringify({ sub: userId, tenantId: tenantId2 }),
      ).toString("base64url");
      const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

      expect(() => verifyHS256Jwt(tamperedToken, secret)).toThrow(
        "Invalid JWT signature",
      );
    });

    it("rejects a token signed with a different secret", () => {
      const token = signHS256Jwt(
        { sub: userId, tenantId: tenantId1 },
        "wrong-secret-key-that-does-not-match-32-chars",
      );

      expect(() => verifyHS256Jwt(token, secret)).toThrow(
        "Invalid JWT signature",
      );
    });

    it("rejects an expired token", () => {
      const expiredToken = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) - 60,
        },
        secret,
      );

      expect(() => verifyHS256Jwt(expiredToken, secret)).toThrow(
        "JWT token has expired",
      );
    });

    it("rejects a malformed token string", () => {
      expect(() => verifyHS256Jwt("not.a.valid.jwt.token", secret)).toThrow();
      expect(() => verifyHS256Jwt("onlytwoparts.here", secret)).toThrow();
    });
  });

  describe("Unit: M2M Service Key Verification", () => {
    it("verifies matching service key", () => {
      expect(verifyM2MServiceKey(pillarAIConfig.serviceKey)).toBe(true);
    });

    it("rejects JWT secret as service key (never treats JWT secret as M2M API key)", () => {
      expect(verifyM2MServiceKey(authConfig.jwtSecret)).toBe(false);
    });

    it("rejects wrong service key", () => {
      expect(verifyM2MServiceKey("invalid-service-key-attempt")).toBe(false);
      expect(verifyM2MServiceKey("")).toBe(false);
    });
  });

  describe("Unit: Membership Cache & DB Lookup", () => {
    it("caches tenant membership role for 15 seconds to avoid DB hammering", async () => {
      const findSpy = vi
        .spyOn(prisma.tenantMembership, "findUnique")
        .mockResolvedValue({ role: "manager" } as unknown as Awaited<
          ReturnType<typeof prisma.tenantMembership.findUnique>
        >);

      const role1 = await getTenantMembershipRole(tenantId1, userId);
      expect(role1).toBe(Role.Manager);
      expect(findSpy).toHaveBeenCalledTimes(1);

      // Second call must hit memory cache
      const role2 = await getTenantMembershipRole(tenantId1, userId);
      expect(role2).toBe(Role.Manager);
      expect(findSpy).toHaveBeenCalledTimes(1);
    });

    it("returns null if user is not a member of the tenant", async () => {
      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue(null);

      const role = await getTenantMembershipRole(tenantId1, userId);
      expect(role).toBeNull();
    });
  });

  describe("Integration: Endpoint Protection & Public Access", () => {
    it("allows GET /health without authentication (public liveness probe)", async () => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValue([{ 1: 1 }]);

      const response = await app.inject({
        method: "GET",
        url: "/health",
      });

      expect(response.statusCode).toBe(200);
      const data = JSON.parse(response.body);
      expect(data.status).toBe("ok");
      expect(data.service).toBe("pillar-ai");
    });

    it("rejects unauthenticated requests to POST /chat with 401 Unauthorized", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/chat",
        payload: {
          tenantId: tenantId1,
          projectId,
          message: "Hello AI",
        },
      });

      expect(response.statusCode).toBe(401);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Unauthorized");
    });

    it("rejects unauthenticated requests to POST /documents/embed with 401 Unauthorized", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        payload: {
          tenantId: tenantId1,
          documentId: "doc_1",
          documentName: "specs.pdf",
          content: "Sample document content",
        },
      });

      expect(response.statusCode).toBe(401);
    });

    it("rejects unauthenticated requests to POST /cards/approve with 401 Unauthorized", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/cards/approve",
        payload: {
          tenantId: tenantId1,
          userId,
          cardId: "card_1",
          decision: "approve",
        },
      });

      expect(response.statusCode).toBe(401);
    });

    it("rejects unauthenticated requests to GET /projects/:projectId/health-assessment with 401 Unauthorized", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/projects/${projectId}/health-assessment?tenantId=${tenantId1}`,
      });

      expect(response.statusCode).toBe(401);
    });
  });

  describe("Integration: M2M Authentication via Service API Key", () => {
    it("authenticates M2M calls with valid x-api-key header and accepts tenant context", async () => {
      // Mock circuit breaker closed or mock response
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId1,
        },
        payload: {
          tenantId: tenantId1,
          documentId: "doc_m2m",
          documentName: "test.pdf",
          content: "Valid M2M embedding ingestion",
        },
      });

      // Should not be 401 or 403
      expect(response.statusCode).not.toBe(401);
      expect(response.statusCode).not.toBe(403);
    });

    it("authenticates M2M calls with Authorization: ApiKey header", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          Authorization: `ApiKey ${pillarAIConfig.serviceKey}`,
          "x-tenant-id": tenantId1,
        },
        payload: {
          tenantId: tenantId1,
          documentId: "doc_m2m_auth_hdr",
          documentName: "test.pdf",
          content: "Valid M2M embedding ingestion",
        },
      });

      expect(response.statusCode).not.toBe(401);
      expect(response.statusCode).not.toBe(403);
    });

    it("rejects invalid x-api-key with 401 Unauthorized", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          "x-api-key": "completely-wrong-api-key",
          "x-tenant-id": tenantId1,
        },
        payload: {
          tenantId: tenantId1,
          documentId: "doc_1",
          documentName: "test.pdf",
          content: "test",
        },
      });

      expect(response.statusCode).toBe(401);
      const data = JSON.parse(response.body);
      expect(data.message).toBe("Invalid API key");
    });

    it("rejects M2M calls attempting to use JWT_SECRET as x-api-key with 401 Unauthorized", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          "x-api-key": authConfig.jwtSecret,
          "x-tenant-id": tenantId1,
        },
        payload: {
          tenantId: tenantId1,
          documentId: "doc_jwt_attempt",
          documentName: "test.pdf",
          content: "test",
        },
      });

      expect(response.statusCode).toBe(401);
      const data = JSON.parse(response.body);
      expect(data.message).toBe("Invalid API key");
    });

    it("rejects M2M calls missing x-tenant-id header with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
        },
        payload: {
          tenantId: tenantId1,
          documentId: "doc_no_tenant_header",
          documentName: "test.pdf",
          content: "test",
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.message).toContain("Missing required x-tenant-id header");
    });

    it("rejects M2M calls with malformed x-tenant-id header with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": "not-a-valid-uuid",
        },
        payload: {
          tenantId: tenantId1,
          documentId: "doc_invalid_uuid",
          documentName: "test.pdf",
          content: "test",
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.message).toContain("Invalid x-tenant-id header format");
    });

    it("rejects M2M calls where body tenantId does not match x-tenant-id header with 403 Forbidden", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId1,
        },
        payload: {
          tenantId: tenantId2, // Mismatched tenant
          documentId: "doc_mismatch",
          documentName: "test.pdf",
          content: "test",
        },
      });

      expect(response.statusCode).toBe(403);
      const data = JSON.parse(response.body);
      expect(data.message).toContain(
        "Request body tenantId does not match authenticated tenant",
      );
    });
  });

  describe("Integration: RBAC Role-Based Access Control for /chat", () => {
    it("allows Owner role to invoke chat", async () => {
      const { llmCircuitBreaker } =
        await import("../common/circuit-breaker.js");
      llmCircuitBreaker.trip("Fast fail for RBAC check");

      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "owner",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          message: "What is the critical path?",
        },
      });

      // Role check must pass: it reached the route handler and returned 503 (circuit open), NOT 401 or 403
      expect(response.statusCode).toBe(503);
      llmCircuitBreaker.reset();
    });

    it("allows Admin role to invoke chat", async () => {
      const { llmCircuitBreaker } =
        await import("../common/circuit-breaker.js");
      llmCircuitBreaker.trip("Fast fail for RBAC check");

      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "admin",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          message: "Show cost variance",
        },
      });

      expect(response.statusCode).toBe(503);
      llmCircuitBreaker.reset();
    });

    it("allows Manager role assigned to project to invoke chat", async () => {
      const { llmCircuitBreaker } =
        await import("../common/circuit-breaker.js");
      llmCircuitBreaker.trip("Fast fail for RBAC check");

      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "manager",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);
      vi.spyOn(prisma.projectMember, "findFirst").mockResolvedValue({
        id: "pm_1",
      } as unknown as Awaited<
        ReturnType<typeof prisma.projectMember.findFirst>
      >);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          message: "Check crew availability",
        },
      });

      expect(response.statusCode).toBe(503);
      llmCircuitBreaker.reset();
    });

    it("allows Manager role who created the project (creator fallback) to invoke chat", async () => {
      const { llmCircuitBreaker } =
        await import("../common/circuit-breaker.js");
      llmCircuitBreaker.trip("Fast fail for RBAC check");

      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "manager",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);
      vi.spyOn(prisma.projectMember, "findFirst").mockResolvedValue(null);
      vi.spyOn(prisma.project, "findFirst").mockResolvedValue({
        id: projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          message: "Review project timeline",
        },
      });

      expect(response.statusCode).toBe(503);
      llmCircuitBreaker.reset();
    });

    it("denies Manager role on an unassigned project from invoking chat with 403 Forbidden", async () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "manager",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);
      vi.spyOn(prisma.projectMember, "findFirst").mockResolvedValue(null);
      vi.spyOn(prisma.project, "findFirst").mockResolvedValue(null);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          message: "Access unassigned project",
        },
      });

      expect(response.statusCode).toBe(403);
      const data = JSON.parse(response.body);
      expect(data.message).toContain("You do not have access to this project");
    });

    it("denies Member role from invoking chat with 403 Forbidden", async () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "member",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          message: "Attempt to call chat",
        },
      });

      expect(response.statusCode).toBe(403);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Forbidden");
      expect(data.message).toContain(
        "AI chat requires owner, admin, or manager role",
      );
    });

    it("denies Viewer role from invoking chat with 403 Forbidden", async () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "viewer",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          message: "Attempt to call chat as viewer",
        },
      });

      expect(response.statusCode).toBe(403);
      const data = JSON.parse(response.body);
      expect(data.message).toContain(
        "AI chat requires owner, admin, or manager role",
      );
    });

    it("denies Client role from invoking chat with 403 Forbidden", async () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "client",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          message: "Attempt to call chat as client",
        },
      });

      expect(response.statusCode).toBe(403);
      const data = JSON.parse(response.body);
      expect(data.message).toContain(
        "AI chat requires owner, admin, or manager role",
      );
    });
  });

  describe("Integration: Multi-Tenant Isolation & Anti-Spoofing", () => {
    it("rejects cross-tenant body impersonation where body.tenantId != token.tenantId", async () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "owner",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);

      // Caller has valid token for tenantId1, but tries to send tenantId2 in body
      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          tenantId: tenantId2,
          projectId,
          message: "Sneak into another tenant's project",
        },
      });

      expect(response.statusCode).toBe(403);
      const data = JSON.parse(response.body);
      expect(data.message).toBe(
        "Request body tenantId does not match authenticated tenant",
      );
    });

    it("rejects token for user who is not a member of the tenant", async () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue(null);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          message: "Hello",
        },
      });

      expect(response.statusCode).toBe(403);
      const data = JSON.parse(response.body);
      expect(data.message).toBe("No access to the requested tenant");
    });

    it("blocks subcontractor portal tokens from AI service", async () => {
      const token = signHS256Jwt(
        { sub: userId, tenantId: tenantId1, type: "subcontractor" },
        secret,
      );

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          message: "Subcontractor trying to call chat",
        },
      });

      expect(response.statusCode).toBe(403);
      const data = JSON.parse(response.body);
      expect(data.message).toContain("Subcontractor tokens are not allowed");
    });

    it("blocks customer portal tokens and non-employee token types from AI service", async () => {
      for (const tokenType of ["customer", "vendor_portal"]) {
        const token = signHS256Jwt(
          { sub: userId, tenantId: tenantId1, type: tokenType },
          secret,
        );

        const response = await app.inject({
          method: "POST",
          url: "/chat",
          headers: { Authorization: `Bearer ${token}` },
          payload: {
            projectId,
            message: "External portal user trying to call chat",
          },
        });

        expect(response.statusCode).toBe(403);
        const data = JSON.parse(response.body);
        expect(data.message).toContain("Portal tokens are not allowed");
      }
    });
  });

  describe("SEC-06: RBAC & Project ACL Enforcement on /documents/embed, /cards/approve, and /projects/:projectId/health-assessment", () => {
    it.each(["viewer", "member", "client"])(
      "denies %s role on POST /documents/embed with 403 Forbidden",
      async (role) => {
        const token = signHS256Jwt(
          {
            sub: userId,
            tenantId: tenantId1,
            exp: Math.floor(Date.now() / 1000) + 900,
          },
          secret,
        );

        vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
          role,
        } as unknown as Awaited<
          ReturnType<typeof prisma.tenantMembership.findUnique>
        >);

        const response = await app.inject({
          method: "POST",
          url: "/documents/embed",
          headers: { Authorization: `Bearer ${token}` },
          payload: {
            projectId,
            documentId: "doc_unauthorized",
            documentName: "specs.pdf",
            content: "Sensitive document text",
          },
        });

        expect(response.statusCode).toBe(403);
      },
    );

    it.each(["viewer", "member", "client"])(
      "denies %s role on POST /cards/approve with 403 Forbidden",
      async (role) => {
        const token = signHS256Jwt(
          {
            sub: userId,
            tenantId: tenantId1,
            exp: Math.floor(Date.now() / 1000) + 900,
          },
          secret,
        );

        vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
          role,
        } as unknown as Awaited<
          ReturnType<typeof prisma.tenantMembership.findUnique>
        >);

        const response = await app.inject({
          method: "POST",
          url: "/cards/approve",
          headers: { Authorization: `Bearer ${token}` },
          payload: {
            cardId: "card_123",
            decision: "approve",
          },
        });

        expect(response.statusCode).toBe(403);
      },
    );

    it.each(["viewer", "member", "client"])(
      "denies %s role on GET and POST /projects/:projectId/health-assessment with 403 Forbidden",
      async (role) => {
        const token = signHS256Jwt(
          {
            sub: userId,
            tenantId: tenantId1,
            exp: Math.floor(Date.now() / 1000) + 900,
          },
          secret,
        );

        vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
          role,
        } as unknown as Awaited<
          ReturnType<typeof prisma.tenantMembership.findUnique>
        >);

        const getRes = await app.inject({
          method: "GET",
          url: `/projects/${projectId}/health-assessment`,
          headers: { Authorization: `Bearer ${token}` },
        });
        expect(getRes.statusCode).toBe(403);

        const postRes = await app.inject({
          method: "POST",
          url: `/projects/${projectId}/health-assessment`,
          headers: { Authorization: `Bearer ${token}` },
          payload: { forceFreshAi: false },
        });
        expect(postRes.statusCode).toBe(403);
      },
    );

    it("denies Manager role on /documents/embed when unassigned to project or omitting projectId", async () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "manager",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);
      vi.spyOn(prisma.projectMember, "findFirst").mockResolvedValue(null);
      vi.spyOn(prisma.project, "findFirst").mockResolvedValue(null);

      const unassignedRes = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          documentId: "doc_unassigned",
          documentName: "plan.pdf",
          content: "Protected plan content",
        },
      });
      expect(unassignedRes.statusCode).toBe(403);
      expect(JSON.parse(unassignedRes.body).message).toContain(
        "You do not have access to this project",
      );

      const missingProjectRes = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          documentId: "doc_no_project",
          documentName: "global.pdf",
          content: "Should require projectId for Manager",
        },
      });
      expect(missingProjectRes.statusCode).toBe(403);
      expect(JSON.parse(missingProjectRes.body).message).toContain(
        "Project ID is required for non-admin document ingestion",
      );
    });

    it("allows Manager assigned to project on POST /documents/embed", async () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "manager",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);
      vi.spyOn(prisma.projectMember, "findFirst").mockResolvedValue({
        id: "pm_mgr_1",
      } as unknown as Awaited<
        ReturnType<typeof prisma.projectMember.findFirst>
      >);

      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          projectId,
          documentId: "doc_mgr_allowed",
          documentName: "spec.pdf",
          content: "Allowed spec chunk content",
        },
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it("denies Manager role on POST /cards/approve for a card in an unassigned project", async () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "manager",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);
      vi.spyOn(prisma.intelligenceCard, "findFirst").mockResolvedValue({
        id: "card_other_project",
        projectId,
      } as unknown as Awaited<
        ReturnType<typeof prisma.intelligenceCard.findFirst>
      >);
      vi.spyOn(prisma.projectMember, "findFirst").mockResolvedValue(null);
      vi.spyOn(prisma.project, "findFirst").mockResolvedValue(null);

      const response = await app.inject({
        method: "POST",
        url: "/cards/approve",
        headers: { Authorization: `Bearer ${token}` },
        payload: {
          cardId: "card_other_project",
          decision: "approve",
        },
      });

      expect(response.statusCode).toBe(403);
      expect(JSON.parse(response.body).message).toContain(
        "You do not have access to this project",
      );
    });

    it("denies Manager role on GET /projects/:projectId/health-assessment for an unassigned project", async () => {
      const token = signHS256Jwt(
        {
          sub: userId,
          tenantId: tenantId1,
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        secret,
      );

      vi.spyOn(prisma.tenantMembership, "findUnique").mockResolvedValue({
        role: "manager",
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findUnique>
      >);
      vi.spyOn(prisma.projectMember, "findFirst").mockResolvedValue(null);
      vi.spyOn(prisma.project, "findFirst").mockResolvedValue(null);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${projectId}/health-assessment`,
        headers: { Authorization: `Bearer ${token}` },
      });

      expect(response.statusCode).toBe(403);
      expect(JSON.parse(response.body).message).toContain(
        "You do not have access to this project",
      );
    });
  });

  describe("Unit: Cross-Pod Redis Membership Cache & Pub/Sub Invalidation (ARCH-01)", () => {
    it("reads/writes membership roles via Redis when connected and deletes/publishes invalidation across pods", async () => {
      const originalStatus = redis.status;
      (redis as unknown as { status: string }).status = "ready";
      const getSpy = vi.spyOn(redis, "get").mockResolvedValueOnce(null);
      const setSpy = vi.spyOn(redis, "set").mockResolvedValue("OK");
      const delSpy = vi.spyOn(redis, "del").mockResolvedValue(2);
      const publishSpy = vi.spyOn(redis, "publish").mockResolvedValue(1);
      const findSpy = vi
        .spyOn(prisma.tenantMembership, "findUnique")
        .mockResolvedValue({ role: "admin" } as unknown as Awaited<
          ReturnType<typeof prisma.tenantMembership.findUnique>
        >);

      try {
        // 1. Cache miss in Redis -> queries DB and writes to Redis
        const role1 = await getTenantMembershipRole(tenantId1, userId);
        expect(role1).toBe(Role.Admin);
        expect(findSpy).toHaveBeenCalledTimes(1);
        expect(setSpy).toHaveBeenCalledWith(
          `ai:membership:${userId}:${tenantId1}`,
          Role.Admin,
          "EX",
          15,
        );

        // 2. Next call hits Redis directly without DB query
        getSpy.mockResolvedValueOnce(Role.Admin);
        const role2 = await getTenantMembershipRole(tenantId1, userId);
        expect(role2).toBe(Role.Admin);
        expect(findSpy).toHaveBeenCalledTimes(1);

        // 3. Invalidate propagates via Redis DEL + Pub/Sub channel
        await invalidateMembershipCache(userId, tenantId1);
        expect(delSpy).toHaveBeenCalledWith(
          `ai:membership:${userId}:${tenantId1}`,
          `auth:membership:${userId}:${tenantId1}`,
        );
        expect(publishSpy).toHaveBeenCalledWith(
          MEMBERSHIP_INVALIDATE_CHANNEL,
          JSON.stringify({ userId, tenantId: tenantId1 }),
        );
      } finally {
        (redis as unknown as { status: string }).status = originalStatus;
      }
    });

    it("evicts local fallback membershipCache immediately when receiving Pub/Sub invalidation event", async () => {
      const mockSub = new EventEmitter() as EventEmitter & {
        subscribe: ReturnType<typeof vi.fn>;
        unsubscribe: ReturnType<typeof vi.fn>;
        quit: ReturnType<typeof vi.fn>;
      };
      mockSub.subscribe = vi.fn().mockResolvedValue(1);
      mockSub.unsubscribe = vi.fn().mockResolvedValue(1);
      mockSub.quit = vi.fn().mockResolvedValue("OK");

      membershipCache.set(`${userId}:${tenantId1}`, Role.Manager);
      expect(membershipCache.get(`${userId}:${tenantId1}`)).toBe(Role.Manager);

      await aiAuthInvalidationSubscriber.start({
        client: mockSub as unknown as Parameters<
          typeof aiAuthInvalidationSubscriber.start
        >[0] extends { client?: infer C }
          ? C
          : never,
        force: true,
      });

      mockSub.emit(
        "message",
        MEMBERSHIP_INVALIDATE_CHANNEL,
        JSON.stringify({ userId, tenantId: tenantId1 }),
      );

      expect(membershipCache.get(`${userId}:${tenantId1}`)).toBeUndefined();
      await aiAuthInvalidationSubscriber.stop();
    });
  });
});
