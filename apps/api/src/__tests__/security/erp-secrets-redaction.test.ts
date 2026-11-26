/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getConnections,
  getConnectionById,
  createConnection,
  updateConnection,
  sanitizeErpConnection,
} from "@/modules/erp/services/erp-connection.service.js";
import {
  auditMiddleware,
  redactSensitiveAuditData,
  type PrismaMiddlewareParams,
  type MiddlewareContext,
} from "@pillar/database";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { EventEmitter } from "node:events";

vi.mock("@pillar/database", async () => {
  const actual = await vi.importActual<any>("@pillar/database");
  return {
    ...actual,
    prisma: {
      erpConnection: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
      },
      activityLog: {
        create: vi.fn(),
      },
    },
  };
});

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
    generateListCacheKey: vi
      .fn()
      .mockReturnValue("mock-erp-connections-cache-key"),
  },
}));

describe("P0-06: Plaintext ERP Secrets Redaction in Cache, Responses, and Audit Logs", () => {
  const tenantId = "tenant-1111-1111-1111-111111111111";
  const userId = "user-2222-2222-2222-222222222222";
  const connectionId = "conn-3333-3333-3333-333333333333";

  const rawConnectionWithSecrets = {
    id: connectionId,
    tenantId,
    provider: "quickbooks_online",
    displayName: "QuickBooks Production",
    status: "connected",
    credentials:
      '{"realmId":"12345","accessToken":"eyRAW_ACCESS_TOKEN_SECRET"}',
    refreshToken: "raw_refresh_token_secret_xyz123",
    webhookSecret: "super_secret_webhook_verifier_key",
    syncConfig: { autoSync: true },
    lastSyncAt: new Date(),
    lastSyncStatus: "SUCCESS",
    lastSyncItemCount: 15,
    lastSyncErrorCount: 0,
    connectedBy: userId,
    connectedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("sanitizeErpConnection Unit Functionality", () => {
    it("strips raw credentials, refreshToken, and webhookSecret and adds boolean presence flags", () => {
      const sanitized = sanitizeErpConnection(rawConnectionWithSecrets);

      expect((sanitized as any).credentials).toBeUndefined();
      expect((sanitized as any).refreshToken).toBeUndefined();
      expect((sanitized as any).webhookSecret).toBeUndefined();

      expect(sanitized.hasCredentials).toBe(true);
      expect(sanitized.hasRefreshToken).toBe(true);
      expect(sanitized.hasWebhookSecret).toBe(true);

      expect(sanitized.displayName).toBe("QuickBooks Production");
      expect(sanitized.provider).toBe("quickbooks_online");
    });
  });

  describe("ErpConnectionService DTO and Cache Sanitization", () => {
    it("getConnections should return sanitized DTOs and store sanitized payload in Redis cache", async () => {
      vi.mocked(prisma.erpConnection.findMany).mockResolvedValue([
        rawConnectionWithSecrets,
      ] as any);
      vi.mocked(prisma.erpConnection.count).mockResolvedValue(1);

      const result = await getConnections(tenantId);

      // Verify response does not leak secrets
      const returnedItem = result.data[0] as any;
      expect(returnedItem.credentials).toBeUndefined();
      expect(returnedItem.refreshToken).toBeUndefined();
      expect(returnedItem.webhookSecret).toBeUndefined();
      expect(returnedItem.hasCredentials).toBe(true);

      // Verify Redis cache received sanitized items
      expect(cacheService.set).toHaveBeenCalledWith(
        "mock-erp-connections-cache-key",
        expect.objectContaining({
          data: [
            expect.not.objectContaining({
              credentials: expect.anything(),
              refreshToken: expect.anything(),
              webhookSecret: expect.anything(),
            }),
          ],
        }),
        300,
      );
    });

    it("getConnectionById should return sanitized DTO and store sanitized object in Redis cache", async () => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue(
        rawConnectionWithSecrets as any,
      );

      const result = await getConnectionById(connectionId, tenantId);

      expect("data" in result).toBe(true);
      if (!("data" in result)) throw new Error("Expected data in result");

      const item = result.data as any;
      expect(item.credentials).toBeUndefined();
      expect(item.refreshToken).toBeUndefined();
      expect(item.webhookSecret).toBeUndefined();
      expect(item.hasCredentials).toBe(true);
      expect(item.hasRefreshToken).toBe(true);
      expect(item.hasWebhookSecret).toBe(true);

      // Verify Redis cache set call received sanitized object
      expect(cacheService.set).toHaveBeenCalledWith(
        `erp-connection:${tenantId}:${connectionId}`,
        expect.not.objectContaining({
          credentials: expect.anything(),
          refreshToken: expect.anything(),
          webhookSecret: expect.anything(),
        }),
        300,
      );
    });

    it("createConnection should return sanitized DTO without secrets", async () => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.erpConnection.create).mockResolvedValue(
        rawConnectionWithSecrets as any,
      );
      vi.mocked(prisma.activityLog.create).mockResolvedValue({} as any);

      const result = await createConnection(tenantId, userId, {
        provider: "quickbooks_online",
        displayName: "New QB",
        credentials: "secret_creds",
        refreshToken: "secret_refresh",
        webhookSecret: "secret_hook",
      });

      expect("data" in result).toBe(true);
      if (!("data" in result)) throw new Error("Expected data in result");

      const item = result.data as any;
      expect(item.credentials).toBeUndefined();
      expect(item.refreshToken).toBeUndefined();
      expect(item.webhookSecret).toBeUndefined();
      expect(item.hasCredentials).toBe(true);
    });

    it("updateConnection should return sanitized DTO and redact secrets from activityLog changes", async () => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue(
        rawConnectionWithSecrets as any,
      );
      vi.mocked(prisma.erpConnection.update).mockResolvedValue(
        rawConnectionWithSecrets as any,
      );
      vi.mocked(prisma.activityLog.create).mockResolvedValue({} as any);

      const updatePayload = {
        displayName: "Renamed QB",
        credentials: "new_plain_credentials",
        refreshToken: "new_refresh_token",
        webhookSecret: "new_webhook_secret",
      };

      const result = await updateConnection(
        connectionId,
        tenantId,
        userId,
        updatePayload,
      );

      expect("data" in result).toBe(true);
      if (!("data" in result)) throw new Error("Expected data in result");

      const item = result.data as any;
      expect(item.credentials).toBeUndefined();
      expect(item.refreshToken).toBeUndefined();
      expect(item.webhookSecret).toBeUndefined();

      // Verify activityLog received [REDACTED] in changes
      expect(prisma.activityLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          userId,
          action: "updated",
          entityType: "erp_connection",
          entityId: connectionId,
          changes: {
            displayName: "Renamed QB",
            credentials: "[REDACTED]",
            refreshToken: "[REDACTED]",
            webhookSecret: "[REDACTED]",
          },
        }),
      });
    });
  });

  describe("Database Audit Middleware Secret Redaction", () => {
    it("redactSensitiveAuditData should recursively mask sensitive keys", () => {
      const input = {
        id: "123",
        credentials: "sensitive-creds",
        nested: {
          refreshToken: "secret-token",
          webhookSecret: "secret-hook",
          passwordHash: "bcrypt_hash_here",
          safeField: "safe value",
        },
        items: [
          { token: "abc", normal: 1 },
          { apiKey: "key-123", normal: 2 },
        ],
      };

      const output = redactSensitiveAuditData(input) as any;

      expect(output.credentials).toBe("[REDACTED]");
      expect(output.nested.refreshToken).toBe("[REDACTED]");
      expect(output.nested.webhookSecret).toBe("[REDACTED]");
      expect(output.nested.passwordHash).toBe("[REDACTED]");
      expect(output.nested.safeField).toBe("safe value");
      expect(output.items[0].token).toBe("[REDACTED]");
      expect(output.items[0].normal).toBe(1);
      expect(output.items[1].apiKey).toBe("[REDACTED]");
      expect(output.items[1].normal).toBe(2);
    });

    it("auditMiddleware should emit audit:log and mutation events with redacted sensitive fields", async () => {
      const mockEventEmitter = new EventEmitter();
      const emitSpy = vi.spyOn(mockEventEmitter, "emit");

      const rawRecord = {
        id: connectionId,
        provider: "quickbooks_online",
        credentials: "unencrypted_or_encrypted_secret",
        refreshToken: "raw_refresh_token",
        webhookSecret: "raw_webhook_secret",
      };

      const params: PrismaMiddlewareParams = {
        model: "ErpConnection",
        operation: "create",
        args: { data: rawRecord },
        query: vi.fn(),
        context: {
          tenantId,
          userId,
          dbEventEmitter: mockEventEmitter,
          tenantModels: ["ErpConnection"],
          softDeletableModels: ["ErpConnection"],
          captureOldData: false,
          basePrisma: {} as any,
          dbLogger: {
            info: vi.fn(),
            warn: vi.fn(),
            error: vi.fn(),
          },
        } as unknown as MiddlewareContext,
        opToRun: "create",
        operationWasRewritten: false,
      };

      const next = vi.fn().mockResolvedValue(rawRecord);

      await auditMiddleware(params, next);

      const auditLogCall = emitSpy.mock.calls.find(
        (call) => call[0] === "audit:log",
      );
      expect(auditLogCall).toBeDefined();

      const auditPayload = auditLogCall![1] as any;
      expect(auditPayload.newData.credentials).toBe("[REDACTED]");
      expect(auditPayload.newData.refreshToken).toBe("[REDACTED]");
      expect(auditPayload.newData.webhookSecret).toBe("[REDACTED]");
      expect(auditPayload.newData.provider).toBe("quickbooks_online");

      const mutationCall = emitSpy.mock.calls.find(
        (call) => call[0] === "mutation",
      );
      expect(mutationCall).toBeDefined();

      const mutationPayload = mutationCall![1] as any;
      expect(mutationPayload.newData.credentials).toBe("[REDACTED]");
      expect(mutationPayload.newData.refreshToken).toBe("[REDACTED]");
      expect(mutationPayload.newData.webhookSecret).toBe("[REDACTED]");
    });
  });
});
