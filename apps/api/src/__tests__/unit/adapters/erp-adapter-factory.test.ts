import { describe, it, expect } from "vitest";
import type { ErpConnection } from "@pillar/database";
import {
  createErpAdapter,
  UnsupportedErpProviderError,
} from "@/modules/erp/adapters/adapter-factory.js";
import { QuickBooksAdapter } from "@/modules/erp/adapters/quickbooks.adapter.js";

describe("ERP Adapter Factory", () => {
  const baseConnection: ErpConnection = {
    id: "conn-123",
    tenantId: "tenant-123",
    provider: "quickbooks_online",
    displayName: "QuickBooks Integration",
    status: "connected",
    credentials: JSON.stringify({ realmId: "123", accessToken: "tok" }),
    refreshToken: "ref-tok",
    tokenExpiresAt: null,
    webhookSecret: "sec",
    syncConfig: {},
    lastSyncAt: null,
    lastSyncStatus: null,
    lastSyncItemCount: null,
    lastSyncErrorCount: null,
    connectedBy: "user-123",
    connectedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  it("creates a QuickBooksAdapter instance for quickbooks_online", () => {
    const adapter = createErpAdapter(baseConnection);
    expect(adapter).toBeInstanceOf(QuickBooksAdapter);
  });

  it.each(["sage_300", "procore", "xero", "custom"] as const)(
    "throws UnsupportedErpProviderError for coming-soon provider: %s",
    (provider) => {
      const conn = { ...baseConnection, provider };
      expect(() => createErpAdapter(conn as ErpConnection)).toThrow(
        UnsupportedErpProviderError,
      );

      try {
        createErpAdapter(conn as ErpConnection);
      } catch (err) {
        expect(err).toBeInstanceOf(UnsupportedErpProviderError);
        const typedErr = err as UnsupportedErpProviderError;
        expect(typedErr.code).toBe("PROVIDER_NOT_IMPLEMENTED");
        expect(typedErr.provider).toBe(provider);
        expect(typedErr.message).toContain(
          `Provider ${provider} is not fully implemented yet.`,
        );
      }
    },
  );

  it("throws generic error for completely unknown provider", () => {
    const conn = {
      ...baseConnection,
      provider: "netsuite" as unknown as ErpConnection["provider"],
    };
    expect(() => createErpAdapter(conn)).toThrow("Unknown provider netsuite");
  });
});
