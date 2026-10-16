/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { documentVersionRoutes } from "@/modules/documents/routes/document-version.routes.js";
import * as DocumentVersionService from "@/modules/documents/services/document-version.service.js";

vi.mock("@/modules/documents/services/document-version.service.js", () => ({
  getVersions: vi.fn(),
  createVersion: vi.fn(),
  checkoutDocument: vi.fn(),
  checkinDocument: vi.fn(),
  deleteVersion: vi.fn(),
  getApprovals: vi.fn(),
  requestApproval: vi.fn(),
  updateApproval: vi.fn(),
}));

describe("Document Version Routes Suite", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockDocId = "33333333-3333-3333-3333-333333333333";
  const mockVersionId = "44444444-4444-4444-4444-444444444444";
  const mockApprovalId = "55555555-5555-5555-5555-555555555555";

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

    await app.register(documentVersionRoutes, { prefix: "/document-versions" });
    await app.ready();
  });

  describe("GET /document-versions/documents/:documentId (and legacy /versions/documents/:documentId)", () => {
    it("returns versions using clean route path", async () => {
      vi.mocked(DocumentVersionService.getVersions).mockResolvedValueOnce({
        data: [{ id: mockVersionId, versionNumber: 1 }] as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/document-versions/documents/${mockDocId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(DocumentVersionService.getVersions).toHaveBeenCalledWith(
        mockDocId,
        mockTenantId,
      );
    });

    it("returns versions using legacy route path", async () => {
      vi.mocked(DocumentVersionService.getVersions).mockResolvedValueOnce({
        data: [{ id: mockVersionId, versionNumber: 1 }] as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/document-versions/versions/documents/${mockDocId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(DocumentVersionService.getVersions).toHaveBeenCalledWith(
        mockDocId,
        mockTenantId,
      );
    });

    it("returns 404 when document is not found", async () => {
      vi.mocked(DocumentVersionService.getVersions).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "GET",
        url: `/document-versions/documents/${mockDocId}`,
      });

      expect(res.statusCode).toBe(404);
    });
  });

  describe("POST /document-versions (and legacy /document-versions/versions)", () => {
    it("creates version via clean route path and logs audit info", async () => {
      vi.mocked(DocumentVersionService.createVersion).mockResolvedValueOnce({
        data: { id: mockVersionId, versionNumber: 2 } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/document-versions",
        payload: {
          documentId: mockDocId,
          fileName: "contract_v2.pdf",
          storagePath: "/storage/contract_v2.pdf",
          changeNotes: "Added clause 5",
        },
      });

      expect(res.statusCode).toBe(201);
      expect(DocumentVersionService.createVersion).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: mockDocId,
          fileName: "contract_v2.pdf",
          storagePath: "/storage/contract_v2.pdf",
          changeNotes: "Added clause 5",
          tenantId: mockTenantId,
          userId: mockUserId,
        }),
      );
      expect(lastReq.log.info).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          userId: mockUserId,
          documentId: mockDocId,
          versionId: mockVersionId,
        }),
        "[DocumentVersions] Document version created",
      );
    });

    it("creates version via legacy route path", async () => {
      vi.mocked(DocumentVersionService.createVersion).mockResolvedValueOnce({
        data: { id: mockVersionId, versionNumber: 2 } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/document-versions/versions",
        payload: {
          documentId: mockDocId,
          fileName: "contract_v2.pdf",
          storagePath: "/storage/contract_v2.pdf",
        },
      });

      expect(res.statusCode).toBe(201);
    });

    it("returns 409 when document is checked out by another user", async () => {
      vi.mocked(DocumentVersionService.createVersion).mockResolvedValueOnce({
        error: "LOCKED",
      });

      const res = await app.inject({
        method: "POST",
        url: "/document-versions",
        payload: {
          documentId: mockDocId,
          fileName: "contract_v2.pdf",
          storagePath: "/storage/contract_v2.pdf",
        },
      });

      expect(res.statusCode).toBe(409);
    });
  });

  describe("POST /document-versions/checkout/:documentId (and legacy checkout)", () => {
    it("checks out document via clean route path", async () => {
      vi.mocked(DocumentVersionService.checkoutDocument).mockResolvedValueOnce({
        data: { id: mockDocId, isCheckedOut: true } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/document-versions/checkout/${mockDocId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(DocumentVersionService.checkoutDocument).toHaveBeenCalledWith(
        mockDocId,
        mockTenantId,
        mockUserId,
      );
    });

    it("checks out document via legacy route path", async () => {
      vi.mocked(DocumentVersionService.checkoutDocument).mockResolvedValueOnce({
        data: { id: mockDocId, isCheckedOut: true } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/document-versions/versions/checkout/${mockDocId}`,
      });

      expect(res.statusCode).toBe(200);
    });

    it("returns 409 when already checked out by another user", async () => {
      vi.mocked(DocumentVersionService.checkoutDocument).mockResolvedValueOnce({
        error: "LOCKED",
        lockedBy: "Bob",
      });

      const res = await app.inject({
        method: "POST",
        url: `/document-versions/checkout/${mockDocId}`,
      });

      expect(res.statusCode).toBe(409);
    });
  });

  describe("POST /document-versions/checkin/:documentId (and legacy checkin)", () => {
    it("checks in document via clean route path", async () => {
      vi.mocked(DocumentVersionService.checkinDocument).mockResolvedValueOnce({
        data: { id: mockDocId, isCheckedOut: false } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/document-versions/checkin/${mockDocId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(DocumentVersionService.checkinDocument).toHaveBeenCalledWith(
        mockDocId,
        mockTenantId,
        mockUserId,
      );
    });

    it("checks in document via legacy route path", async () => {
      vi.mocked(DocumentVersionService.checkinDocument).mockResolvedValueOnce({
        data: { id: mockDocId, isCheckedOut: false } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/document-versions/versions/checkin/${mockDocId}`,
      });

      expect(res.statusCode).toBe(200);
    });
  });

  describe("DELETE /document-versions/:id (and legacy delete)", () => {
    it("deletes version via clean route path", async () => {
      vi.mocked(DocumentVersionService.deleteVersion).mockResolvedValueOnce({
        data: true,
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/document-versions/${mockVersionId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(DocumentVersionService.deleteVersion).toHaveBeenCalledWith(
        mockVersionId,
        mockTenantId,
      );
    });

    it("deletes version via legacy route path", async () => {
      vi.mocked(DocumentVersionService.deleteVersion).mockResolvedValueOnce({
        data: true,
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/document-versions/versions/${mockVersionId}`,
      });

      expect(res.statusCode).toBe(204);
    });

    it("returns 403 when user lacks Owner or Admin role", async () => {
      currentRole = Role.Member;

      const res = await app.inject({
        method: "DELETE",
        url: `/document-versions/${mockVersionId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(DocumentVersionService.deleteVersion).not.toHaveBeenCalled();
    });
  });

  describe("Approvals endpoints", () => {
    it("GET /document-versions/approvals/documents/:documentId returns approvals", async () => {
      vi.mocked(DocumentVersionService.getApprovals).mockResolvedValueOnce({
        data: [{ id: mockApprovalId, status: "pending" }] as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/document-versions/approvals/documents/${mockDocId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(DocumentVersionService.getApprovals).toHaveBeenCalledWith(
        mockDocId,
        mockTenantId,
      );
    });

    it("POST /document-versions/approvals requests approval", async () => {
      vi.mocked(DocumentVersionService.requestApproval).mockResolvedValueOnce({
        data: { id: mockApprovalId, status: "pending" } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/document-versions/approvals",
        payload: {
          documentId: mockDocId,
          versionNumber: 1,
          reviewerRole: "architect",
        },
      });

      expect(res.statusCode).toBe(201);
      expect(DocumentVersionService.requestApproval).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: mockDocId,
          versionNumber: 1,
          reviewerRole: "architect",
          tenantId: mockTenantId,
          userId: mockUserId,
        }),
      );
    });

    it("PATCH /document-versions/approvals/:id updates approval status", async () => {
      vi.mocked(DocumentVersionService.updateApproval).mockResolvedValueOnce({
        data: { id: mockApprovalId, status: "approved" } as any,
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/document-versions/approvals/${mockApprovalId}`,
        payload: {
          status: "approved",
          comments: "Looks great",
        },
      });

      expect(res.statusCode).toBe(200);
      expect(DocumentVersionService.updateApproval).toHaveBeenCalledWith(
        mockApprovalId,
        mockTenantId,
        mockUserId,
        {
          status: "approved",
          comments: "Looks great",
        },
      );
    });
  });
});
