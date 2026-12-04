import type {
  ErpAdapter,
  ExternalExpense,
  ExternalPO,
  ExternalAccount,
} from "@/modules/erp/adapters/erp-adapter.interface.js";
import type { ErpConnection, PrismaClient } from "@pillar/database";
import { decryptField } from "@pillar/database";
import { logger } from "@/common/logger.js";
import {
  assertAllowedErpBaseUrlSync,
  assertSafeErpOutboundUrl,
} from "@/common/utils/ssrf.util.js";

const VALID_REALM_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

export interface QuickBooksCredentials {
  realmId: string;
  accessToken: string;
  refreshToken?: string;
  clientId?: string;
  clientSecret?: string;
  environment?: "sandbox" | "production";
  baseUrl?: string;
  tokenExpiresAt?: Date;
}

export interface QuickBooksQueryResponse<T> {
  QueryResponse?: {
    [key: string]: unknown;
    maxResults?: number;
    startPosition?: number;
    totalCount?: number;
  } & {
    Purchase?: T[];
    PurchaseOrder?: T[];
    Account?: T[];
  };
}

export class QuickBooksAdapter implements ErpAdapter {
  constructor(
    private connection: ErpConnection,
    private prisma?: PrismaClient,
  ) {}

  private getCredentials(): QuickBooksCredentials {
    let parsed: Record<string, unknown> = {};

    if (this.connection.credentials) {
      try {
        const decrypted = decryptField(this.connection.credentials);
        parsed =
          typeof decrypted === "string" ? JSON.parse(decrypted) : decrypted;
      } catch {
        try {
          parsed = JSON.parse(this.connection.credentials);
        } catch {
          parsed = {};
        }
      }
    }

    const refreshToken =
      (this.connection.refreshToken
        ? decryptField(this.connection.refreshToken)
        : undefined) || (parsed.refreshToken as string | undefined);

    let tokenExpiresAt: Date | undefined;
    if (this.connection.tokenExpiresAt) {
      tokenExpiresAt = new Date(this.connection.tokenExpiresAt);
    } else if (parsed.tokenExpiresAt) {
      tokenExpiresAt = new Date(parsed.tokenExpiresAt as string);
    }

    return {
      realmId: (parsed.realmId as string) || (parsed.companyId as string) || "",
      accessToken: (parsed.accessToken as string) || "",
      refreshToken,
      clientId:
        (parsed.clientId as string) || process.env.QUICKBOOKS_CLIENT_ID || "",
      clientSecret:
        (parsed.clientSecret as string) ||
        process.env.QUICKBOOKS_CLIENT_SECRET ||
        "",
      environment:
        (parsed.environment as "sandbox" | "production") ||
        (process.env.QUICKBOOKS_ENVIRONMENT as "sandbox" | "production") ||
        "sandbox",
      baseUrl: (parsed.baseUrl as string) || undefined,
      tokenExpiresAt,
    };
  }

  private assertValidRealmId(realmId: string): string {
    if (!VALID_REALM_ID_REGEX.test(realmId)) {
      throw new Error("Invalid QuickBooks realmId format");
    }
    return realmId;
  }

