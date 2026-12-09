import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    project: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    tenant: { findUnique: vi.fn() },
    accountingPeriod: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    fxRate: { findFirst: vi.fn(), findMany: vi.fn(), upsert: vi.fn() },
    legalEntity: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    expense: {
      create: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      findMany: vi.fn(),
    },
    checkRun: { findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    checkRunItem: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
    },
    financialLedgerRecord: {
      create: vi.fn(),
      createMany: vi.fn(),
      findMany: vi.fn(),
    },
    purchaseOrder: { findMany: vi.fn() },
    activityLog: { create: vi.fn() },
  };
  return {
    mockTx: tx,
    mockPrisma: {
      ...tx,
      $transaction: vi.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    },
  };
});

vi.mock("@pillar/database", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/database")>();
  return {
    ...actual,
    prisma: mockPrisma,
    runInTransaction: vi.fn(
      async (cb: (client: typeof mockTx) => Promise<unknown>) => cb(mockTx),
    ),
  };
});

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/plugins/tenant.plugin.js", () => ({
  requireTenant: async (request: { tenantId?: string }) => {
    request.tenantId = "11111111-1111-1111-1111-111111111111";
  },
  requireUser: async (request: { user?: { id: string; role: string } }) => {
    request.user = {
      id: "22222222-2222-2222-2222-222222222222",
      role: Role.Admin,
    };
  },
  requireTenantId: () => "11111111-1111-1111-1111-111111111111",
  requireUserId: () => "22222222-2222-2222-2222-222222222222",
}));

vi.mock("@/plugins/rbac.plugin.js", () => ({
  requireRoles: () => async () => undefined,
  resolveRestrictedProjectIds: vi.fn().mockResolvedValue(undefined),
  resolveScopedProjectFilter: vi.fn((pid?: string) => pid),
}));

