import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance, FastifyRequest } from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { memberRoutes } from "@/modules/invitations/routes/member.routes.js";
import * as InvitationService from "@/modules/invitations/services/invitation.service.js";

vi.mock("@/modules/invitations/services/invitation.service.js", () => ({
  getTenantMembers: vi.fn().mockResolvedValue({
    data: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
  }),
  updateMemberPermissions: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-member-id" } }),
  removeTenantMember: vi.fn().mockResolvedValue({ data: true }),
}));

describe("Member Routes — Pagination & RBAC Guards", () => {
  let app: FastifyInstance;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";

  beforeEach(async () => {
    vi.clearAllMocks();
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

    app.addHook("onRequest", async (req: FastifyRequest) => {
      req.tenantId = currentTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(memberRoutes, { prefix: "/members" });
    await app.ready();
  });

  describe("GET /members", () => {
    it("returns 200 with paginated members for authenticated user", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "GET",
        url: "/members",
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.data).toEqual([]);
      expect(json.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      });
      expect(InvitationService.getTenantMembers).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({ page: 1, limit: 20 }),
      );
    });

    it("parses ?page=3&limit=15 and passes pagination parameters to getTenantMembers", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "GET",
        url: "/members?page=3&limit=15",
      });

      expect(res.statusCode).toBe(200);
      expect(InvitationService.getTenantMembers).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({ page: 3, limit: 15 }),
      );
    });

    it("rejects request missing tenant context with 400 NO_TENANT", async () => {
      currentTenantId = undefined;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "GET",
        url: "/members",
      });

      expect(res.statusCode).toBe(400);
      const json = res.json();
      expect(json.error.code).toBe("NO_TENANT");
      expect(InvitationService.getTenantMembers).not.toHaveBeenCalled();
    });
  });
});
