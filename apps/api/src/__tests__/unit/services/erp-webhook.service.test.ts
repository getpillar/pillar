/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { processWebhook } from "@/modules/erp/services/erp-webhook.service.js";
import { prisma } from "@pillar/database";
import { redis } from "@/common/redis.js";
import { systemQueue } from "@/common/queues.js";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      erpConnection: {
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      erpSyncLog: {
        create: vi.fn(),
      },
    },
    tenantContext: {
      getStore: vi.fn().mockReturnValue(undefined),
      run: vi.fn((_ctx: any, fn: () => any) => fn()),
    },
    withSystemRlsBypass: vi.fn((fn: () => any) => fn()),
  };
});

vi.mock("@pillar/config", () => {
  return {
    securityConfig: {
      erpWebhookSecret: "test-global-webhook-secret-12345",
      encryptionKey: "test-encryption-key",
    },
  };
});

vi.mock("@/common/redis.js", () => ({
  redis: {
    set: vi.fn().mockResolvedValue("OK"),
  },
}));

vi.mock("@/common/queues.js", () => ({
  systemQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-reconcile-1" }),
  },
}));

describe("ERP Webhook Service (Task M-10: Webhook Verification, Replay Protection, & Sync Logs)", () => {
  const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  } as any;

  const testSecret = "test-global-webhook-secret-12345";
  const rawBody = JSON.stringify({
    eventNotifications: [
      {
        realmId: "123456789",
        dataChangeEvent: {
          entities: [{ name: "Invoice", id: "inv-999", operation: "Create" }],
        },
      },
    ],
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(redis.set).mockResolvedValue("OK" as any);
  });

  describe("Provider-Specific Signature Verification", () => {
    it("successfully verifies QuickBooks Online Base64 signature", async () => {
      const base64Sig = crypto
        .createHmac("sha256", testSecret)
        .update(rawBody)
        .digest("base64");

      const result = await processWebhook({
        provider: "quickbooks_online",
        signature: base64Sig,
        body: JSON.parse(rawBody),
        rawBody,
        logger: mockLogger,
      });

      expect(result).toEqual({
        data: {
          received: true,
          provider: "quickbooks_online",
          eventCount: 1,
        },
      });
    });

    it("successfully verifies Procore Hex signature", async () => {
      const procoreBody = JSON.stringify({
        resource_name: "Invoices",
        event_type: "create",
        id: 54321,
      });
      const hexSig = crypto
        .createHmac("sha256", testSecret)
        .update(procoreBody)
        .digest("hex");

      const result = await processWebhook({
        provider: "procore",
        signature: hexSig,
        body: JSON.parse(procoreBody),
        rawBody: procoreBody,
        logger: mockLogger,
      });

      expect(result).toEqual({
        data: {
          received: true,
          provider: "procore",
          eventCount: 1,
        },
      });
    });

    it("successfully verifies generic signature with sha256= prefix", async () => {
      const hexSig = crypto
        .createHmac("sha256", testSecret)
        .update(rawBody)
        .digest("hex");
      const prefixedSig = `sha256=${hexSig}`;

      const result = await processWebhook({
        provider: "custom",
        signature: prefixedSig,
        body: JSON.parse(rawBody),
        rawBody,
        logger: mockLogger,
      });

      expect(result.data.received).toBe(true);
    });

    it("rejects when signature does not match (UNAUTHORIZED)", async () => {
      const invalidSig = "invalid-signature-hex-1234567890abcdef";

      await expect(
        processWebhook({
          provider: "quickbooks_online",
          signature: invalidSig,
          body: JSON.parse(rawBody),
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");

      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ provider: "quickbooks_online" }),
        "Invalid webhook signature received.",
      );
    });

    it("rejects when signature header is missing (UNAUTHORIZED)", async () => {
      await expect(
        processWebhook({
          provider: "quickbooks_online",
          signature: undefined,
          body: JSON.parse(rawBody),
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");
    });

    it("rejects when rawBody is missing (UNAUTHORIZED)", async () => {
      await expect(
        processWebhook({
          provider: "quickbooks_online",
          signature: "some-sig",
          body: {},
          rawBody: undefined,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");
    });
  });

  describe("Provider Validation", () => {
    it("rejects unknown ERP provider with INVALID_PROVIDER", async () => {
      await expect(
        processWebhook({
          provider: "unsupported_erp",
          signature: "sig",
          body: {},
          rawBody: "{}",
          logger: mockLogger,
        }),
      ).rejects.toThrow("INVALID_PROVIDER");
    });
  });

  describe("Replay Attack Protection", () => {
    it("accepts request with recent timestamp (within 5 minutes)", async () => {
      const recentTimestamp = String(Date.now() - 60 * 1000); // 1 min ago
      const hexSig = crypto
        .createHmac("sha256", testSecret)
        .update(rawBody)
        .digest("hex");

      const result = await processWebhook({
        provider: "sage_300",
        signature: hexSig,
        timestamp: recentTimestamp,
        body: JSON.parse(rawBody),
        rawBody,
        logger: mockLogger,
      });

      expect(result.data.received).toBe(true);
    });

    it("rejects request with expired timestamp older than 5 minutes (REPLAY_ATTACK)", async () => {
      const expiredTimestamp = String(Date.now() - 10 * 60 * 1000); // 10 min ago
      const hexSig = crypto
        .createHmac("sha256", testSecret)
        .update(rawBody)
        .digest("hex");

      await expect(
        processWebhook({
          provider: "sage_300",
          signature: hexSig,
          timestamp: expiredTimestamp,
          body: JSON.parse(rawBody),
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("REPLAY_ATTACK");
    });

    it("rejects duplicate delivery when Redis deduplication key already exists (REPLAY_ATTACK)", async () => {
      vi.mocked(redis.set).mockResolvedValue(null as any); // NX failed

      const hexSig = crypto
        .createHmac("sha256", testSecret)
        .update(rawBody)
        .digest("hex");

      await expect(
        processWebhook({
          provider: "sage_300",
          signature: hexSig,
          body: JSON.parse(rawBody),
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("REPLAY_ATTACK");
    });

    it("uses deliveryId in Redis deduplication key when deliveryId is provided", async () => {
      const deliveryId = "deliv-evt-8888";
      const hexSig = crypto
        .createHmac("sha256", testSecret)
        .update(rawBody)
        .digest("hex");

      const result = await processWebhook({
        provider: "procore",
        signature: hexSig,
        deliveryId,
        body: JSON.parse(rawBody),
        rawBody,
        logger: mockLogger,
      });

      expect(result.data.received).toBe(true);
      expect(redis.set).toHaveBeenCalledWith(
        `webhook:dedup:procore:${deliveryId}`,
        "1",
        "EX",
        86400,
        "NX",
      );
    });

    it("uses SHA-256 digest of signature in Redis deduplication key when deliveryId is absent", async () => {
      const hexSig = crypto
        .createHmac("sha256", testSecret)
        .update(rawBody)
        .digest("hex");
      const expectedDigest = crypto
        .createHash("sha256")
        .update(hexSig)
        .digest("hex");

      const result = await processWebhook({
        provider: "sage_300",
        signature: hexSig,
        body: JSON.parse(rawBody),
        rawBody,
        logger: mockLogger,
      });

      expect(result.data.received).toBe(true);
      expect(redis.set).toHaveBeenCalledWith(
        `webhook:dedup:sage_300:${expectedDigest}`,
        "1",
        "EX",
        86400,
        "NX",
      );
    });
  });

  describe("Connection-Specific Secret & Sync Log Ingestion", () => {
    it("uses connection-specific webhookSecret, creates ErpSyncLog, and dispatches BullMQ reconciliation", async () => {
      const connectionSecret = "custom-connection-secret-999";
      const connectionId = "conn-uuid-123";
      const tenantId = "tenant-uuid-456";

      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue({
        id: connectionId,
        tenantId,
        webhookSecret: connectionSecret,
      } as any);

      vi.mocked(prisma.erpSyncLog.create).mockResolvedValue({} as any);
      vi.mocked(prisma.erpConnection.update).mockResolvedValue({} as any);

      const customSig = crypto
        .createHmac("sha256", connectionSecret)
        .update(rawBody)
        .digest("base64");

      const result = await processWebhook({
        provider: "quickbooks_online",
        signature: customSig,
        connectionId,
        tenantId,
        body: JSON.parse(rawBody),
        rawBody,
        logger: mockLogger,
      });

      expect(result.data.received).toBe(true);

      expect(prisma.erpSyncLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          erpConnectionId: connectionId,
          syncType: "webhook",
          direction: "pull",
          entityType: "invoice",
          status: "success",
        }),
      });

      expect(prisma.erpConnection.update).toHaveBeenCalledWith({
        where: { id: connectionId },
        data: expect.objectContaining({
          lastSyncStatus: "success",
          lastSyncItemCount: 1,
        }),
      });

      expect(systemQueue.add).toHaveBeenCalledWith(
        "reconcile-erp-webhook",
        expect.objectContaining({
          tenantId,
          erpConnectionId: connectionId,
          provider: "quickbooks_online",
          entityType: "invoice",
        }),
      );
    });
  });
});
