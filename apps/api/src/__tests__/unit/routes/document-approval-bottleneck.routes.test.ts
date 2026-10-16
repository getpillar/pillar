/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { documentApprovalBottleneckRoutes } from "@/modules/documents/routes/document-approval-bottleneck.routes.js";
import * as BottleneckService from "@/modules/documents/services/document-approval-bottleneck.service.js";

vi.mock(
  "@/modules/documents/services/document-approval-bottleneck.service.js",
  () => ({
    getDocumentApprovalBottleneckSummary: vi.fn(),
    remindPendingApprovals: vi.fn(),
  }),
);

describe("Document Approval Bottleneck Routes Suites", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";

  let app: any;
  let currentRole: Role | undefined;
  let lastReq: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
      lastReq = req;
      vi.spyOn(req.log, "info");
    });

    await app.register(documentApprovalBottleneckRoutes, {
      prefix: "/documents",
    });
    await app.ready();
  });

  describe("GET /documents/approvals/bottlenecks", () => {
    it("returns bottleneck summary with valid projectId", async () => {
      vi.mocked(
        BottleneckService.getDocumentApprovalBottleneckSummary,
      ).mockResolvedValueOnce({
        data: {
          summary: {
            totalPendingCount: 3,
            totalResolvedCount: 10,
            avgTurnaroundDays: 2.5,
            targetTurnaroundDays: 5,
            agingDistribution: {
              bucket0To3: 1,
              bucket4To7: 2,
              bucket8To14: 0,
              bucket15Plus: 0,
            },
            reviewerBottlenecks: [],
          },
        },
      });

      const res = await app.inject({
        method: "GET",
        url: `/documents/approvals/bottlenecks?projectId=${mockProjectId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(
        BottleneckService.getDocumentApprovalBottleneckSummary,
      ).toHaveBeenCalledWith(mockTenantId, mockProjectId);
    });

    it("returns bottleneck summary without projectId", async () => {
      vi.mocked(
        BottleneckService.getDocumentApprovalBottleneckSummary,
      ).mockResolvedValueOnce({
        data: {
          summary: {
            totalPendingCount: 0,
            totalResolvedCount: 0,
            avgTurnaroundDays: 0,
            targetTurnaroundDays: 5,
            agingDistribution: {
              bucket0To3: 0,
              bucket4To7: 0,
              bucket8To14: 0,
              bucket15Plus: 0,
            },
            reviewerBottlenecks: [],
          },
        },
      });

      const res = await app.inject({
        method: "GET",
        url: "/documents/approvals/bottlenecks",
      });

      expect(res.statusCode).toBe(200);
      expect(
        BottleneckService.getDocumentApprovalBottleneckSummary,
      ).toHaveBeenCalledWith(mockTenantId, undefined);
    });

    it("returns 400 VALIDATION_ERROR when projectId is not a valid UUID", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/documents/approvals/bottlenecks?projectId=not-a-valid-uuid",
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("VALIDATION_ERROR");
      expect(
        BottleneckService.getDocumentApprovalBottleneckSummary,
      ).not.toHaveBeenCalled();
    });
  });

  describe("POST /documents/approvals/remind", () => {
    it("triggers reminders with valid projectId and logs audit event", async () => {
      vi.mocked(BottleneckService.remindPendingApprovals).mockResolvedValueOnce(
        {
          data: { remindedCount: 2, totalPendingStalled: 2 },
        },
      );

      const res = await app.inject({
        method: "POST",
        url: `/documents/approvals/remind?projectId=${mockProjectId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(BottleneckService.remindPendingApprovals).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
      );
      expect(lastReq.log.info).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          userId: mockUserId,
          projectId: mockProjectId,
          remindedCount: 2,
          totalPendingStalled: 2,
        }),
        "[DocumentApprovals] Approval reminders triggered",
      );
    });

    it("returns 400 VALIDATION_ERROR when projectId is not a valid UUID", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/documents/approvals/remind?projectId=invalid-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(BottleneckService.remindPendingApprovals).not.toHaveBeenCalled();
    });

    it("returns 403 when user lacks Manager/Admin/Owner role", async () => {
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: "/documents/approvals/remind",
      });

      expect(res.statusCode).toBe(403);
      expect(BottleneckService.remindPendingApprovals).not.toHaveBeenCalled();
    });

    it("bubbles unexpected errors to global error handler instead of returning 400", async () => {
      vi.mocked(BottleneckService.remindPendingApprovals).mockRejectedValueOnce(
        new Error("Database connection lost"),
      );

      const res = await app.inject({
        method: "POST",
        url: `/documents/approvals/remind?projectId=${mockProjectId}`,
      });

      expect(res.statusCode).toBe(500);
      const body = res.json();
      expect(body.error?.code).toBe("INTERNAL_SERVER_ERROR");
    });
  });
});
