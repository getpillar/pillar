/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import sensible from "@fastify/sensible";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { erpConnectionRoutes } from "@/modules/erp/routes/erp-connection.routes.js";
import { erpWebhookRoutes } from "@/modules/erp/routes/erp-webhook.routes.js";
import * as ErpConnectionService from "@/modules/erp/services/erp-connection.service.js";
import * as ErpWebhookService from "@/modules/erp/services/erp-webhook.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    subscription: {
      findUnique: vi.fn().mockResolvedValue({
        planTier: "ENTERPRISE",
        status: "ACTIVE",
      }),
    },
    planEntitlement: {
      findMany: vi.fn().mockResolvedValue([
        {
          planTier: "ENTERPRISE",
          featureKey: "erp_sync",
          isEnabled: true,
          limitValue: null,
        },
      ]),
    },
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
    generateListCacheKey: vi.fn().mockReturnValue("mock-cache-key"),
  },
}));

vi.mock("@/modules/erp/services/erp-connection.service.js", () => ({
  getSupportedProviders: vi.fn(),
  getConnections: vi.fn(),
  getConnectionById: vi.fn(),
  createConnection: vi.fn(),
  updateConnection: vi.fn(),
  deleteConnection: vi.fn(),
  testConnection: vi.fn(),
  syncConnection: vi.fn(),
  getSyncLogs: vi.fn(),
  getSyncLogById: vi.fn(),
  retrySyncLog: vi.fn(),
  resolveSyncConflict: vi.fn(),
  getEntityMappings: vi.fn(),
  createEntityMapping: vi.fn(),
  deleteEntityMapping: vi.fn(),
}));

vi.mock("@/modules/erp/services/erp-webhook.service.js", () => ({
  processWebhook: vi.fn(),
}));

