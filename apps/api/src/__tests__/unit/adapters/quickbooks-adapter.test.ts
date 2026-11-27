/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { QuickBooksAdapter } from "@/modules/erp/adapters/quickbooks.adapter.js";
import type { ErpConnection } from "@pillar/database";

describe("QuickBooksAdapter Unit Tests", () => {
  const mockTenantId = "tenant-qb-1";
  const mockConnectionId = "conn-qb-1";
  const mockRealmId = "123456789";
  const mockAccessToken = "mock-access-token-123";
  const mockRefreshToken = "mock-refresh-token-456";

  let baseConnection: ErpConnection;
  let mockPrisma: any;
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    mockPrisma = {
      erpConnection: {
        update: vi.fn().mockResolvedValue({}),
      },
    };

    baseConnection = {
      id: mockConnectionId,
      tenantId: mockTenantId,
      provider: "quickbooks_online",
      displayName: "QuickBooks Online Test",
      status: "connected",
      credentials: JSON.stringify({
        realmId: mockRealmId,
        accessToken: mockAccessToken,
        refreshToken: mockRefreshToken,
        clientId: "client-id-abc",
        clientSecret: "client-secret-xyz",
        environment: "sandbox",
        tokenExpiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      }),
      refreshToken: mockRefreshToken,
      tokenExpiresAt: new Date(Date.now() + 3600 * 1000),
      webhookSecret: "wh-sec",
      syncConfig: {},
      lastSyncAt: null,
      lastSyncStatus: null,
      lastSyncItemCount: null,
      lastSyncErrorCount: null,
      connectedBy: "user-1",
      connectedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.clearAllMocks();
  });

  describe("testConnection", () => {
    it("returns true when CompanyInfo endpoint responds successfully", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          CompanyInfo: { Id: mockRealmId, CompanyName: "Acme Builders" },
        }),
      } as any);

      const adapter = new QuickBooksAdapter(baseConnection, mockPrisma);
      const isConnected = await adapter.testConnection();

      expect(isConnected).toBe(true);
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining(
          `/v3/company/${mockRealmId}/companyinfo/${mockRealmId}`,
        ),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: `Bearer ${mockAccessToken}`,
            Accept: "application/json",
          }),
        }),
      );
    });

    it("throws error when credentials lack realmId or accessToken", async () => {
      const brokenConnection = {
        ...baseConnection,
        credentials: JSON.stringify({}),
      };
      const adapter = new QuickBooksAdapter(brokenConnection, mockPrisma);

      await expect(adapter.testConnection()).rejects.toThrow(
        "Missing QuickBooks realmId or accessToken",
      );
    });

    it("throws descriptive error when QuickBooks API responds with fault", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        json: async () => ({
          Fault: {
            Error: [
              {
                Message: "Forbidden",
                Detail: "Insufficient permissions for company",
                code: "5000",
              },
            ],
          },
        }),
      } as any);

      const adapter = new QuickBooksAdapter(baseConnection, mockPrisma);
      await expect(adapter.testConnection()).rejects.toThrow(
        "QuickBooks API request failed: Forbidden: Insufficient permissions for company (code: 5000)",
      );
    });
  });

  describe("refreshAuth", () => {
    it("skips refresh when token is not expiring soon", async () => {
      globalThis.fetch = vi.fn();
      const adapter = new QuickBooksAdapter(baseConnection, mockPrisma);

      await adapter.refreshAuth();
      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(mockPrisma.erpConnection.update).not.toHaveBeenCalled();
    });

    it("calls Intuit OAuth2 token endpoint and updates credentials when forced or expired", async () => {
      const expiredConnection = {
        ...baseConnection,
        tokenExpiresAt: new Date(Date.now() - 1000), // already expired
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          access_token: "new-access-token-999",
          refresh_token: "new-refresh-token-888",
          expires_in: 3600,
        }),
      } as any);

      const adapter = new QuickBooksAdapter(expiredConnection, mockPrisma);
      await adapter.refreshAuth(true);

      expect(globalThis.fetch).toHaveBeenCalledWith(
        "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: expect.stringContaining("Basic "),
            "Content-Type": "application/x-www-form-urlencoded",
          }),
          body: expect.stringContaining("grant_type=refresh_token"),
        }),
      );

      expect(mockPrisma.erpConnection.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: mockConnectionId },
          data: expect.objectContaining({
            refreshToken: "new-refresh-token-888",
            credentials: expect.stringContaining("new-access-token-999"),
          }),
        }),
      );
    });

    it("throws descriptive error when token refresh endpoint fails", async () => {
      const expiredConnection = {
        ...baseConnection,
        tokenExpiresAt: new Date(Date.now() - 1000),
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => "invalid_grant: Refresh token expired",
      } as any);

      const adapter = new QuickBooksAdapter(expiredConnection, mockPrisma);
      await expect(adapter.refreshAuth(true)).rejects.toThrow(
        "QuickBooks OAuth token refresh failed (400): invalid_grant: Refresh token expired",
      );
    });
  });

  describe("pushExpense", () => {
    it("posts formatted Purchase payload to QuickBooks and returns Purchase.Id", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          Purchase: { Id: "qb-purchase-101" },
        }),
      } as any);

      const adapter = new QuickBooksAdapter(baseConnection, mockPrisma);
      const expense = {
        id: "exp-uuid-1",
        amount: 249.5,
        category: "Materials",
        vendor: "Home Depot",
        description: "Drywall screws and lumber",
        expenseDate: new Date("2026-05-15"),
      };

      const resultId = await adapter.pushExpense(expense);
      expect(resultId).toBe("qb-purchase-101");

      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining(`/v3/company/${mockRealmId}/purchase`),
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining('"PaymentType":"Cash"'),
        }),
      );

      const fetchCall = vi.mocked(globalThis.fetch).mock.calls[0]!;
      const parsedBody = JSON.parse(fetchCall[1]?.body as string);
      expect(parsedBody.TotalAmt).toBe(249.5);
      expect(parsedBody.TxnDate).toBe("2026-05-15");
      expect(parsedBody.EntityRef.name).toBe("Home Depot");
      expect(parsedBody.Line[0].DetailType).toBe(
        "AccountBasedExpenseLineDetail",
      );
      expect(
        parsedBody.Line[0].AccountBasedExpenseLineDetail.AccountRef.name,
      ).toBe("Materials");
      expect(parsedBody.PrivateNote).toContain("Pillar Expense ID: exp-uuid-1");
    });
  });

  describe("pullExpenses", () => {
    it("queries Purchases updated since date and transforms to ExternalExpense array", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          QueryResponse: {
            Purchase: [
              {
                Id: "qb-purchase-201",
                TotalAmt: 450,
                TxnDate: "2026-05-20",
                EntityRef: { name: "ABC Supply" },
                Line: [
                  {
                    Description: "Roofing shingles",
                    AccountBasedExpenseLineDetail: {
                      AccountRef: { name: "Roofing Materials" },
                    },
                  },
                ],
              },
            ],
          },
        }),
      } as any);

      const adapter = new QuickBooksAdapter(baseConnection, mockPrisma);
      const since = new Date("2026-05-01T00:00:00Z");
      const expenses = await adapter.pullExpenses(since);

      expect(expenses).toHaveLength(1);
      expect(expenses[0]).toEqual({
        id: "qb-purchase-201",
        amount: 450,
        date: "2026-05-20",
        category: "Roofing Materials",
        vendor: "ABC Supply",
        description: "Roofing shingles",
      });

      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining(`/v3/company/${mockRealmId}/query?query=`),
        expect.any(Object),
      );
    });
  });

  describe("pushPurchaseOrder", () => {
    it("posts formatted PurchaseOrder payload and returns PurchaseOrder.Id", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          PurchaseOrder: { Id: "qb-po-301" },
        }),
      } as any);

      const adapter = new QuickBooksAdapter(baseConnection, mockPrisma);
      const po = {
        id: "po-uuid-1",
        poNumber: "PO-2026-0042",
        totalAmount: 12500,
        vendorName: "Steel Dynamics",
        description: "Structural I-beams",
        orderDate: "2026-06-01",
      };

      const poId = await adapter.pushPurchaseOrder(po);
      expect(poId).toBe("qb-po-301");

      const fetchCall = vi.mocked(globalThis.fetch).mock.calls[0]!;
      const parsedBody = JSON.parse(fetchCall[1]?.body as string);
      expect(parsedBody.DocNumber).toBe("PO-2026-0042");
      expect(parsedBody.TotalAmt).toBe(12500);
      expect(parsedBody.VendorRef.name).toBe("Steel Dynamics");
      expect(parsedBody.Line[0].DetailType).toBe("ItemBasedExpenseLineDetail");
      expect(parsedBody.Memo).toContain("Pillar PO: PO-2026-0042");
    });
  });

  describe("pullPurchaseOrders", () => {
    it("queries PurchaseOrders and transforms to ExternalPO array", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          QueryResponse: {
            PurchaseOrder: [
              {
                Id: "qb-po-401",
                TotalAmt: 8900,
                POStatus: "Open",
                DocNumber: "PO-99",
                VendorRef: { name: "Concrete Corp" },
                TxnDate: "2026-06-10",
              },
            ],
          },
        }),
      } as any);

      const adapter = new QuickBooksAdapter(baseConnection, mockPrisma);
      const pos = await adapter.pullPurchaseOrders(new Date("2026-06-01"));

      expect(pos).toHaveLength(1);
      expect(pos[0]).toEqual({
        id: "qb-po-401",
        total: 8900,
        status: "Open",
        poNumber: "PO-99",
        vendorName: "Concrete Corp",
        orderDate: "2026-06-10",
      });
    });
  });

  describe("pushBudgetItem", () => {
    it("posts Account payload and returns Account.Id", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          Account: { Id: "qb-acc-501" },
        }),
      } as any);

      const adapter = new QuickBooksAdapter(baseConnection, mockPrisma);
      const accId = await adapter.pushBudgetItem({ name: "HVAC Installation" });
      expect(accId).toBe("qb-acc-501");

      const fetchCall = vi.mocked(globalThis.fetch).mock.calls[0]!;
      const parsedBody = JSON.parse(fetchCall[1]?.body as string);
      expect(parsedBody.Name).toBe("HVAC Installation");
      expect(parsedBody.AccountType).toBe("Expense");
      expect(parsedBody.Classification).toBe("Expense");
    });
  });

  describe("getChartOfAccounts", () => {
    it("queries active Accounts and maps to ExternalAccount array", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          QueryResponse: {
            Account: [
              {
                Id: "101",
                Name: "Operating Checking",
                AccountType: "Bank",
                Classification: "Asset",
                AcctNum: "1001",
              },
              {
                Id: "501",
                Name: "Subcontractor Labor",
                AccountType: "Expense",
                Classification: "Expense",
                AcctNum: "5001",
              },
            ],
          },
        }),
      } as any);

      const adapter = new QuickBooksAdapter(baseConnection, mockPrisma);
      const accounts = await adapter.getChartOfAccounts();

      expect(accounts).toHaveLength(2);
      expect(accounts[0]).toEqual({
        id: "101",
        name: "Operating Checking",
        type: "Bank",
        accountNumber: "1001",
        classification: "Asset",
      });
      expect(accounts[1]).toEqual({
        id: "501",
        name: "Subcontractor Labor",
        type: "Expense",
        accountNumber: "5001",
        classification: "Expense",
      });
    });
  });

  describe("401 Auto-Retry Flow", () => {
    it("automatically triggers refreshAuth and retries request once when receiving 401", async () => {
      let callCount = 0;
      globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("tokens/bearer")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              access_token: "refreshed-tok-777",
              refresh_token: "refreshed-ref-888",
              expires_in: 3600,
            }),
          };
        }

        callCount++;
        if (callCount === 1) {
          return {
            ok: false,
            status: 401,
            statusText: "Unauthorized",
          };
        }

        return {
          ok: true,
          status: 200,
          json: async () => ({
            CompanyInfo: { Id: mockRealmId, CompanyName: "Acme Recovered" },
          }),
        };
      });

      const adapter = new QuickBooksAdapter(baseConnection, mockPrisma);
      const result = await adapter.testConnection();

      expect(result).toBe(true);
      expect(callCount).toBe(2);
      expect(mockPrisma.erpConnection.update).toHaveBeenCalled();
    });
  });
});
