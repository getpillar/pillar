/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { lienWaiverRoutes } from "@/modules/finance/routes/lien-waiver.routes.js";
import * as LienWaiverService from "@/modules/finance/services/lien-waiver.service.js";

// Mock LienWaiverService
vi.mock("@/modules/finance/services/lien-waiver.service.js", () => ({
  getProjectLienWaivers: vi.fn(),
  getLienWaiverById: vi.fn(),
  createLienWaiver: vi.fn(),
  requestLienWaiverSignature: vi.fn(),
  signLienWaiver: vi.fn(),
  convertLienWaiverToUnconditional: vi.fn(),
  rejectLienWaiver: vi.fn(),
  deleteLienWaiver: vi.fn(),
}));

describe("Lien Waiver Routes — Tenant Guard, Auth, RBAC & CRUD", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockWaiverId = "33333333-4444-5555-6666-777777777777";
  const mockVendorId = "44444444-5555-6666-7777-888888888888";

  const validCreatePayload = {
    type: "CONDITIONAL",
    amount: 15000,
    vendorId: mockVendorId,
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    currentTenantId = undefined;
    currentUserId = undefined;
    currentRole = undefined;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    app.decorate("requireIdempotency", async () => {});
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = currentTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(lienWaiverRoutes, { prefix: "/finance" });
    await app.ready();
  });

  // 1. GET /finance/projects/:projectId/lien-waivers
  describe("GET /finance/projects/:projectId/lien-waivers", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/finance/projects/${mockProjectId}/lien-waivers`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(LienWaiverService.getProjectLienWaivers).not.toHaveBeenCalled();
    });

    it("rejects invalid projectId format (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/finance/projects/not-a-uuid/lien-waivers",
      });

      expect(res.statusCode).toBe(400);
      expect(LienWaiverService.getProjectLienWaivers).not.toHaveBeenCalled();
    });

    it("returns list of lien waivers for project", async () => {
      currentTenantId = mockTenantId;
      const mockWaivers = [
        {
          id: mockWaiverId,
          projectId: mockProjectId,
          ...validCreatePayload,
          status: "DRAFT",
        },
      ];
      vi.mocked(LienWaiverService.getProjectLienWaivers).mockResolvedValueOnce({
        data: mockWaivers as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/finance/projects/${mockProjectId}/lien-waivers?page=1&limit=20&status=DRAFT`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockWaivers);
      expect(LienWaiverService.getProjectLienWaivers).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        expect.objectContaining({ status: "DRAFT", page: 1, limit: 20 }),
      );
    });
  });

  // 2. GET /finance/lien-waivers/:id
  describe("GET /finance/lien-waivers/:id", () => {
    it("rejects invalid id format (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/finance/lien-waivers/not-a-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(LienWaiverService.getLienWaiverById).not.toHaveBeenCalled();
    });

    it("returns 404 when lien waiver not found", async () => {
      currentTenantId = mockTenantId;
      vi.mocked(LienWaiverService.getLienWaiverById).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/finance/lien-waivers/${mockWaiverId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns lien waiver by id when found", async () => {
      currentTenantId = mockTenantId;
      const mockWaiver = {
        id: mockWaiverId,
        projectId: mockProjectId,
        ...validCreatePayload,
        status: "DRAFT",
      };
      vi.mocked(LienWaiverService.getLienWaiverById).mockResolvedValueOnce({
        data: mockWaiver as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/finance/lien-waivers/${mockWaiverId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockWaiver);
      expect(LienWaiverService.getLienWaiverById).toHaveBeenCalledWith(
        mockWaiverId,
        mockTenantId,
      );
    });
  });

  // 3. POST /finance/projects/:projectId/lien-waivers
  describe("POST /finance/projects/:projectId/lien-waivers", () => {
    it("rejects unauthenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "POST",
        url: `/finance/projects/${mockProjectId}/lien-waivers`,
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(401);
      expect(LienWaiverService.createLienWaiver).not.toHaveBeenCalled();
    });

    it("rejects Member role (403 FORBIDDEN, requires Owner, Admin, Manager)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/finance/projects/${mockProjectId}/lien-waivers`,
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(403);
      expect(LienWaiverService.createLienWaiver).not.toHaveBeenCalled();
    });

    it("rejects invalid payload (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const res = await app.inject({
        method: "POST",
        url: `/finance/projects/${mockProjectId}/lien-waivers`,
        payload: { amount: -100 },
      });

      expect(res.statusCode).toBe(400);
      expect(LienWaiverService.createLienWaiver).not.toHaveBeenCalled();
    });

    it("returns 404 when project not found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      vi.mocked(LienWaiverService.createLienWaiver).mockResolvedValueOnce({
        error: "PROJECT_NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/finance/projects/${mockProjectId}/lien-waivers`,
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("creates lien waiver and returns 202 ACCEPTED with DRAFT_PENDING status", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const mockCreated = {
        id: mockWaiverId,
        projectId: mockProjectId,
        ...validCreatePayload,
      };
      vi.mocked(LienWaiverService.createLienWaiver).mockResolvedValueOnce({
        data: mockCreated as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/finance/projects/${mockProjectId}/lien-waivers`,
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(202);
      expect(res.json().data).toEqual(
        expect.objectContaining({
          id: mockWaiverId,
          status: "DRAFT_PENDING",
        }),
      );
      expect(LienWaiverService.createLienWaiver).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: mockProjectId,
          tenantId: mockTenantId,
          userId: mockUserId,
          amount: 15000,
        }),
      );
    });
  });

  // 4. POST /finance/lien-waivers/:id/request-signature
  describe("POST /finance/lien-waivers/:id/request-signature", () => {
    it("rejects Member role (403 FORBIDDEN, requires Owner, Admin, Manager)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/request-signature`,
      });

      expect(res.statusCode).toBe(403);
      expect(
        LienWaiverService.requestLienWaiverSignature,
      ).not.toHaveBeenCalled();
    });

    it("returns 404 when lien waiver not found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(
        LienWaiverService.requestLienWaiverSignature,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/request-signature`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("returns 400 when waiver is already signed", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      vi.mocked(
        LienWaiverService.requestLienWaiverSignature,
      ).mockResolvedValueOnce({
        error: "ALREADY_SIGNED",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/request-signature`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("ALREADY_SIGNED");
    });

    it("requests signature successfully for Manager/Admin", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const mockUpdated = { id: mockWaiverId, status: "PENDING_SIGNATURE" };
      vi.mocked(
        LienWaiverService.requestLienWaiverSignature,
      ).mockResolvedValueOnce({
        data: mockUpdated as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/request-signature`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockUpdated);
      expect(LienWaiverService.requestLienWaiverSignature).toHaveBeenCalledWith(
        mockWaiverId,
        mockTenantId,
        mockUserId,
      );
    });
  });

  // 5. POST /finance/lien-waivers/:id/sign
  describe("POST /finance/lien-waivers/:id/sign", () => {
    it("rejects Viewer role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/sign`,
        payload: { signerName: "Jane Doe" },
      });

      expect(res.statusCode).toBe(403);
      expect(LienWaiverService.signLienWaiver).not.toHaveBeenCalled();
    });

    it("rejects invalid payload without signerName (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/sign`,
        payload: { signerName: "" },
      });

      expect(res.statusCode).toBe(400);
      expect(LienWaiverService.signLienWaiver).not.toHaveBeenCalled();
    });

    it("signs lien waiver successfully for authorized Member", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const mockSigned = {
        id: mockWaiverId,
        status: "SIGNED",
        signerName: "Jane Doe",
      };
      vi.mocked(LienWaiverService.signLienWaiver).mockResolvedValueOnce({
        data: mockSigned as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/sign`,
        payload: { signerName: "Jane Doe", signerTitle: "CFO" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockSigned);
      expect(LienWaiverService.signLienWaiver).toHaveBeenCalledWith(
        mockWaiverId,
        mockTenantId,
        mockUserId,
        expect.objectContaining({ signerName: "Jane Doe", signerTitle: "CFO" }),
      );
    });
  });

  // 6. POST /finance/lien-waivers/:id/convert-to-unconditional
  describe("POST /finance/lien-waivers/:id/convert-to-unconditional", () => {
    it("rejects Member role (403 FORBIDDEN, requires Owner, Admin, Manager)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/convert-to-unconditional`,
      });

      expect(res.statusCode).toBe(403);
      expect(
        LienWaiverService.convertLienWaiverToUnconditional,
      ).not.toHaveBeenCalled();
    });

    it("returns 400 when waiver is already unconditional", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      vi.mocked(
        LienWaiverService.convertLienWaiverToUnconditional,
      ).mockResolvedValueOnce({
        error: "ALREADY_UNCONDITIONAL",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/convert-to-unconditional`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("ALREADY_UNCONDITIONAL");
    });

    it("converts conditional waiver to unconditional successfully", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const mockConverted = { id: mockWaiverId, type: "UNCONDITIONAL" };
      vi.mocked(
        LienWaiverService.convertLienWaiverToUnconditional,
      ).mockResolvedValueOnce({
        data: mockConverted as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/convert-to-unconditional`,
        payload: { notes: "Payment cleared bank" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockConverted);
      expect(
        LienWaiverService.convertLienWaiverToUnconditional,
      ).toHaveBeenCalledWith(mockWaiverId, mockTenantId, mockUserId, {
        notes: "Payment cleared bank",
      });
    });
  });

  // 7. POST /finance/lien-waivers/:id/reject
  describe("POST /finance/lien-waivers/:id/reject", () => {
    it("rejects Viewer role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/reject`,
        payload: { reason: "Incorrect invoice amount" },
      });

      expect(res.statusCode).toBe(403);
      expect(LienWaiverService.rejectLienWaiver).not.toHaveBeenCalled();
    });

    it("rejects invalid payload without reason (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/reject`,
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      expect(LienWaiverService.rejectLienWaiver).not.toHaveBeenCalled();
    });

    it("rejects waiver with reason successfully", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const mockRejected = { id: mockWaiverId, status: "REJECTED" };
      vi.mocked(LienWaiverService.rejectLienWaiver).mockResolvedValueOnce({
        data: mockRejected as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/finance/lien-waivers/${mockWaiverId}/reject`,
        payload: { reason: "Incorrect billing period" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockRejected);
      expect(LienWaiverService.rejectLienWaiver).toHaveBeenCalledWith(
        mockWaiverId,
        mockTenantId,
        mockUserId,
        { reason: "Incorrect billing period" },
      );
    });
  });

  // 8. DELETE /finance/lien-waivers/:id
  describe("DELETE /finance/lien-waivers/:id", () => {
    it("rejects unauthenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "DELETE",
        url: `/finance/lien-waivers/${mockWaiverId}`,
      });

      expect(res.statusCode).toBe(401);
      expect(LienWaiverService.deleteLienWaiver).not.toHaveBeenCalled();
    });

    it("rejects Member role (403 FORBIDDEN, requires Owner, Admin)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "DELETE",
        url: `/finance/lien-waivers/${mockWaiverId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(LienWaiverService.deleteLienWaiver).not.toHaveBeenCalled();
    });

    it("rejects Manager role (403 FORBIDDEN, financial records restricted to Owner/Admin)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const res = await app.inject({
        method: "DELETE",
        url: `/finance/lien-waivers/${mockWaiverId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(LienWaiverService.deleteLienWaiver).not.toHaveBeenCalled();
    });

    it("returns 404 when waiver does not exist", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(LienWaiverService.deleteLienWaiver).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/finance/lien-waivers/${mockWaiverId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("deletes lien waiver for Admin role (204 NO_CONTENT)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(LienWaiverService.deleteLienWaiver).mockResolvedValueOnce({
        success: true,
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/finance/lien-waivers/${mockWaiverId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(LienWaiverService.deleteLienWaiver).toHaveBeenCalledWith(
        mockWaiverId,
        mockTenantId,
      );
    });

    it("deletes lien waiver for Owner role (204 NO_CONTENT)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Owner;

      vi.mocked(LienWaiverService.deleteLienWaiver).mockResolvedValueOnce({
        success: true,
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/finance/lien-waivers/${mockWaiverId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(LienWaiverService.deleteLienWaiver).toHaveBeenCalledWith(
        mockWaiverId,
        mockTenantId,
      );
    });
  });
});