describe("ERP Routes Unit Tests (Phase 4.1)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockConnectionId = "33333333-3333-3333-3333-333333333333";
  const mockLogId = "44444444-4444-4444-4444-444444444444";
  const mockMappingId = "55555555-5555-5555-5555-555555555555";

  let app: any;
  let currentRole: Role | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(sensible);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);
    app.decorate(
      "requireIdempotency",
      vi.fn(async () => {}),
    );

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(erpConnectionRoutes, { prefix: "/erp/connections" });
    await app.register(erpWebhookRoutes, { prefix: "/erp/webhooks" });
    await app.ready();
  });

  describe("GET /erp/connections", () => {
    it("returns paginated connections scoped to tenant", async () => {
      vi.mocked(ErpConnectionService.getConnections).mockResolvedValue({
        data: [
          {
            id: mockConnectionId,
            provider: "quickbooks_online",
            status: "active",
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });

      const response = await app.inject({
        method: "GET",
        url: "/erp/connections?page=1&limit=20",
      });

      expect(response.statusCode).toBe(200);
      const json = response.json();
      expect(json.success).toBe(true);
      expect(json.data).toHaveLength(1);
      expect(ErpConnectionService.getConnections).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({ page: 1, limit: 20 }),
      );
    });
  });

  describe("POST /erp/connections", () => {
    it("creates connection with valid payload and returns 201", async () => {
      const payload = {
        provider: "quickbooks_online",
        displayName: "QBO Production",
        credentials: "encrypted-token-value",
      };

      vi.mocked(ErpConnectionService.createConnection).mockResolvedValue({
        data: { id: mockConnectionId, ...payload, status: "pending" } as any,
      });

      const response = await app.inject({
        method: "POST",
        url: "/erp/connections",
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json().data.displayName).toBe("QBO Production");
      expect(ErpConnectionService.createConnection).toHaveBeenCalledWith(
        mockTenantId,
        mockUserId,
        expect.objectContaining(payload),
      );
    });

    it("returns 409 when duplicate connection exists", async () => {
      vi.mocked(ErpConnectionService.createConnection).mockResolvedValue({
        error: "ALREADY_CONNECTED",
      });

      const response = await app.inject({
        method: "POST",
        url: "/erp/connections",
        payload: {
          provider: "quickbooks_online",
          displayName: "Duplicate",
          credentials: "encrypted-key",
        },
      });

      expect(response.statusCode).toBe(409);
    });

    it("returns 400 when attempting to connect an unsupported ERP provider", async () => {
      vi.mocked(ErpConnectionService.createConnection).mockResolvedValue({
        error: "PROVIDER_NOT_SUPPORTED",
        message:
          "ERP provider 'sage_300' is not fully implemented yet. Currently supported providers: QuickBooks Online.",
      });

      const response = await app.inject({
        method: "POST",
        url: "/erp/connections",
        payload: {
          provider: "sage_300",
          displayName: "Sage Integration",
          credentials: "encrypted-key",
        },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("PROVIDER_NOT_SUPPORTED");
      expect(response.json().error.message).toContain("sage_300");
    });
  });

  describe("GET /erp/connections/providers", () => {
    it("returns supported ERP providers metadata", async () => {
      const mockProviders = [
        {
          id: "quickbooks_online",
          name: "QuickBooks Online",
          status: "active",
          description: "Two-way sync",
          supportedEntities: ["invoice", "expense"],
        },
        {
          id: "sage_300",
          name: "Sage 300 CRE",
          status: "coming_soon",
          description: "Enterprise construction accounting",
          supportedEntities: ["invoice"],
        },
      ];
      vi.mocked(ErpConnectionService.getSupportedProviders).mockReturnValue(
        mockProviders as any,
      );

      const response = await app.inject({
        method: "GET",
        url: "/erp/connections/providers",
      });

      expect(response.statusCode).toBe(200);
      const json = response.json();
      expect(json.success).toBe(true);
      expect(json.data).toHaveLength(2);
      expect(json.data[0].id).toBe("quickbooks_online");
      expect(json.data[0].status).toBe("active");
      expect(json.data[1].id).toBe("sage_300");
      expect(json.data[1].status).toBe("coming_soon");
    });
  });

  describe("GET /erp/connections/:id", () => {
    it("returns connection details when found", async () => {
      vi.mocked(ErpConnectionService.getConnectionById).mockResolvedValue({
        data: { id: mockConnectionId, provider: "procore" } as any,
      });

      const response = await app.inject({
        method: "GET",
        url: `/erp/connections/${mockConnectionId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data.provider).toBe("procore");
    });

    it("returns 404 when connection not found", async () => {
      vi.mocked(ErpConnectionService.getConnectionById).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "GET",
        url: `/erp/connections/${mockConnectionId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("PATCH /erp/connections/:id", () => {
    it("updates connection settings and returns 200", async () => {
      vi.mocked(ErpConnectionService.updateConnection).mockResolvedValue({
        data: { id: mockConnectionId, displayName: "New Name" } as any,
      });

      const response = await app.inject({
        method: "PATCH",
        url: `/erp/connections/${mockConnectionId}`,
        payload: { displayName: "New Name" },
      });

      expect(response.statusCode).toBe(200);
      expect(ErpConnectionService.updateConnection).toHaveBeenCalledWith(
        mockConnectionId,
        mockTenantId,
        mockUserId,
        expect.objectContaining({ displayName: "New Name" }),
      );
    });
  });

  describe("DELETE /erp/connections/:id", () => {
    it("soft-deletes connection and returns 204", async () => {
      vi.mocked(ErpConnectionService.deleteConnection).mockResolvedValue({
        data: true,
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/erp/connections/${mockConnectionId}`,
      });

      expect(response.statusCode).toBe(204);
      expect(ErpConnectionService.deleteConnection).toHaveBeenCalledWith(
        mockConnectionId,
        mockTenantId,
        mockUserId,
      );
    });
  });

  describe("POST /erp/connections/:id/test", () => {
    it("returns connection test result", async () => {
      vi.mocked(ErpConnectionService.testConnection).mockResolvedValue({
        data: {
          connected: true,
          provider: "quickbooks_online",
          displayName: "QBO",
          testedAt: new Date().toISOString(),
        },
      });

      const response = await app.inject({
        method: "POST",
        url: `/erp/connections/${mockConnectionId}/test`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data.connected).toBe(true);
      expect(ErpConnectionService.testConnection).toHaveBeenCalledWith(
        mockConnectionId,
        mockTenantId,
        mockUserId,
      );
    });

    it("returns 400 when connection test fails", async () => {
      vi.mocked(ErpConnectionService.testConnection).mockResolvedValue({
        error: "CONNECTION_FAILED",
        message: "Invalid API credentials",
      });

      const response = await app.inject({
        method: "POST",
        url: `/erp/connections/${mockConnectionId}/test`,
      });

      expect(response.statusCode).toBe(400);
    });

    it("returns 400 when testing an unsupported provider", async () => {
      vi.mocked(ErpConnectionService.testConnection).mockResolvedValue({
        error: "PROVIDER_NOT_SUPPORTED",
        message: "ERP provider 'sage_300' is not fully implemented yet.",
      });

      const response = await app.inject({
        method: "POST",
        url: `/erp/connections/${mockConnectionId}/test`,
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("PROVIDER_NOT_SUPPORTED");
    });
  });

  describe("POST /erp/connections/:id/sync", () => {
    it("triggers sync execution", async () => {
      vi.mocked(ErpConnectionService.syncConnection).mockResolvedValue({
        data: true,
      });

      const response = await app.inject({
        method: "POST",
        url: `/erp/connections/${mockConnectionId}/sync`,
      });

      expect(response.statusCode).toBe(200);
      expect(ErpConnectionService.syncConnection).toHaveBeenCalledWith(
        mockConnectionId,
        mockTenantId,
        mockUserId,
      );
    });

    it("returns 400 when syncing an unsupported provider", async () => {
      vi.mocked(ErpConnectionService.syncConnection).mockResolvedValue({
        error: "PROVIDER_NOT_SUPPORTED",
        message: "ERP provider 'sage_300' is not fully implemented yet.",
      });

      const response = await app.inject({
        method: "POST",
        url: `/erp/connections/${mockConnectionId}/sync`,
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("PROVIDER_NOT_SUPPORTED");
    });
  });

  describe("Sync Logs & Conflict Resolution", () => {
    it("GET /erp/connections/:id/logs returns paginated logs", async () => {
      vi.mocked(ErpConnectionService.getSyncLogs).mockResolvedValue({
        data: {
          items: [
            { id: mockLogId, status: "failed", entityType: "invoice" },
          ] as any,
          meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        },
      });

      const response = await app.inject({
        method: "GET",
        url: `/erp/connections/${mockConnectionId}/logs?page=1&limit=10`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data.items).toHaveLength(1);
    });

    it("GET /erp/connections/sync-logs/:logId returns log detail", async () => {
      vi.mocked(ErpConnectionService.getSyncLogById).mockResolvedValue({
        data: {
          id: mockLogId,
          status: "conflict",
          entityType: "payment",
        } as any,
      });

      const response = await app.inject({
        method: "GET",
        url: `/erp/connections/sync-logs/${mockLogId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data.id).toBe(mockLogId);
    });

    it("POST /erp/connections/sync-logs/:logId/resolve resolves sync conflict", async () => {
      vi.mocked(ErpConnectionService.resolveSyncConflict).mockResolvedValue({
        data: {
          id: mockLogId,
          status: "resolved",
          resolvedAt: new Date(),
        } as any,
      });

      const response = await app.inject({
        method: "POST",
        url: `/erp/connections/sync-logs/${mockLogId}/resolve`,
        payload: {
          resolutionAction: "manual_override",
          resolutionNotes: "Overridden by finance admin",
        },
      });

      expect(response.statusCode).toBe(200);
      expect(ErpConnectionService.resolveSyncConflict).toHaveBeenCalledWith(
        mockLogId,
        mockTenantId,
        mockUserId,
        expect.objectContaining({ resolutionAction: "manual_override" }),
      );
    });
  });

  describe("Entity Mappings Endpoints", () => {
    it("GET /erp/connections/:id/mappings returns mappings", async () => {
      vi.mocked(ErpConnectionService.getEntityMappings).mockResolvedValue({
        data: [
          { id: mockMappingId, entityType: "cost_code", internalId: "cc-1" },
        ] as any,
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });

      const response = await app.inject({
        method: "GET",
        url: `/erp/connections/${mockConnectionId}/mappings`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data).toHaveLength(1);
    });

    it("POST /erp/connections/:id/mappings creates entity mapping", async () => {
      const payload = {
        entityType: "vendor",
        internalId: "vnd-123",
        externalId: "ext-vnd-456",
      };

      vi.mocked(ErpConnectionService.createEntityMapping).mockResolvedValue({
        data: { id: mockMappingId, ...payload } as any,
      });

      const response = await app.inject({
        method: "POST",
        url: `/erp/connections/${mockConnectionId}/mappings`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(ErpConnectionService.createEntityMapping).toHaveBeenCalledWith(
        mockConnectionId,
        mockTenantId,
        mockUserId,
        expect.objectContaining(payload),
      );
    });

    it("DELETE /erp/connections/mappings/:mappingId deletes mapping", async () => {
      vi.mocked(ErpConnectionService.deleteEntityMapping).mockResolvedValue({
        data: true,
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/erp/connections/mappings/${mockMappingId}`,
      });

      expect(response.statusCode).toBe(204);
      expect(ErpConnectionService.deleteEntityMapping).toHaveBeenCalledWith(
        mockMappingId,
        mockTenantId,
        mockUserId,
      );
    });
  });

  describe("POST /erp/webhooks/:provider", () => {
    it("handles valid webhook event", async () => {
      vi.mocked(ErpWebhookService.processWebhook).mockResolvedValue({
        data: { received: true, provider: "quickbooks_online", eventCount: 1 },
      });

      const response = await app.inject({
        method: "POST",
        url: "/erp/webhooks/quickbooks_online",
        headers: {
          "intuit-signature": "test-signature-123",
          "x-delivery-id": "del-123",
        },
        payload: {
          event: "invoice_created",
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data.received).toBe(true);
    });

    it("returns 401 when signature is unauthorized", async () => {
      vi.mocked(ErpWebhookService.processWebhook).mockRejectedValue(
        new Error("UNAUTHORIZED"),
      );

      const response = await app.inject({
        method: "POST",
        url: "/erp/webhooks/quickbooks_online",
        payload: { event: "test" },
      });

      expect(response.statusCode).toBe(401);
    });

    it("returns 400 when replay attack is detected", async () => {
      vi.mocked(ErpWebhookService.processWebhook).mockRejectedValue(
        new Error("REPLAY_ATTACK"),
      );

      const response = await app.inject({
        method: "POST",
        url: "/erp/webhooks/quickbooks_online",
        payload: { event: "test" },
      });

      expect(response.statusCode).toBe(400);
    });
  });
});
