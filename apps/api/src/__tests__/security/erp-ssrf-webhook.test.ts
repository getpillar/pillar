/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import fastifyRawBody from "fastify-raw-body";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { prisma } from "@pillar/database";
import { errorHandler } from "@/plugins/error.plugin.js";
import { erpConnectionRoutes } from "@/modules/erp/routes/erp-connection.routes.js";
import { erpWebhookRoutes } from "@/modules/erp/routes/erp-webhook.routes.js";
import { QuickBooksAdapter } from "@/modules/erp/adapters/quickbooks.adapter.js";
import {
  assertSafeErpOutboundUrl,
  isBlockedIpAddress,
  SsrfValidationError,
} from "@/common/utils/ssrf.util.js";

const mockDnsLookup = vi.hoisted(() => vi.fn());

vi.mock("node:dns/promises", () => ({
  lookup: mockDnsLookup,
}));

vi.mock("@pillar/database", async () => {
  const actual = await vi.importActual<any>("@pillar/database");
  return {
    ...actual,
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
      erpConnection: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      erpSyncLog: {
        create: vi.fn(),
      },
      activityLog: {
        create: vi.fn(),
      },
    },
    tenantContext: {
      getStore: vi.fn().mockReturnValue(undefined),
      run: vi.fn((_ctx: unknown, fn: () => unknown) => fn()),
    },
    withSystemRlsBypass: vi.fn((fn: () => unknown) => fn()),
  };
});

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
    generateListCacheKey: vi.fn().mockReturnValue("mock-erp-sec-cache"),
  },
}));

vi.mock("@/common/redis.js", () => ({
  redis: {
    set: vi.fn().mockResolvedValue("OK"),
    get: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(1),
    incr: vi.fn().mockResolvedValue(1),
    pexpire: vi.fn().mockResolvedValue(1),
  },
}));

vi.mock("@/common/queues.js", () => ({
  systemQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-1" }),
  },
}));

