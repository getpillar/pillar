/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { retainageRoutes } from "@/modules/finance/routes/retainage.routes.js";
import * as RetainageService from "@/modules/finance/services/retainage.service.js";

// Mock RetainageService
vi.mock("@/modules/finance/services/retainage.service.js", () => ({
  getRetainageAgingReport: vi.fn(),
  getProjectRetainageRecords: vi.fn(),
  getProjectRetainageSummary: vi.fn(),
  getRetainageRecordById: vi.fn(),
  createRetainageRecord: vi.fn(),
  requestRetainageRelease: vi.fn(),
  updateRetainageReleaseConditions: vi.fn(),
  approveRetainageRelease: vi.fn(),
  markRetainageReleasePaid: vi.fn(),
}));

describe("Retainage Routes — Tenant, Auth, Schema Validation & CRUD", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockRecordId = "33333333-4444-5555-6666-777777777777";
  const mockReleaseId = "55555555-6666-7777-8888-999999999999";

  const validCreatePayload = {
    projectId: mockProjectId,
    retainagePercent: 10,
    grossAmount: 50000,
    retainedAmount: 5000,
    periodFrom: "2026-01-01T00:00:00.000Z",
    periodTo: "2026-01-31T00:00:00.000Z",
  };

  const validReleasePayload = {
    releaseAmount: 2500,
    releaseDate: "2026-02-15T00:00:00.000Z",
    releaseReason: "substantial_completion",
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

    await app.register(retainageRoutes, { prefix: "/retainage" });
    await app.ready();
  });

  // 1. GET /retainage/aging
  describe("GET /retainage/aging", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: "/retainage/aging",
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(RetainageService.getRetainageAgingReport).not.toHaveBeenCalled();
    });

    it("rejects invalid projectId in query (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/retainage/aging?projectId=invalid-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(RetainageService.getRetainageAgingReport).not.toHaveBeenCalled();
    });

    it("returns aging report with valid query", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;
      const mockReport = {
        overallBuckets: {
          under30Days: 1000,
          days30To60: 2000,
          days61To90: 0,
          over90Days: 0,
          totalHeld: 3000,
        },
        groups: [],
      };
      vi.mocked(RetainageService.getRetainageAgingReport).mockResolvedValueOnce(
        {
          data: mockReport as any,
        },
      );

      const res = await app.inject({
        method: "GET",
        url: `/retainage/aging?projectId=${mockProjectId}&page=1&limit=25`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockReport);
      expect(RetainageService.getRetainageAgingReport).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({
          projectId: mockProjectId,
          page: 1,
          limit: 25,
        }),
      );
    });
  });

  // 2. GET /retainage/projects/:projectId & legacy /retainage/project/:projectId
  describe("GET /retainage/projects/:projectId", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/retainage/projects/${mockProjectId}`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
    });

    it("rejects invalid projectId format (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/retainage/projects/not-a-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(
        RetainageService.getProjectRetainageRecords,
      ).not.toHaveBeenCalled();
    });

    it("returns retainage records on standard /retainage/projects/:projectId route", async () => {
      currentTenantId = mockTenantId;
      const mockRecords = [{ id: mockRecordId, ...validCreatePayload }];
      vi.mocked(
        RetainageService.getProjectRetainageRecords,
      ).mockResolvedValueOnce({
        data: mockRecords as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/retainage/projects/${mockProjectId}?page=1&limit=20`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockRecords);
      expect(RetainageService.getProjectRetainageRecords).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        { page: 1, limit: 20 },
      );
    });

    it("returns retainage records on legacy alias /retainage/project/:projectId route", async () => {
      currentTenantId = mockTenantId;
      const mockRecords = [{ id: mockRecordId, ...validCreatePayload }];
      vi.mocked(
        RetainageService.getProjectRetainageRecords,
      ).mockResolvedValueOnce({
        data: mockRecords as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/retainage/project/${mockProjectId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockRecords);
    });
  });

  // 3. GET /retainage/projects/:projectId/summary & legacy alias
  describe("GET /retainage/projects/:projectId/summary", () => {
    it("rejects invalid projectId format (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/retainage/projects/not-a-uuid/summary",
      });

      expect(res.statusCode).toBe(400);
      expect(
        RetainageService.getProjectRetainageSummary,
      ).not.toHaveBeenCalled();
    });

    it("returns summary on standard /retainage/projects/:projectId/summary route", async () => {
      currentTenantId = mockTenantId;
      const mockSummary = {
        totalHeld: 5000,
        totalReleased: 2000,
        currentBalance: 3000,
      };
      vi.mocked(
        RetainageService.getProjectRetainageSummary,
      ).mockResolvedValueOnce({
        data: mockSummary as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/retainage/projects/${mockProjectId}/summary`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockSummary);
      expect(RetainageService.getProjectRetainageSummary).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("returns summary on legacy /retainage/project/:projectId/summary route", async () => {
      currentTenantId = mockTenantId;
      const mockSummary = {
        totalHeld: 5000,
        totalReleased: 2000,
        currentBalance: 3000,
      };
      vi.mocked(
        RetainageService.getProjectRetainageSummary,
      ).mockResolvedValueOnce({
        data: mockSummary as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/retainage/project/${mockProjectId}/summary`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockSummary);
    });
  });

  // 4. GET /retainage/:id
  describe("GET /retainage/:id", () => {
    it("rejects invalid id format (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/retainage/not-a-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(RetainageService.getRetainageRecordById).not.toHaveBeenCalled();
    });

    it("returns 404 when retainage record not found", async () => {
      currentTenantId = mockTenantId;
      vi.mocked(RetainageService.getRetainageRecordById).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/retainage/${mockRecordId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns retainage record when found", async () => {
      currentTenantId = mockTenantId;
      const mockRecord = { id: mockRecordId, ...validCreatePayload };
      vi.mocked(RetainageService.getRetainageRecordById).mockResolvedValueOnce({
        data: mockRecord as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/retainage/${mockRecordId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockRecord);
      expect(RetainageService.getRetainageRecordById).toHaveBeenCalledWith(
        mockRecordId,
        mockTenantId,
      );
    });
  });

  // 5. POST /retainage
  describe("POST /retainage", () => {
    it("rejects unauthenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "POST",
        url: "/retainage",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(401);
      expect(RetainageService.createRetainageRecord).not.toHaveBeenCalled();
    });

    it("rejects Member role (403 FORBIDDEN, requires Owner, Admin, Manager)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: "/retainage",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(403);
      expect(RetainageService.createRetainageRecord).not.toHaveBeenCalled();
    });

    it("rejects invalid payload (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const res = await app.inject({
        method: "POST",
        url: "/retainage",
        payload: { retainagePercent: -5 },
      });

      expect(res.statusCode).toBe(400);
      expect(RetainageService.createRetainageRecord).not.toHaveBeenCalled();
    });

    it("creates retainage record for Manager/Admin (201 CREATED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const mockCreated = { id: mockRecordId, ...validCreatePayload };
      vi.mocked(RetainageService.createRetainageRecord).mockResolvedValueOnce({
        data: mockCreated as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/retainage",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data).toEqual(mockCreated);
      expect(RetainageService.createRetainageRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          userId: mockUserId,
          projectId: mockProjectId,
        }),
      );
    });
  });

  // 6. POST /retainage/:id/releases
  describe("POST /retainage/:id/releases", () => {
    it("rejects Viewer role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: `/retainage/${mockRecordId}/releases`,
        payload: validReleasePayload,
      });

      expect(res.statusCode).toBe(403);
      expect(RetainageService.requestRetainageRelease).not.toHaveBeenCalled();
    });

    it("returns 404 when retainage record not found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      vi.mocked(RetainageService.requestRetainageRelease).mockResolvedValueOnce(
        {
          error: "NOT_FOUND",
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/retainage/${mockRecordId}/releases`,
        payload: validReleasePayload,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns 400 when release amount exceeds balance", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      vi.mocked(RetainageService.requestRetainageRelease).mockResolvedValueOnce(
        {
          error: "INSUFFICIENT_BALANCE",
          message: "Release amount exceeds balance held",
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/retainage/${mockRecordId}/releases`,
        payload: validReleasePayload,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("INSUFFICIENT_BALANCE");
    });

    it("creates release request for authorized Member (201 CREATED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const mockRelease = {
        id: mockReleaseId,
        ...validReleasePayload,
        status: "pending",
      };
      vi.mocked(RetainageService.requestRetainageRelease).mockResolvedValueOnce(
        {
          data: mockRelease as any,
        },
      );

      const res = await app.inject({
        method: "POST",
        url: `/retainage/${mockRecordId}/releases`,
        payload: validReleasePayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data).toEqual(mockRelease);
      expect(RetainageService.requestRetainageRelease).toHaveBeenCalledWith(
        mockRecordId,
        mockTenantId,
        mockUserId,
        expect.objectContaining({ releaseAmount: 2500 }),
      );
    });
  });

  // 7. POST /retainage/releases/:releaseId/approve
  describe("POST /retainage/releases/:releaseId/approve", () => {
    it("rejects Member role (403 FORBIDDEN, requires Owner, Admin, Manager)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/retainage/releases/${mockReleaseId}/approve`,
        payload: { bypassConditions: false },
      });

      expect(res.statusCode).toBe(403);
      expect(RetainageService.approveRetainageRelease).not.toHaveBeenCalled();
    });

    it("returns 404 when release not found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(RetainageService.approveRetainageRelease).mockResolvedValueOnce(
        {
          error: "NOT_FOUND",
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/retainage/releases/${mockReleaseId}/approve`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("returns 400 when release has unmet mandatory conditions", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      vi.mocked(RetainageService.approveRetainageRelease).mockResolvedValueOnce(
        {
          error: "UNMET_CONDITIONS",
          unmetConditions: ["Lien waiver required"],
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/retainage/releases/${mockReleaseId}/approve`,
        payload: { bypassConditions: false },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("UNMET_CONDITIONS");
      expect(res.json().error.message).toContain("Lien waiver required");
    });

    it("approves release for Manager/Admin", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const mockApproved = { id: mockReleaseId, status: "approved" };
      vi.mocked(RetainageService.approveRetainageRelease).mockResolvedValueOnce(
        {
          data: mockApproved as any,
        },
      );

      const res = await app.inject({
        method: "POST",
        url: `/retainage/releases/${mockReleaseId}/approve`,
        payload: { bypassConditions: true },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockApproved);
      expect(RetainageService.approveRetainageRelease).toHaveBeenCalledWith(
        mockReleaseId,
        mockTenantId,
        mockUserId,
        true,
      );
    });

    it("returns 403 SOD_VIOLATION when requester attempts self-approval", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(RetainageService.approveRetainageRelease).mockResolvedValueOnce(
        {
          error: "SOD_VIOLATION",
          message:
            "Segregation of duties violation: the creator/requester of this retainage release cannot approve it.",
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/retainage/releases/${mockReleaseId}/approve`,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("SOD_VIOLATION");
    });
  });

  describe("PATCH /retainage/releases/:releaseId/conditions", () => {
    it("updates conditions for pending release", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const updatedConditions = [
        { condition: "Lien Waiver Received", met: true },
      ];
      vi.mocked(
        RetainageService.updateRetainageReleaseConditions,
      ).mockResolvedValueOnce({
        data: { id: mockReleaseId, conditions: updatedConditions } as any,
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/retainage/releases/${mockReleaseId}/conditions`,
        payload: { conditions: updatedConditions },
      });

      expect(res.statusCode).toBe(200);
      expect(
        RetainageService.updateRetainageReleaseConditions,
      ).toHaveBeenCalledWith(mockReleaseId, mockTenantId, updatedConditions);
    });
  });

  // 8. POST /retainage/releases/:releaseId/mark-paid
  describe("POST /retainage/releases/:releaseId/mark-paid", () => {
    it("rejects Member role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/retainage/releases/${mockReleaseId}/mark-paid`,
        payload: { checkNumber: "CHK-1002" },
      });

      expect(res.statusCode).toBe(403);
      expect(RetainageService.markRetainageReleasePaid).not.toHaveBeenCalled();
    });

    it("returns 400 when release is not approved", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(
        RetainageService.markRetainageReleasePaid,
      ).mockResolvedValueOnce({
        error: "BAD_REQUEST",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/retainage/releases/${mockReleaseId}/mark-paid`,
        payload: { checkNumber: "CHK-1002" },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.message).toContain(
        "must be approved before marking as paid",
      );
    });

    it("marks release paid for Admin/Manager", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const mockPaid = {
        id: mockReleaseId,
        status: "paid",
        checkNumber: "CHK-1002",
      };
      vi.mocked(
        RetainageService.markRetainageReleasePaid,
      ).mockResolvedValueOnce({
        data: mockPaid as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/retainage/releases/${mockReleaseId}/mark-paid`,
        payload: { checkNumber: "CHK-1002" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockPaid);
      expect(RetainageService.markRetainageReleasePaid).toHaveBeenCalledWith(
        mockReleaseId,
        mockTenantId,
        { checkNumber: "CHK-1002" },
      );
    });
  });
});
