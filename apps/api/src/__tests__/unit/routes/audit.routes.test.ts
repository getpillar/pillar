/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { auditRoutes } from "@/modules/audit/routes/audit.routes.js";
import { AuditService } from "@/modules/audit/services/audit.service.js";
import { AuditArchivalService } from "@/modules/audit/services/audit-archival.service.js";

vi.mock("@/modules/audit/services/audit.service.js", () => ({
  AuditService: {
    listAuditLogs: vi.fn(),
    getRecordHistory: vi.fn(),
    exportAuditLogsCsv: vi.fn(),
    verifyAuditChain: vi.fn(),
  },
}));

vi.mock("@/modules/audit/services/audit-archival.service.js", () => ({
  AuditArchivalService: {
    archiveTenantAuditLogs: vi.fn(),
  },
}));

describe("Audit Routes Unit Tests", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";

  let app: any;
  let currentRole: Role | undefined;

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
    });

    await app.register(auditRoutes, { prefix: "/audit-logs" });
    await app.ready();
  });

  describe("GET /audit-logs", () => {
    it("should return audit logs when caller is Admin", async () => {
      (AuditService.listAuditLogs as any).mockResolvedValueOnce({
        items: [{ id: "log-1", action: "CREATE", entity: "Project" }],
        pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });

      const res = await app.inject({
        method: "GET",
        url: "/audit-logs?page=1&limit=10",
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.data.items).toHaveLength(1);
      expect(AuditService.listAuditLogs).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({ page: 1, limit: 10 }),
      );
    });

    it("should return 403 when caller is a Member (forbidden by RBAC)", async () => {
      currentRole = Role.Member;

      const res = await app.inject({
        method: "GET",
        url: "/audit-logs",
      });

      expect(res.statusCode).toBe(403);
      expect(AuditService.listAuditLogs).not.toHaveBeenCalled();
    });
  });

  describe("GET /audit-logs/records/:model/:recordId", () => {
    it("should return record change history when caller is Manager", async () => {
      currentRole = Role.Manager;
      (AuditService.getRecordHistory as any).mockResolvedValueOnce([
        {
          id: "log-1",
          action: "UPDATE",
          changes: { name: { old: "A", new: "B" } },
        },
      ]);

      const res = await app.inject({
        method: "GET",
        url: "/audit-logs/records/Project/proj-123",
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.data).toHaveLength(1);
      expect(AuditService.getRecordHistory).toHaveBeenCalledWith(
        mockTenantId,
        "Project",
        "proj-123",
      );
    });

    it("should return 403 when caller is Viewer", async () => {
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "GET",
        url: "/audit-logs/records/Project/proj-123",
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe("GET /audit-logs/export", () => {
    it("should stream CSV with security headers nosniff and attachment", async () => {
      const csvContent = '"Log ID","Timestamp"\n"1","2026-10-09"';
      (AuditService.exportAuditLogsCsv as any).mockResolvedValueOnce(
        csvContent,
      );

      const res = await app.inject({
        method: "GET",
        url: "/audit-logs/export",
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/csv");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["content-disposition"]).toContain("attachment;");
      expect(res.body).toBe(csvContent);
      expect(AuditService.exportAuditLogsCsv).toHaveBeenCalledWith(
        mockTenantId,
        expect.anything(),
      );
    });

    it("should return 403 when caller has insufficient role", async () => {
      currentRole = Role.Client;

      const res = await app.inject({
        method: "GET",
        url: "/audit-logs/export",
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe("POST /audit-logs/archive", () => {
    it("should validate body parameters and archive audit logs", async () => {
      (
        AuditArchivalService.archiveTenantAuditLogs as any
      ).mockResolvedValueOnce({
        dryRun: false,
        archivedCount: 150,
      });

      const res = await app.inject({
        method: "POST",
        url: "/audit-logs/archive",
        payload: {
          retentionDays: 90,
          dryRun: false,
          batchSize: 500,
        },
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.data.archivedCount).toBe(150);
      expect(AuditArchivalService.archiveTenantAuditLogs).toHaveBeenCalledWith(
        mockTenantId,
        {
          retentionDays: 90,
          dryRun: false,
          batchSize: 500,
        },
      );
    });

    it("should reject retentionDays under 30 with 400 validation error", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/audit-logs/archive",
        payload: {
          retentionDays: 10,
        },
      });

      expect(res.statusCode).toBe(400);
      expect(
        AuditArchivalService.archiveTenantAuditLogs,
      ).not.toHaveBeenCalled();
    });

    it("should return 403 when caller is not Owner or Admin", async () => {
      currentRole = Role.Manager;

      const res = await app.inject({
        method: "POST",
        url: "/audit-logs/archive",
        payload: {
          retentionDays: 60,
        },
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe("GET /audit-logs/verify-integrity", () => {
    it("should return hash-chain integrity report for Admin/Owner", async () => {
      (AuditService.verifyAuditChain as any).mockResolvedValueOnce({
        tenantId: mockTenantId,
        valid: true,
        checkedCount: 5,
        hashedCount: 5,
        unhashedLegacyCount: 0,
      });

      const res = await app.inject({
        method: "GET",
        url: "/audit-logs/verify-integrity?limit=500",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.valid).toBe(true);
      expect(AuditService.verifyAuditChain).toHaveBeenCalledWith(mockTenantId, {
        limit: 500,
      });
    });

    it("should return 403 when caller is Member", async () => {
      currentRole = Role.Member;

      const res = await app.inject({
        method: "GET",
        url: "/audit-logs/verify-integrity",
      });

      expect(res.statusCode).toBe(403);
      expect(AuditService.verifyAuditChain).not.toHaveBeenCalled();
    });
  });
});
