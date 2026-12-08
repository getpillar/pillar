/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { ledgerRoutes } from "@/modules/finance/routes/ledger.routes.js";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";

// Mock ledgerService
vi.mock("@/modules/finance/services/ledger.service.js", () => ({
  ledgerService: {
    getProjectLedger: vi.fn(),
    recordEntry: vi.fn(),
    generateCsv: vi.fn(),
  },
}));

describe("Ledger Routes — Tenant Guard, Auth, Param Validation & CSV Export", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";

  const validRecordPayload = {
    amount: 1500.5,
    currency: "USD",
    entryType: "CREDIT",
    sourceCategory: "MANUAL_ADJUSTMENT",
    sourceId: "ADJ-TEST-001",
    description: "Manual adjustment for testing",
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

    await app.register(ledgerRoutes);
    await app.ready();
  });

  // 1. GET /projects/:projectId/ledger
  describe("GET /projects/:projectId/ledger", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/ledger`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(ledgerService.getProjectLedger).not.toHaveBeenCalled();
    });

    it("rejects invalid projectId (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/projects/not-a-valid-uuid/ledger",
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
      expect(ledgerService.getProjectLedger).not.toHaveBeenCalled();
    });

    it("returns ledger data on success (200 OK)", async () => {
      currentTenantId = mockTenantId;
      const mockLedgerData = {
        records: [],
        totalCount: 0,
        balance: 5000,
        totalCredits: 10000,
        totalDebits: 5000,
      };
      vi.mocked(ledgerService.getProjectLedger).mockResolvedValueOnce(
        mockLedgerData as any,
      );

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/ledger`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockLedgerData);
      expect(ledgerService.getProjectLedger).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
        expect.objectContaining({ limit: 50, offset: 0 }),
      );
    });

    it("forwards query parameters (entryType, search, limit, offset)", async () => {
      currentTenantId = mockTenantId;
      vi.mocked(ledgerService.getProjectLedger).mockResolvedValueOnce({
        records: [],
        totalCount: 0,
        balance: 0,
        totalCredits: 0,
        totalDebits: 0,
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/ledger?entryType=CREDIT&search=concrete&limit=25&offset=50`,
      });

      expect(res.statusCode).toBe(200);
      expect(ledgerService.getProjectLedger).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
        expect.objectContaining({
          entryType: "CREDIT",
          search: "concrete",
          limit: 25,
          offset: 50,
        }),
      );
    });
  });

  // 2. POST /projects/:projectId/ledger
  describe("POST /projects/:projectId/ledger", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/ledger`,
        payload: validRecordPayload,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(ledgerService.recordEntry).not.toHaveBeenCalled();
    });

    it("rejects unauthenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/ledger`,
        payload: validRecordPayload,
      });

      expect(res.statusCode).toBe(401);
      expect(ledgerService.recordEntry).not.toHaveBeenCalled();
    });

    it("rejects Viewer role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/ledger`,
        payload: validRecordPayload,
      });

      expect(res.statusCode).toBe(403);
      expect(ledgerService.recordEntry).not.toHaveBeenCalled();
    });

    it("rejects Member role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/ledger`,
        payload: validRecordPayload,
      });

      expect(res.statusCode).toBe(403);
      expect(ledgerService.recordEntry).not.toHaveBeenCalled();
    });

    it("rejects invalid payload (negative amount, empty description)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/ledger`,
        payload: {
          ...validRecordPayload,
          amount: -100,
          description: "",
        },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
      expect(ledgerService.recordEntry).not.toHaveBeenCalled();
    });

    it("records manual entry for Manager (201 CREATED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const mockCreated = { id: "record-123", ...validRecordPayload };
      vi.mocked(ledgerService.recordEntry).mockResolvedValueOnce(
        mockCreated as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/ledger`,
        payload: validRecordPayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data).toEqual(mockCreated);
      expect(ledgerService.recordEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          projectId: mockProjectId,
          amount: 1500.5,
          recordedBy: mockUserId,
        }),
      );
    });

    it("records manual entry for Admin (201 CREATED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const mockCreated = { id: "record-456", ...validRecordPayload };
      vi.mocked(ledgerService.recordEntry).mockResolvedValueOnce(
        mockCreated as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/ledger`,
        payload: validRecordPayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data).toEqual(mockCreated);
    });
  });

  // 3. GET /projects/:projectId/ledger/export/csv
  describe("GET /projects/:projectId/ledger/export/csv", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/ledger/export/csv`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(ledgerService.generateCsv).not.toHaveBeenCalled();
    });

    it("rejects unauthenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/ledger/export/csv`,
      });

      expect(res.statusCode).toBe(401);
      expect(ledgerService.generateCsv).not.toHaveBeenCalled();
    });

    it("rejects invalid projectId (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;

      const res = await app.inject({
        method: "GET",
        url: "/projects/invalid-uuid/ledger/export/csv",
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
      expect(ledgerService.generateCsv).not.toHaveBeenCalled();
    });

    it("exports and streams CSV content with proper headers (200 OK)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;

      const mockRecords = [{ id: "rec-1", amount: 100 }];
      const mockCsv = "Timestamp,Entry Type,Amount\n2026-03-10,CREDIT,100";

      vi.mocked(ledgerService.getProjectLedger).mockResolvedValueOnce({
        records: mockRecords as any,
        totalCount: 1,
        currency: "USD",
        hasMixedCurrencies: false,
        totalsByCurrency: [
          { currency: "USD", totalCredits: 100, totalDebits: 0, balance: 100 },
        ],
        balance: 100,
        totalCredits: 100,
        totalDebits: 0,
      });
      vi.mocked(ledgerService.generateCsv).mockReturnValueOnce(mockCsv);

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/ledger/export/csv`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/csv");
      expect(res.headers["content-disposition"]).toContain(
        `project_${mockProjectId.slice(0, 8)}_ledger.csv`,
      );
      expect(res.body).toBe(mockCsv);
      expect(ledgerService.getProjectLedger).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
        expect.objectContaining({ limit: 5000, offset: 0 }),
      );
    });
  });
});