  private getBaseUrl(creds: QuickBooksCredentials): string {
    if (creds.baseUrl) {
      return assertAllowedErpBaseUrlSync(creds.baseUrl, {
        provider: "quickbooks_online",
        purpose: "api",
      });
    }
    return creds.environment === "production"
      ? "https://quickbooks.api.intuit.com"
      : "https://sandbox-quickbooks.api.intuit.com";
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
    isRetry = false,
  ): Promise<T> {
    const creds = this.getCredentials();
    const rawBaseUrl = this.getBaseUrl(creds);
    const safeBaseUrl = await assertSafeErpOutboundUrl(rawBaseUrl, {
      provider: "quickbooks_online",
      purpose: "api",
    });
    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    if (cleanEndpoint.includes("://") || cleanEndpoint.startsWith("//")) {
      throw new Error("Invalid QuickBooks API endpoint path");
    }
    const url = `${safeBaseUrl}${cleanEndpoint}`;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${creds.accessToken}`,
      Accept: "application/json",
      ...(options.headers as Record<string, string>),
    };

    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }

    const response = await fetch(url, {
      ...options,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
    });

    if (response.status === 401 && !isRetry && creds.refreshToken) {
      logger.info(
        { connectionId: this.connection.id },
        "[QuickBooksAdapter] Received 401 Unauthorized, attempting token refresh",
      );
      try {
        await this.refreshAuth(true);
        return this.request<T>(endpoint, options, true);
      } catch (refreshErr) {
        logger.error(
          { refreshErr, connectionId: this.connection.id },
          "[QuickBooksAdapter] Automatic token refresh on 401 failed",
        );
      }
    }

    if (!response.ok) {
      let errorDetail = `Status ${response.status} ${response.statusText}`;
      try {
        const errorJson = (await response.json()) as {
          Fault?: {
            Error?: Array<{ Message?: string; Detail?: string; code?: string }>;
          };
          message?: string;
        };

        if (errorJson?.Fault?.Error?.[0]) {
          const err = errorJson.Fault.Error[0];
          errorDetail = `${err.Message || "Fault"}: ${err.Detail || ""} (code: ${err.code || "unknown"})`;
        } else if (errorJson?.message) {
          errorDetail = errorJson.message;
        }
      } catch {
        try {
          const text = await response.text();
          if (text) errorDetail = text.slice(0, 300);
        } catch {
          // ignore parsing error
        }
      }
      throw new Error(`QuickBooks API request failed: ${errorDetail}`);
    }

    return (await response.json()) as T;
  }

  async testConnection(): Promise<boolean> {
    const creds = this.getCredentials();
    if (!creds.realmId || !creds.accessToken) {
      throw new Error(
        "Missing QuickBooks realmId or accessToken in credentials",
      );
    }

    const realmId = this.assertValidRealmId(creds.realmId);
    const endpoint = `/v3/company/${realmId}/companyinfo/${realmId}?minorversion=65`;
    const result = await this.request<{
      CompanyInfo?: { CompanyName?: string; Id?: string };
    }>(endpoint, { method: "GET" });

    return Boolean(
      result && (result.CompanyInfo || Object.keys(result).length > 0),
    );
  }

  async refreshAuth(force = false): Promise<void> {
    const creds = this.getCredentials();
    if (!creds.refreshToken) {
      return;
    }

    if (
      !force &&
      creds.tokenExpiresAt instanceof Date &&
      !isNaN(creds.tokenExpiresAt.getTime())
    ) {
      const fiveMinutesMs = 5 * 60 * 1000;
      if (creds.tokenExpiresAt.getTime() - Date.now() > fiveMinutesMs) {
        return;
      }
    }

    if (!creds.clientId || !creds.clientSecret) {
      return;
    }

    const tokenUrl = await assertSafeErpOutboundUrl(
      "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer",
      {
        provider: "quickbooks_online",
        purpose: "oauth",
        allowBasePath: true,
      },
    );
    const authHeader = `Basic ${Buffer.from(
      `${creds.clientId}:${creds.clientSecret}`,
    ).toString("base64")}`;

    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: creds.refreshToken,
    });

    const response = await fetch(tokenUrl, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      throw new Error(
        `QuickBooks OAuth token refresh failed (${response.status}): ${errorBody}`,
      );
    }

    const tokenData = (await response.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    };

    const newAccessToken = tokenData.access_token;
    const newRefreshToken = tokenData.refresh_token || creds.refreshToken;
    const newExpiresAt = new Date(Date.now() + tokenData.expires_in * 1000);

    const updatedCreds = {
      ...creds,
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      tokenExpiresAt: newExpiresAt.toISOString(),
    };

    this.connection.credentials = JSON.stringify(updatedCreds);
    this.connection.refreshToken = newRefreshToken;
    this.connection.tokenExpiresAt = newExpiresAt;

    if (this.prisma) {
      await this.prisma.erpConnection.update({
        where: { id: this.connection.id },
        data: {
          credentials: JSON.stringify(updatedCreds),
          refreshToken: newRefreshToken,
          tokenExpiresAt: newExpiresAt,
        },
      });
    }

    logger.info(
      { connectionId: this.connection.id },
      "[QuickBooksAdapter] OAuth access token refreshed successfully",
    );
  }

  async pushExpense(expense: unknown): Promise<string> {
    const creds = this.getCredentials();
    if (!creds.realmId) {
      throw new Error("Missing QuickBooks realmId in credentials");
    }
    const realmId = this.assertValidRealmId(creds.realmId);

    const exp = (expense || {}) as Record<string, unknown>;
    const rawAmount = exp.amount;
    const amount =
      typeof rawAmount === "number"
        ? rawAmount
        : typeof rawAmount === "object" &&
            rawAmount !== null &&
            "toNumber" in rawAmount
          ? (rawAmount as { toNumber(): number }).toNumber()
          : Number(rawAmount || 0);

    const expenseDate =
      exp.expenseDate instanceof Date
        ? exp.expenseDate.toISOString().slice(0, 10)
        : typeof exp.expenseDate === "string"
          ? exp.expenseDate.slice(0, 10)
          : new Date().toISOString().slice(0, 10);

    const vendorName = (exp.vendor as string) || "Vendor";
    const category = (exp.category as string) || "Expense";
    const description = (exp.description as string) || `Expense: ${category}`;

    const payload = {
      PaymentType: "Cash",
      AccountRef: {
        name: "Checking",
        value: "1",
      },
      TxnDate: expenseDate,
      TotalAmt: amount,
      Line: [
        {
          Amount: amount,
          DetailType: "AccountBasedExpenseLineDetail",
          AccountBasedExpenseLineDetail: {
            AccountRef: {
              name: category,
              value: "1",
            },
          },
          Description: description,
        },
      ],
      EntityRef: {
        name: vendorName,
        type: "Vendor",
      },
      PrivateNote: `Pillar Expense ID: ${exp.id || ""}`,
    };

    const endpoint = `/v3/company/${realmId}/purchase?minorversion=65`;
    const result = await this.request<{ Purchase?: { Id: string } }>(endpoint, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    const purchaseId = result?.Purchase?.Id;
    if (!purchaseId) {
      throw new Error("QuickBooks Purchase creation returned no Id");
    }

    return String(purchaseId);
  }

  async pullExpenses(since: Date): Promise<ExternalExpense[]> {
    const creds = this.getCredentials();
    if (!creds.realmId) {
      return [];
    }
    const realmId = this.assertValidRealmId(creds.realmId);

    const sinceIso = since.toISOString();
    const query = `SELECT * FROM Purchase WHERE MetaData.LastUpdatedTime > '${sinceIso}' MAXRESULTS 100`;
    const endpoint = `/v3/company/${realmId}/query?query=${encodeURIComponent(query)}&minorversion=65`;

    const result = await this.request<
      QuickBooksQueryResponse<{
        Id: string;
        TotalAmt?: number;
        TxnDate?: string;
        Line?: Array<{
          Description?: string;
          AccountBasedExpenseLineDetail?: {
            AccountRef?: { name?: string; value?: string };
          };
        }>;
        EntityRef?: { name?: string; value?: string };
        PrivateNote?: string;
        MetaData?: { CreateTime?: string; LastUpdatedTime?: string };
      }>
    >(endpoint, { method: "GET" });

    const purchases = result?.QueryResponse?.Purchase || [];
    return purchases.map((p) => {
      const line = p.Line?.[0];
      const category =
        line?.AccountBasedExpenseLineDetail?.AccountRef?.name || "Expense";
      const description = line?.Description || p.PrivateNote || "";
      return {
        id: String(p.Id),
        amount: Number(p.TotalAmt || 0),
        date: p.TxnDate || p.MetaData?.CreateTime || new Date().toISOString(),
        category,
        vendor: p.EntityRef?.name,
        description,
      };
    });
  }

  async pushPurchaseOrder(po: unknown): Promise<string> {
    const creds = this.getCredentials();
    if (!creds.realmId) {
      throw new Error("Missing QuickBooks realmId in credentials");
    }
    const realmId = this.assertValidRealmId(creds.realmId);

    const p = (po || {}) as Record<string, unknown>;
    const rawTotal = p.totalAmount || p.subtotal;
    const totalAmount =
      typeof rawTotal === "number"
        ? rawTotal
        : typeof rawTotal === "object" &&
            rawTotal !== null &&
            "toNumber" in rawTotal
          ? (rawTotal as { toNumber(): number }).toNumber()
          : Number(rawTotal || 0);

    const orderDate =
      p.orderDate instanceof Date
        ? p.orderDate.toISOString().slice(0, 10)
        : typeof p.orderDate === "string"
          ? p.orderDate.slice(0, 10)
          : new Date().toISOString().slice(0, 10);

    const poNumber = (p.poNumber as string) || `PO-${Date.now()}`;
    const vendorName = (p.vendorName as string) || "Vendor";
    const description =
      (p.description as string) || `Purchase Order ${poNumber}`;

    const payload = {
      DocNumber: poNumber,
      TxnDate: orderDate,
      TotalAmt: totalAmount,
      Line: [
        {
          Amount: totalAmount,
          DetailType: "ItemBasedExpenseLineDetail",
          ItemBasedExpenseLineDetail: {
            ItemRef: {
              name: "Services",
            },
            UnitPrice: totalAmount,
            Qty: 1,
          },
          Description: description,
        },
      ],
      VendorRef: {
        name: vendorName,
      },
      Memo: `Pillar PO: ${poNumber} (ID: ${p.id || ""})`,
    };

    const endpoint = `/v3/company/${realmId}/purchaseorder?minorversion=65`;
    const result = await this.request<{ PurchaseOrder?: { Id: string } }>(
      endpoint,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );

    const poId = result?.PurchaseOrder?.Id;
    if (!poId) {
      throw new Error("QuickBooks PurchaseOrder creation returned no Id");
    }

    return String(poId);
  }

  async pullPurchaseOrders(since: Date): Promise<ExternalPO[]> {
    const creds = this.getCredentials();
    if (!creds.realmId) {
      return [];
    }
    const realmId = this.assertValidRealmId(creds.realmId);

    const sinceIso = since.toISOString();
    const query = `SELECT * FROM PurchaseOrder WHERE MetaData.LastUpdatedTime > '${sinceIso}' MAXRESULTS 100`;
    const endpoint = `/v3/company/${realmId}/query?query=${encodeURIComponent(query)}&minorversion=65`;

    const result = await this.request<
      QuickBooksQueryResponse<{
        Id: string;
        TotalAmt?: number;
        POStatus?: string;
        DocNumber?: string;
        VendorRef?: { name?: string; value?: string };
        TxnDate?: string;
      }>
    >(endpoint, { method: "GET" });

    const pos = result?.QueryResponse?.PurchaseOrder || [];
    return pos.map((po) => ({
      id: String(po.Id),
      total: Number(po.TotalAmt || 0),
      status: po.POStatus || "Open",
      poNumber: po.DocNumber || String(po.Id),
      vendorName: po.VendorRef?.name,
      orderDate: po.TxnDate,
    }));
  }

  async pushBudgetItem(item: unknown): Promise<string> {
    const creds = this.getCredentials();
    if (!creds.realmId) {
      throw new Error("Missing QuickBooks realmId in credentials");
    }
    const realmId = this.assertValidRealmId(creds.realmId);

    const b = (item || {}) as Record<string, unknown>;
    const name =
      (b.name as string) ||
      (b.category as string) ||
      `Budget Item ${Date.now()}`;

    const payload = {
      Name: name.slice(0, 100),
      AccountType: "Expense",
      Classification: "Expense",
    };

    const endpoint = `/v3/company/${realmId}/account?minorversion=65`;
    const result = await this.request<{ Account?: { Id: string } }>(endpoint, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    const accountId = result?.Account?.Id;
    if (!accountId) {
      throw new Error("QuickBooks Account creation returned no Id");
    }

    return String(accountId);
  }

  async getChartOfAccounts(): Promise<ExternalAccount[]> {
    const creds = this.getCredentials();
    if (!creds.realmId) {
      return [
        { id: "100", name: "Checking", type: "Bank", classification: "Asset" },
        {
          id: "200",
          name: "Accounts Payable",
          type: "Liability",
          classification: "Liability",
        },
        {
          id: "500",
          name: "Materials",
          type: "Expense",
          classification: "Expense",
        },
        {
          id: "501",
          name: "Labor",
          type: "Expense",
          classification: "Expense",
        },
      ];
    }

    const query = "SELECT * FROM Account WHERE Active = true MAXRESULTS 500";
    const realmId = this.assertValidRealmId(creds.realmId);
    const endpoint = `/v3/company/${realmId}/query?query=${encodeURIComponent(query)}&minorversion=65`;

    const result = await this.request<
      QuickBooksQueryResponse<{
        Id: string;
        Name: string;
        AccountType?: string;
        Classification?: string;
        AcctNum?: string;
      }>
    >(endpoint, { method: "GET" });

    const accounts = result?.QueryResponse?.Account || [];
    return accounts.map((acc) => ({
      id: String(acc.Id),
      name: acc.Name,
      type: acc.AccountType || acc.Classification || "Expense",
      accountNumber: acc.AcctNum,
      classification: acc.Classification,
    }));
  }
}