vi.mock("@/common/queues.js", () => ({
  reportsQueue: { add: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock("@/common/services/financial-controls.service.js", () => ({
  checkSegregationOfDuties: vi.fn().mockResolvedValue({ allowed: true }),
}));

import { expenseRoutes } from "@/modules/budget/routes/expense.routes.js";
import { checkRunRoutes } from "@/modules/finance/routes/check-run.routes.js";
import { ledgerRoutes } from "@/modules/finance/routes/ledger.routes.js";
import { enterpriseFinanceRoutes } from "@/modules/finance/routes/enterprise-finance.routes.js";
import {
  resolveTransactionFxSnapshot,
  lookupFxRate,
} from "@/modules/finance/domain/accounting-period.rules.js";
import { getConsolidatedFinancialReport } from "@/modules/finance/services/enterprise-finance.service.js";

const TENANT_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";
const PROJECT_ID = "33333333-3333-3333-3333-333333333333";
const EXPENSE_ID = "44444444-4444-4444-4444-444444444444";
const CHECK_RUN_ID = "55555555-5555-5555-5555-555555555555";
const PERIOD_ID = "66666666-6666-6666-6666-666666666666";

async function buildApp() {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate("requireIdempotency", async () => undefined);
  await app.register(expenseRoutes, { prefix: "/api/v1/expenses" });
  await app.register(checkRunRoutes, { prefix: "/api/v1/finance/check-runs" });
  await app.register(ledgerRoutes, { prefix: "/api/v1/finance" });
  await app.register(enterpriseFinanceRoutes, { prefix: "/api/v1/finance" });
  await app.ready();
  return app;
}

describe("[PROD-02] Multi-Entity Consolidation, Accounting Period Close & Multi-Currency FX", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.tenant.findUnique.mockResolvedValue({ baseCurrency: "USD" });
    mockPrisma.accountingPeriod.findFirst.mockResolvedValue(null);
    mockPrisma.fxRate.findFirst.mockResolvedValue(null);
  });

  describe("1. Accounting Period Close Locks (409 Conflict Enforcement)", () => {
    it("rejects creating an expense dated in a closed accounting period with HTTP 409", async () => {
      mockPrisma.project.findFirst.mockResolvedValue({
        id: PROJECT_ID,
        tenantId: TENANT_ID,
        currency: "USD",
        legalEntityId: null,
      });
      mockPrisma.accountingPeriod.findFirst.mockResolvedValue({
        id: PERIOD_ID,
        name: "2026-10",
        status: "hard_closed",
        legalEntityId: null,
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/expenses",
        payload: {
          projectId: PROJECT_ID,
          amount: 450,
          description: "Back-dated steel fastener invoice",
          category: "materials",
          expenseDate: "2026-10-15",
        },
      });

      expect(res.statusCode).toBe(409);
      const body = res.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("ACCOUNTING_PERIOD_CLOSED");
      expect(mockPrisma.expense.create).not.toHaveBeenCalled();
      await app.close();
    });

    it("rejects approving an expense dated inside a soft_closed period with HTTP 409", async () => {
      mockPrisma.expense.findFirst.mockResolvedValue({
        id: EXPENSE_ID,
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        amount: 200,
        status: "pending",
        expenseDate: new Date("2026-10-18"),
        createdBy: "other-user",
        budgetItemId: null,
      });
      mockPrisma.accountingPeriod.findFirst.mockResolvedValue({
        id: PERIOD_ID,
        name: "2026-10",
        status: "soft_closed",
        legalEntityId: null,
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: `/api/v1/expenses/${EXPENSE_ID}/approve`,
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("ACCOUNTING_PERIOD_CLOSED");
      expect(mockPrisma.expense.updateMany).not.toHaveBeenCalled();
      await app.close();
    });

    it("rejects processing a check run whose runDate sits in a closed period with HTTP 409", async () => {
      mockTx.checkRun.findFirst.mockResolvedValue({
        id: CHECK_RUN_ID,
        tenantId: TENANT_ID,
        status: "approved",
        runDate: new Date("2026-10-28"),
        paymentMethod: "ach",
      });
      mockTx.accountingPeriod.findFirst.mockResolvedValue({
        id: PERIOD_ID,
        name: "2026-10",
        status: "hard_closed",
        legalEntityId: null,
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: `/api/v1/finance/check-runs/${CHECK_RUN_ID}/process`,
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("ACCOUNTING_PERIOD_CLOSED");
      expect(mockTx.checkRun.updateMany).not.toHaveBeenCalled();
      await app.close();
    });

    it("rejects posting a manual ledger entry into a closed period with HTTP 409", async () => {
      mockPrisma.project.findFirst.mockResolvedValue({
        currency: "USD",
        legalEntityId: null,
        legalEntity: null,
      });
      mockPrisma.accountingPeriod.findFirst.mockResolvedValue({
        id: PERIOD_ID,
        name: "2026-10",
        status: "hard_closed",
        legalEntityId: null,
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "POST",
        url: `/api/v1/finance/projects/${PROJECT_ID}/ledger`,
        payload: {
          amount: 1000,
          currency: "USD",
          entryType: "DEBIT",
          description: "Manual period adjustment",
          postingDate: "2026-10-31",
        },
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("ACCOUNTING_PERIOD_CLOSED");
      expect(mockPrisma.financialLedgerRecord.create).not.toHaveBeenCalled();
      await app.close();
    });

    it("blocks reopening a hard_closed accounting period via PATCH /status (HTTP 409)", async () => {
      mockPrisma.accountingPeriod.findFirst.mockResolvedValue({
        id: PERIOD_ID,
        tenantId: TENANT_ID,
        name: "2026-10",
        status: "hard_closed",
      });

      const app = await buildApp();
      const res = await app.inject({
        method: "PATCH",
        url: `/api/v1/finance/accounting-periods/${PERIOD_ID}/status`,
        payload: { status: "open" },
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("ACCOUNTING_PERIOD_HARD_CLOSED");
      expect(mockPrisma.accountingPeriod.update).not.toHaveBeenCalled();
      await app.close();
    });
  });

  describe("2. Multi-Currency FX Lookup & Locked Transaction Snapshot", () => {
    it("resolves direct and inverse FX pairs with exact decimal precision", async () => {
      mockPrisma.fxRate.findFirst
        .mockResolvedValueOnce({ rate: "1.12500000" }) // direct EUR -> USD
        .mockResolvedValueOnce(null) // inverse lookup: direct null
        .mockResolvedValueOnce({ rate: "1.25000000" }); // inverse pair: 1 USD = 1.25 CAD -> 1 CAD = 0.8 USD

      const direct = await lookupFxRate(mockPrisma, {
        tenantId: TENANT_ID,
        fromCurrency: "eur",
        toCurrency: "usd",
        asOfDate: "2026-12-01",
      });
      expect(direct).toEqual({ rate: 1.125, found: true });

      const inverse = await lookupFxRate(mockPrisma, {
        tenantId: TENANT_ID,
        fromCurrency: "USD",
        toCurrency: "EUR",
        asOfDate: "2026-12-01",
      });
      expect(inverse).toEqual({ rate: 0.8, found: true });
    });

    it("locks baseCurrency, fxRate, and exact baseAmount from entity functional currency", async () => {
      mockPrisma.project.findFirst.mockResolvedValue({
        currency: "EUR",
        legalEntityId: "spv-1",
        legalEntity: { baseCurrency: "USD" },
      });
      mockPrisma.fxRate.findFirst.mockResolvedValue({ rate: "1.10" });

      const snap = await resolveTransactionFxSnapshot(mockPrisma, {
        tenantId: TENANT_ID,
        amount: "100.10",
        currency: "EUR",
        projectId: PROJECT_ID,
        postingDate: "2026-12-05",
      });

      expect(snap).toEqual({
        legalEntityId: "spv-1",
        currency: "EUR",
        baseCurrency: "USD",
        fxRate: 1.1,
        baseAmount: 110.11,
      });
    });
  });

  describe("3. Multi-Entity / SPV Consolidated Rollup Report", () => {
    it("translates subsidiary SPV balances into reportingCurrency and computes ownership-adjusted net", async () => {
      const holdId = "aaaa1111-1111-1111-1111-111111111111";
      const spvEuId = "bbbb2222-2222-2222-2222-222222222222";
      const spvOtherId = "cccc3333-3333-3333-3333-333333333333";

      mockPrisma.legalEntity.findMany.mockResolvedValue([
        {
          id: holdId,
          tenantId: TENANT_ID,
          parentEntityId: null,
          code: "HOLD-US",
          name: "Pillar US Holdings Inc.",
          entityType: "holding",
          ownershipPercentage: 100,
          baseCurrency: "USD",
        },
        {
          id: spvEuId,
          tenantId: TENANT_ID,
          parentEntityId: holdId,
          code: "SPV-EU",
          name: "Berlin Logistics JV GmbH",
          entityType: "jv",
          ownershipPercentage: 80,
          baseCurrency: "EUR",
        },
        {
          id: spvOtherId,
          tenantId: TENANT_ID,
          parentEntityId: null,
          code: "UNRELATED",
          name: "Separate Group",
          entityType: "spv",
          ownershipPercentage: 100,
          baseCurrency: "USD",
        },
      ]);

      mockPrisma.project.findMany.mockResolvedValue([
        { id: "p-us", legalEntityId: holdId, currency: "USD" },
        { id: "p-eu", legalEntityId: spvEuId, currency: "EUR" },
        { id: "p-other", legalEntityId: spvOtherId, currency: "USD" },
      ]);

      mockPrisma.financialLedgerRecord.findMany.mockResolvedValue([
        {
          projectId: "p-us",
          legalEntityId: holdId,
          entryType: "CREDIT",
          amount: "5000.00",
          currency: "USD",
          baseAmount: "5000.00",
          baseCurrency: "USD",
          fxRate: "1",
        },
        {
          projectId: "p-eu",
          legalEntityId: spvEuId,
          entryType: "CREDIT",
          amount: "2000.00",
          currency: "EUR",
          baseAmount: "2000.00",
          baseCurrency: "EUR",
          fxRate: "1",
        },
        {
          projectId: "p-eu",
          legalEntityId: spvEuId,
          entryType: "DEBIT",
          amount: "1000.00",
          currency: "EUR",
          baseAmount: "1000.00",
          baseCurrency: "EUR",
          fxRate: "1",
        },
      ]);

      mockPrisma.expense.findMany.mockResolvedValue([
        {
          projectId: "p-eu",
          amount: "500.00",
          currency: "EUR",
          baseAmount: "500.00",
          baseCurrency: "EUR",
          fxRate: "1",
        },
      ]);

      mockPrisma.purchaseOrder.findMany.mockResolvedValue([
        {
          projectId: "p-us",
          totalAmount: "1200.00",
          currency: "USD",
          baseAmount: "1200.00",
          baseCurrency: "USD",
          fxRate: "1",
        },
      ]);

      // EUR -> USD = 1.20
      mockPrisma.fxRate.findFirst.mockResolvedValue({ rate: "1.20000000" });

      const result = await getConsolidatedFinancialReport(TENANT_ID, {
        rootEntityId: holdId,
        reportingCurrency: "USD",
        asOfDate: "2026-12-09",
      });

      expect("data" in result).toBe(true);
      if (!("data" in result)) return;

      const report = result.data;
      // Only HOLD-US and its child SPV-EU should be included (not UNRELATED)
      expect(report.entities).toHaveLength(2);
      // HOLD-US net = 5000 USD; SPV-EU net = (2000 - 1000) EUR * 1.20 = 1200 USD => total 6200 USD
      expect(report.totalNetBalance).toBe(6200);
      // Ownership adjusted: HOLD-US 100% of 5000 = 5000; SPV-EU 80% of 1200 = 960 => 5960 USD
      expect(report.totalEffectiveOwnershipNetBalance).toBe(5960);
      // Approved expenses: 500 EUR * 1.20 = 600 USD
      expect(report.totalApprovedExpenses).toBe(600);
      expect(report.totalOpenCommitments).toBe(1200);
      expect(USER_ID).toBeTruthy();
    });
  });
});