describe("SEC-05: ERP SSRF Prevention & Webhook Replay / Cross-Tenant Binding", () => {
  const TENANT_A = "11111111-1111-4111-8111-111111111111";
  const TENANT_B = "22222222-2222-4222-8222-222222222222";
  const USER_ADMIN = "33333333-3333-4333-8333-333333333333";
  const CONN_A = "44444444-4444-4444-8444-444444444444";

  let app: FastifyInstance;
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDnsLookup.mockResolvedValue([{ address: "34.117.59.81", family: 4 }]);
    mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        CompanyInfo: { Id: "123456", CompanyName: "Acme" },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(fastifyRawBody, {
      field: "rawBody",
      global: false,
      encoding: "utf8",
      runFirst: true,
    });
    await app.register(errorHandler);
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);
    app.decorate("requireIdempotency", async () => {});
    app.addHook("onRequest", async (req: any) => {
      req.tenantId = TENANT_A;
      req.userId = USER_ADMIN;
      req.userRole = Role.Admin;
      req.userPermissions = [];
    });

    await app.register(erpConnectionRoutes, {
      prefix: "/api/v1/erp/connections",
    });
    await app.register(erpWebhookRoutes, {
      prefix: "/api/v1/erp/webhooks",
    });
    await app.ready();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("SSRF Protection in QuickBooksAdapter & SSRF Utility", () => {
    it.each([
      "http://169.254.169.254/latest/meta-data/",
      "https://169.254.169.254",
      "http://127.0.0.1:4100",
      "https://127.0.0.1",
      "http://pillar-ai:4100",
      "http://redis:6379",
      "https://evil-quickbooks.api.intuit.com",
      "https://quickbooks.api.intuit.com.attacker.test",
      "http://quickbooks.api.intuit.com",
      "https://quickbooks.api.intuit.com:8443",
      "https://user:pass@quickbooks.api.intuit.com",
      "https://quickbooks.api.intuit.com/override",
      "https://[::1]",
    ])(
      "blocks SSRF / non-allowlisted baseUrl %s before socket creation",
      async (maliciousBaseUrl) => {
        const adapter = new QuickBooksAdapter({
          id: CONN_A,
          tenantId: TENANT_A,
          provider: "quickbooks_online",
          displayName: "Malicious QB",
          status: "disconnected",
          credentials: JSON.stringify({
            realmId: "123456",
            accessToken: "secret-bearer-token",
            baseUrl: maliciousBaseUrl,
          }),
          refreshToken: null,
          tokenExpiresAt: null,
          webhookSecret: null,
          syncConfig: {},
          lastSyncAt: null,
          lastSyncStatus: null,
          lastSyncItemCount: null,
          lastSyncErrorCount: null,
          connectedBy: USER_ADMIN,
          connectedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
        } as any);

        await expect(adapter.testConnection()).rejects.toThrow(
          SsrfValidationError,
        );
        expect(mockFetch).not.toHaveBeenCalled();
      },
    );

    it("blocks DNS rebinding when allowlisted host resolves to IMDS or private/loopback IPs", async () => {
      for (const internalIp of [
        "169.254.169.254",
        "127.0.0.1",
        "10.0.0.12",
        "172.18.0.4",
        "192.168.1.10",
        "::1",
        "::ffff:169.254.169.254",
        "fe80::1",
        "fd00::1",
      ]) {
        expect(isBlockedIpAddress(internalIp)).toBe(true);
        mockDnsLookup.mockResolvedValueOnce([
          { address: internalIp, family: 4 },
        ]);

        await expect(
          assertSafeErpOutboundUrl("https://quickbooks.api.intuit.com", {
            provider: "quickbooks_online",
            purpose: "api",
          }),
        ).rejects.toThrow(SsrfValidationError);
      }

      mockDnsLookup.mockResolvedValueOnce([
        { address: "169.254.169.254", family: 4 },
      ]);
      const adapter = new QuickBooksAdapter({
        id: CONN_A,
        tenantId: TENANT_A,
        provider: "quickbooks_online",
        displayName: "QB Rebind",
        status: "disconnected",
        credentials: JSON.stringify({
          realmId: "123456",
          accessToken: "tok",
          environment: "production",
        }),
      } as any);

      await expect(adapter.testConnection()).rejects.toThrow(
        SsrfValidationError,
      );
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("rejects realmId path traversal and enforces redirect: manual on valid QuickBooks calls", async () => {
      const traversalAdapter = new QuickBooksAdapter({
        id: CONN_A,
        tenantId: TENANT_A,
        provider: "quickbooks_online",
        displayName: "QB Traversal",
        status: "disconnected",
        credentials: JSON.stringify({
          realmId: "123/../../admin",
          accessToken: "tok",
        }),
      } as any);

      await expect(traversalAdapter.testConnection()).rejects.toThrow(
        /realmId/i,
      );
      expect(mockFetch).not.toHaveBeenCalled();

      const validAdapter = new QuickBooksAdapter({
        id: CONN_A,
        tenantId: TENANT_A,
        provider: "quickbooks_online",
        displayName: "QB Valid",
        status: "connected",
        credentials: JSON.stringify({
          realmId: "9130357890",
          accessToken: "valid-token",
          baseUrl: "https://sandbox-quickbooks.api.intuit.com/",
        }),
      } as any);

      const ok = await validAdapter.testConnection();
      expect(ok).toBe(true);
      expect(mockFetch).toHaveBeenCalledWith(
        "https://sandbox-quickbooks.api.intuit.com/v3/company/9130357890/companyinfo/9130357890?minorversion=65",
        expect.objectContaining({
          redirect: "manual",
        }),
      );
    });

    it("rejects SSRF baseUrl at POST and PATCH /api/v1/erp/connections before DB write", async () => {
      const createRes = await app.inject({
        method: "POST",
        url: "/api/v1/erp/connections",
        payload: {
          provider: "quickbooks_online",
          displayName: "SSRF Attempt",
          credentials: JSON.stringify({
            realmId: "12345",
            accessToken: "tok",
            baseUrl: "http://169.254.169.254/latest/meta-data/",
          }),
        },
      });
      expect(createRes.statusCode).toBe(400);
      expect(createRes.json().error.code).toBe("INVALID_CREDENTIALS");
      expect(prisma.erpConnection.create).not.toHaveBeenCalled();

      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValueOnce({
        id: CONN_A,
        tenantId: TENANT_A,
        provider: "quickbooks_online",
        displayName: "Existing QB",
        deletedAt: null,
      } as any);

      const patchRes = await app.inject({
        method: "PATCH",
        url: `/api/v1/erp/connections/${CONN_A}`,
        payload: {
          credentials: JSON.stringify({
            realmId: "12345",
            accessToken: "tok",
            baseUrl: "http://127.0.0.1:4100",
          }),
        },
      });
      expect(patchRes.statusCode).toBe(400);
      expect(patchRes.json().error.code).toBe("INVALID_CREDENTIALS");
      expect(prisma.erpConnection.update).not.toHaveBeenCalled();
    });
  });

  describe("ERP Webhook Timestamp, Tenant Binding & Secret Enforcement", () => {
    const connSecret = "tenant-a-conn-webhook-secret-xyz";
    const payload = {
      eventNotifications: [
        {
          realmId: "9130357890",
          dataChangeEvent: {
            entities: [{ name: "Invoice", id: "inv-101", operation: "Create" }],
          },
        },
      ],
    };
    const rawBody = JSON.stringify(payload);

    it("returns 401 when webhook timestamp header is omitted or malformed", async () => {
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValue({
        id: CONN_A,
        tenantId: TENANT_A,
        webhookSecret: connSecret,
      } as any);

      const sig = crypto
        .createHmac("sha256", connSecret)
        .update(rawBody)
        .digest("base64");

      const missingTsRes = await app.inject({
        method: "POST",
        url: `/api/v1/erp/webhooks/quickbooks_online?connectionId=${CONN_A}&tenantId=${TENANT_A}`,
        headers: {
          "intuit-signature": sig,
          "content-type": "application/json",
        },
        payload: rawBody,
      });
      expect(missingTsRes.statusCode).toBe(401);

      const malformedTsRes = await app.inject({
        method: "POST",
        url: `/api/v1/erp/webhooks/quickbooks_online?connectionId=${CONN_A}&tenantId=${TENANT_A}`,
        headers: {
          "intuit-signature": sig,
          "x-erp-timestamp": "invalid-ts",
          "content-type": "application/json",
        },
        payload: rawBody,
      });
      expect(malformedTsRes.statusCode).toBe(401);
    });

    it("returns 401 on cross-tenant (connectionId, tenantId) mismatch and accepts valid fresh tenant-bound webhook", async () => {
      const sig = crypto
        .createHmac("sha256", connSecret)
        .update(rawBody)
        .digest("base64");
      const nowTs = String(Date.now());

      // Cross-tenant query: CONN_A belongs to TENANT_A, caller claims TENANT_B
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValueOnce(null);
      const crossTenantRes = await app.inject({
        method: "POST",
        url: `/api/v1/erp/webhooks/quickbooks_online?connectionId=${CONN_A}&tenantId=${TENANT_B}`,
        headers: {
          "intuit-signature": sig,
          "x-erp-timestamp": nowTs,
          "content-type": "application/json",
        },
        payload: rawBody,
      });
      expect(crossTenantRes.statusCode).toBe(401);

      // Valid matching connection & tenant succeeds with 200
      vi.mocked(prisma.erpConnection.findFirst).mockResolvedValueOnce({
        id: CONN_A,
        tenantId: TENANT_A,
        webhookSecret: connSecret,
      } as any);
      vi.mocked(prisma.erpSyncLog.create).mockResolvedValueOnce({} as any);
      vi.mocked(prisma.erpConnection.update).mockResolvedValueOnce({} as any);

      const validRes = await app.inject({
        method: "POST",
        url: `/api/v1/erp/webhooks/quickbooks_online?connectionId=${CONN_A}&tenantId=${TENANT_A}`,
        headers: {
          "intuit-signature": sig,
          "x-erp-timestamp": nowTs,
          "intuit-event-id": "evt-valid-1",
          "content-type": "application/json",
        },
        payload: rawBody,
      });
      expect(validRes.statusCode).toBe(200);
      expect(validRes.json().data.received).toBe(true);
    });
  });
});
