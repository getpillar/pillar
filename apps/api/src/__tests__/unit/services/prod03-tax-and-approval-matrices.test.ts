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
    project: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    tenant: { findUnique: vi.fn() },
    tenantMembership: { findFirst: vi.fn() },
    vendor: { findFirst: vi.fn() },
    budgetItem: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    autoSequence: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn() },
    taxProfile: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    taxLine: {
      findMany: vi.fn(),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    approvalMatrix: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    approvalMatrixStep: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    approvalRequest: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    approvalRequestStep: {
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    purchaseOrder: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      aggregate: vi.fn(),
    },
    purchaseOrderItem: { findMany: vi.fn() },
    purchaseOrderStatusHistory: { create: vi.fn() },
    vendorInvoice: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    expense: {
      create: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      aggregate: vi.fn(),
    },
    changeOrder: {
      findFirst: vi.fn(),
      aggregate: vi.fn(),
    },
    changeOrderItem: { aggregate: vi.fn() },
    paymentApplication: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      aggregate: vi.fn(),
      updateMany: vi.fn(),
    },
    retainageRecord: { findFirst: vi.fn(), create: vi.fn() },
    lienWaiver: { findFirst: vi.fn(), create: vi.fn() },
    accountingPeriod: { findFirst: vi.fn() },
    fxRate: { findFirst: vi.fn() },
    financialLedgerRecord: { create: vi.fn() },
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

vi.mock("@/common/queues.js", () => ({
  reportsQueue: {
    add: vi.fn().mockResolvedValue(undefined),
  },
}));

let mockAuthRole: Role = Role.Owner;
let mockAuthUserId = "22222222-2222-2222-2222-222222222222";

vi.mock("@/plugins/tenant.plugin.js", () => ({
  requireTenant: async (request: { tenantId?: string }) => {
    request.tenantId = "11111111-1111-1111-1111-111111111111";
  },
  requireUser: async (request: { userId?: string; userRole?: Role }) => {
    request.userId = mockAuthUserId;
    request.userRole = mockAuthRole;
  },
  requireTenantId: (request: { tenantId?: string }) => request.tenantId!,
  requireUserId: (request: { userId?: string }) => request.userId!,
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("PO-001"),
  generateSequenceInt: vi.fn().mockResolvedValue(1),
}));

import { computeTaxSummary } from "@/modules/finance/domain/tax-engine.rules.js";
import * as ThreeWayMatchService from "@/modules/procurement/services/three-way-match.service.js";
import * as ExpenseService from "@/modules/budget/services/expense.service.js";
import * as PurchaseOrderService from "@/modules/procurement/services/purchase-order.service.js";
import { taxAndApprovalsRoutes } from "@/modules/finance/routes/tax-and-approvals.routes.js";

const TENANT_ID = "11111111-1111-1111-1111-111111111111";
const PROJECT_ID = "33333333-3333-3333-3333-333333333333";
const PO_ID = "44444444-4444-4444-4444-444444444444";
const TAX_PROFILE_ID = "55555555-5555-5555-5555-555555555555";
const MATRIX_ID = "66666666-6666-6666-6666-666666666666";
const EXPENSE_ID = "77777777-7777-7777-7777-777777777777";
const REQUEST_ID = "88888888-8888-8888-8888-888888888888";

const INDIA_GST_TDS_PROFILE = {
  id: TAX_PROFILE_ID,
  code: "IN_GST18_TDS2",
  name: "India GST 18% + TDS 194C 2%",
  regime: "GST",
  indirectTaxRate: 18,
  components: [
    { code: "CGST", label: "Central GST", ratePercent: 9 },
    { code: "SGST", label: "State GST", ratePercent: 9 },
  ],
  withholdingRate: 2,
  withholdingCode: "TDS_194C",
  withholdingBase: "SUBTOTAL",
  retainageTaxRule: "ON_GROSS",
  isRecoverableInputCredit: true,
};

function buildTestApp() {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.register(taxAndApprovalsRoutes, { prefix: "/api/v1/finance" });
  return app;
}

describe("[PROD-03] Tax Engine (GST/VAT/TDS/Retainage) & Multi-Tier Approval Matrices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthRole = Role.Owner;
    mockAuthUserId = "22222222-2222-2222-2222-222222222222";
    mockPrisma.accountingPeriod.findFirst.mockResolvedValue(null);
    mockPrisma.fxRate.findFirst.mockResolvedValue(null);
    mockPrisma.tenant.findUnique.mockResolvedValue({
      baseCurrency: "USD",
      settings: {},
    });
    mockPrisma.project.findFirst.mockResolvedValue({
      id: PROJECT_ID,
      currency: "INR",
      legalEntityId: null,
    });
  });

  describe("Tax Engine Calculations", () => {
    it("computes multi-component GST (CGST + SGST), TDS withholding, and exact net payable", () => {
      const summary = computeTaxSummary({
        entityType: "VENDOR_INVOICE",
        subtotal: 100000,
        profile: INDIA_GST_TDS_PROFILE,
      });

      expect(summary.subtotal).toBe(100000);
      expect(summary.indirectTaxRate).toBe(18);
      expect(summary.taxAmount).toBe(18000);
      expect(summary.recoverableTaxAmount).toBe(18000);
      expect(summary.withholdingRate).toBe(2);
      expect(summary.withholdingBaseAmount).toBe(100000);
      expect(summary.withholdingAmount).toBe(2000);
      expect(summary.grossTotal).toBe(118000);
      expect(summary.netPayable).toBe(116000);
      expect(summary.lines).toHaveLength(3);
      expect(
        summary.lines.map((l) => [l.taxCode, l.taxAmount, l.isWithholding]),
      ).toEqual([
        ["CGST", 9000, false],
        ["SGST", 9000, false],
        ["TDS_194C", 2000, true],
      ]);
    });

    it("handles ON_GROSS vs ON_NET_AFTER_RETAINAGE rules on Payment Applications", () => {
      const onGross = computeTaxSummary({
        entityType: "PAYMENT_APPLICATION",
        subtotal: 90000, // net progress earned after $10k retainage
        retainageAmount: 10000,
        profile: INDIA_GST_TDS_PROFILE,
      });
      // Taxable base is gross $100k -> 18% GST = $18k, 2% TDS = $2k, net payable = 90k + 18k - 2k = $106k
      expect(onGross.taxableBase).toBe(100000);
      expect(onGross.taxAmount).toBe(18000);
      expect(onGross.withholdingAmount).toBe(2000);
      expect(onGross.netPayable).toBe(106000);

      const onNet = computeTaxSummary({
        entityType: "PAYMENT_APPLICATION",
        subtotal: 90000,
        retainageAmount: 10000,
        profile: {
          ...INDIA_GST_TDS_PROFILE,
          retainageTaxRule: "ON_NET_AFTER_RETAINAGE",
          withholdingBase: "SUBTOTAL_PLUS_TAX",
          isRecoverableInputCredit: false,
        },
      });
      // Taxable base is $90k -> 18% GST = $16,200; withholding on 90k + 16,200 = 106,200 * 2% = $2,124
      expect(onNet.taxableBase).toBe(90000);
      expect(onNet.taxAmount).toBe(16200);
      expect(onNet.recoverableTaxAmount).toBe(0);
      expect(onNet.withholdingAmount).toBe(2124);
      expect(onNet.netPayable).toBe(104076);
    });

    it("persists VendorInvoice gross, tax, TDS withholding, net payable, and TaxLines", async () => {
      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: PO_ID,
        vendorId: "v-1",
        status: "received",
        taxProfileId: null,
        items: [],
      });
      mockPrisma.taxProfile.findFirst.mockResolvedValue(INDIA_GST_TDS_PROFILE);
      mockPrisma.vendorInvoice.create.mockImplementation(
        async (args: { data: Record<string, unknown> }) => ({
          id: "inv-1",
          ...args.data,
        }),
      );

      const result = await ThreeWayMatchService.createVendorInvoice(TENANT_ID, {
        projectId: PROJECT_ID,
        purchaseOrderId: PO_ID,
        invoiceNumber: "INV-GST-001",
        invoiceDate: "2026-12-05",
        taxProfileId: TAX_PROFILE_ID,
        lineItems: [
          {
            description: "Structural Steel",
            quantityInvoiced: 10,
            unitCostInvoiced: 5000,
          },
        ],
      });

      expect("data" in result && result.data).toBeTruthy();
      expect(mockPrisma.vendorInvoice.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taxProfileId: TAX_PROFILE_ID,
            subtotal: 50000,
            taxRate: 18,
            taxAmount: 9000,
            withholdingRate: 2,
            withholdingAmount: 1000,
            totalAmount: 59000,
            netPayable: 58000,
          }),
        }),
      );
      expect(mockPrisma.taxLine.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.arrayContaining([
            expect.objectContaining({ taxCode: "CGST", taxAmount: 4500 }),
            expect.objectContaining({ taxCode: "SGST", taxAmount: 4500 }),
            expect.objectContaining({
              taxCode: "TDS_194C",
              taxAmount: 1000,
              isWithholding: true,
            }),
          ]),
        }),
      );
    });

    it("computes tax and netPayable when creating an Expense with a TaxProfile", async () => {
      mockPrisma.taxProfile.findFirst.mockResolvedValue({
        ...INDIA_GST_TDS_PROFILE,
        components: [],
        indirectTaxRate: 12,
        withholdingRate: 1,
      });
      mockPrisma.expense.create.mockImplementation(
        async (args: { data: Record<string, unknown> }) => ({
          id: EXPENSE_ID,
          ...args.data,
        }),
      );

      const res = await ExpenseService.createExpense({
        tenantId: TENANT_ID,
        userId: "user-creator",
        projectId: PROJECT_ID,
        taxProfileId: TAX_PROFILE_ID,
        amount: 10000,
        description: "Crane mobilization",
        category: "equipment",
        expenseDate: "2026-12-05",
      });

      expect("data" in res && res.data).toBeTruthy();
      expect(mockPrisma.expense.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taxProfileId: TAX_PROFILE_ID,
            subtotal: 10000,
            taxAmount: 1200,
            amount: 11200,
            withholdingAmount: 100,
            netPayable: 11100,
          }),
        }),
      );
    });
  });

  describe("Multi-Tier Sequential Approval Matrix Engine", () => {
    it("routes high-value Purchase Order through sequential PM -> Director approval steps and blocks skip/role violations", async () => {
      mockPrisma.purchaseOrder.findUnique.mockResolvedValue({
        id: PO_ID,
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        poNumber: "PO-001",
        status: "submitted",
        currency: "USD",
        totalAmount: 150000,
        baseAmount: 150000,
        requestedBy: "user-creator",
        deletedAt: null,
      });

      // Tier 2 rule ($25k–$250k): Step 1 PM (manager) -> Step 2 Director (admin)
      mockPrisma.approvalMatrix.findMany.mockResolvedValue([
        {
          id: MATRIX_ID,
          tenantId: TENANT_ID,
          legalEntityId: null,
          name: "PO Tier 2",
          entityType: "PURCHASE_ORDER",
          minAmount: 25000,
          maxAmount: 250000,
          priority: 10,
          isActive: true,
          steps: [
            {
              id: "ms-1",
              approvalMatrixId: MATRIX_ID,
              stepOrder: 1,
              requiredRole: "manager",
              stepLabel: "PM Sign-Off",
            },
            {
              id: "ms-2",
              approvalMatrixId: MATRIX_ID,
              stepOrder: 2,
              requiredRole: "admin",
              stepLabel: "Director Sign-Off",
            },
          ],
        },
      ]);

      const initialRequest = {
        id: REQUEST_ID,
        tenantId: TENANT_ID,
        approvalMatrixId: MATRIX_ID,
        entityType: "PURCHASE_ORDER",
        entityId: PO_ID,
        projectId: PROJECT_ID,
        amount: 150000,
        currency: "USD",
        currentStep: 1,
        totalSteps: 2,
        status: "PENDING",
        requestedBy: "user-creator",
        steps: [
          {
            id: "rs-1",
            tenantId: TENANT_ID,
            approvalRequestId: REQUEST_ID,
            stepOrder: 1,
            requiredRole: "manager",
            stepLabel: "PM Sign-Off",
            status: "PENDING",
            actedBy: null,
          },
          {
            id: "rs-2",
            tenantId: TENANT_ID,
            approvalRequestId: REQUEST_ID,
            stepOrder: 2,
            requiredRole: "admin",
            stepLabel: "Director Sign-Off",
            status: "PENDING",
            actedBy: null,
          },
        ],
      };

      mockPrisma.approvalRequest.findFirst.mockResolvedValueOnce(null);
      mockPrisma.approvalRequest.create.mockResolvedValueOnce(initialRequest);
      mockPrisma.approvalRequest.update.mockResolvedValueOnce({
        ...initialRequest,
        currentStep: 2,
        steps: [
          {
            ...initialRequest.steps[0],
            status: "APPROVED",
            actedBy: "user-pm",
          },
          initialRequest.steps[1],
        ],
      });

      // Step 1: PM approves -> entity must stay "submitted" (PENDING_NEXT_STEP), no ledger entry yet
      const step1Result = await PurchaseOrderService.changePurchaseOrderStatus(
        PO_ID,
        TENANT_ID,
        "user-pm",
        { status: "approved" },
        "manager",
      );

      expect("data" in step1Result && step1Result.data).toMatchObject({
        id: PO_ID,
        status: "submitted",
        approvalStatus: "PENDING_NEXT_STEP",
      });
      expect(mockPrisma.purchaseOrder.updateMany).not.toHaveBeenCalled();
      expect(mockPrisma.financialLedgerRecord.create).not.toHaveBeenCalled();

      // Step 2 attempt by same PM user -> rejected with SOD_VIOLATION
      mockPrisma.approvalRequest.findFirst.mockResolvedValueOnce({
        ...initialRequest,
        currentStep: 2,
        steps: [
          {
            ...initialRequest.steps[0],
            status: "APPROVED",
            actedBy: "user-pm",
          },
          initialRequest.steps[1],
        ],
      });

      const sameUserRetry =
        await PurchaseOrderService.changePurchaseOrderStatus(
          PO_ID,
          TENANT_ID,
          "user-pm",
          { status: "approved" },
          "manager",
        );
      expect(sameUserRetry).toMatchObject({ error: "SOD_VIOLATION" });

      // Step 2 attempt by another manager (insufficient role for "admin" step) -> rejected with APPROVAL_ROLE_REQUIRED
      mockPrisma.approvalRequest.findFirst.mockResolvedValueOnce({
        ...initialRequest,
        currentStep: 2,
        steps: [
          {
            ...initialRequest.steps[0],
            status: "APPROVED",
            actedBy: "user-pm",
          },
          initialRequest.steps[1],
        ],
      });
      const insufficientRole =
        await PurchaseOrderService.changePurchaseOrderStatus(
          PO_ID,
          TENANT_ID,
          "user-pm-2",
          { status: "approved" },
          "manager",
        );
      expect(insufficientRole).toMatchObject({
        error: "APPROVAL_ROLE_REQUIRED",
      });

      // Step 2 approved by distinct Director (admin) -> finalizes PO & records ledger debit
      mockPrisma.approvalRequest.findFirst.mockResolvedValueOnce({
        ...initialRequest,
        currentStep: 2,
        steps: [
          {
            ...initialRequest.steps[0],
            status: "APPROVED",
            actedBy: "user-pm",
          },
          initialRequest.steps[1],
        ],
      });
      mockPrisma.approvalRequest.update.mockResolvedValueOnce({
        ...initialRequest,
        currentStep: 2,
        status: "APPROVED",
      });
      mockPrisma.purchaseOrder.updateMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.purchaseOrder.findFirst.mockResolvedValueOnce({
        id: PO_ID,
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        poNumber: "PO-001",
        status: "approved",
        currency: "USD",
        totalAmount: 150000,
        vendorId: "v-1",
      });
      mockPrisma.lienWaiver.create.mockResolvedValueOnce({ id: "lw-1" });

      const step2Result = await PurchaseOrderService.changePurchaseOrderStatus(
        PO_ID,
        TENANT_ID,
        "user-director",
        { status: "approved" },
        "admin",
      );

      expect("data" in step2Result && step2Result.data).toMatchObject({
        id: PO_ID,
        status: "approved",
      });
      expect(mockPrisma.financialLedgerRecord.create).toHaveBeenCalledTimes(1);
    });

    it("exposes Fastify routes for TaxProfile CRUD, live tax simulation, and Approval Matrix queue", async () => {
      const app = buildTestApp();
      await app.ready();

      mockPrisma.taxProfile.findFirst.mockResolvedValueOnce(null);
      mockPrisma.taxProfile.create.mockResolvedValueOnce({
        ...INDIA_GST_TDS_PROFILE,
        tenantId: TENANT_ID,
        countryCode: "IN",
        isDefault: false,
        isActive: true,
      });

      const createTaxRes = await app.inject({
        method: "POST",
        url: "/api/v1/finance/tax-profiles",
        payload: {
          name: "India GST 18% + TDS 2%",
          code: "in_gst18_tds2",
          regime: "GST",
          countryCode: "IN",
          components: [
            { code: "cgst", label: "CGST", ratePercent: 9 },
            { code: "sgst", label: "SGST", ratePercent: 9 },
          ],
          withholdingRate: 2,
          withholdingCode: "TDS_194C",
        },
      });
      expect(createTaxRes.statusCode).toBe(201);

      mockPrisma.taxProfile.findFirst.mockResolvedValueOnce(
        INDIA_GST_TDS_PROFILE,
      );
      const previewRes = await app.inject({
        method: "POST",
        url: "/api/v1/finance/tax-profiles/preview",
        payload: {
          taxProfileId: TAX_PROFILE_ID,
          entityType: "VENDOR_INVOICE",
          subtotal: 20000,
        },
      });
      expect(previewRes.statusCode).toBe(200);
      expect(previewRes.json().data).toMatchObject({
        subtotal: 20000,
        taxAmount: 3600,
        withholdingAmount: 400,
        grossTotal: 23600,
        netPayable: 23200,
      });

      // Manager cannot create ApprovalMatrix (Owner/Admin only)
      mockAuthRole = Role.Manager;
      const forbiddenMatrixRes = await app.inject({
        method: "POST",
        url: "/api/v1/finance/approval-matrices",
        payload: {
          name: "PO Tier 2",
          entityType: "PURCHASE_ORDER",
          minAmount: 25000,
          maxAmount: 250000,
          steps: [
            { stepOrder: 1, requiredRole: "manager", stepLabel: "PM" },
            { stepOrder: 2, requiredRole: "admin", stepLabel: "Director" },
          ],
        },
      });
      expect(forbiddenMatrixRes.statusCode).toBe(403);

      await app.close();
    });
  });
});
