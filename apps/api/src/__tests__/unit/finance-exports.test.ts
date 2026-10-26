import { describe, it, expect } from "vitest";
import * as FinanceModule from "@/modules/finance/index.js";

describe("Finance Module Index Exports", () => {
  it("exports all 8 finance routes", () => {
    expect(FinanceModule.cashFlowRoutes).toBeDefined();
    expect(typeof FinanceModule.cashFlowRoutes).toBe("function");

    expect(FinanceModule.checkRunRoutes).toBeDefined();
    expect(typeof FinanceModule.checkRunRoutes).toBe("function");

    expect(FinanceModule.financeRoutes).toBeDefined();
    expect(typeof FinanceModule.financeRoutes).toBe("function");

    expect(FinanceModule.ledgerRoutes).toBeDefined();
    expect(typeof FinanceModule.ledgerRoutes).toBe("function");

    expect(FinanceModule.lienWaiverRoutes).toBeDefined();
    expect(typeof FinanceModule.lienWaiverRoutes).toBe("function");

    expect(FinanceModule.paymentApplicationRoutes).toBeDefined();
    expect(typeof FinanceModule.paymentApplicationRoutes).toBe("function");

    expect(FinanceModule.perDiemRoutes).toBeDefined();
    expect(typeof FinanceModule.perDiemRoutes).toBe("function");

    expect(FinanceModule.retainageRoutes).toBeDefined();
    expect(typeof FinanceModule.retainageRoutes).toBe("function");
  });

  it("exports all 7 finance service namespaces and objects", () => {
    // 1. CashflowService
    expect(FinanceModule.CashflowService).toBeDefined();
    expect(typeof FinanceModule.CashflowService.generateCashFlowForecast).toBe(
      "function",
    );
    expect(typeof FinanceModule.CashflowService.getLatestCashFlowForecast).toBe(
      "function",
    );

    // 2. CheckRunService
    expect(FinanceModule.CheckRunService).toBeDefined();
    expect(typeof FinanceModule.CheckRunService.createCheckRun).toBe(
      "function",
    );
    expect(typeof FinanceModule.CheckRunService.getCheckRunById).toBe(
      "function",
    );

    // 3. LedgerService & ledgerService
    expect(FinanceModule.LedgerService).toBeDefined();
    expect(FinanceModule.ledgerService).toBeDefined();
    expect(typeof FinanceModule.ledgerService.getProjectLedger).toBe(
      "function",
    );
    expect(typeof FinanceModule.ledgerService.recordEntry).toBe("function");
    expect(typeof FinanceModule.ledgerService.generateCsv).toBe("function");

    // 4. LienWaiverService
    expect(FinanceModule.LienWaiverService).toBeDefined();
    expect(typeof FinanceModule.LienWaiverService.createLienWaiver).toBe(
      "function",
    );
    expect(typeof FinanceModule.LienWaiverService.getLienWaiverById).toBe(
      "function",
    );
    expect(typeof FinanceModule.LienWaiverService.getProjectLienWaivers).toBe(
      "function",
    );

    // 5. PaymentApplicationService
    expect(FinanceModule.PaymentApplicationService).toBeDefined();
    expect(
      typeof FinanceModule.PaymentApplicationService.createPaymentApplication,
    ).toBe("function");
    expect(
      typeof FinanceModule.PaymentApplicationService.getPaymentApplicationById,
    ).toBe("function");
    expect(
      typeof FinanceModule.PaymentApplicationService
        .updatePaymentApplicationStatus,
    ).toBe("function");
    expect(
      typeof FinanceModule.PaymentApplicationService
        .generatePaymentApplicationPdf,
    ).toBe("function");
    expect(
      typeof FinanceModule.PaymentApplicationService.seedNextPaymentApplication,
    ).toBe("function");

    // 6. PerDiemService
    expect(FinanceModule.PerDiemService).toBeDefined();
    expect(typeof FinanceModule.PerDiemService.getGsaRates).toBe("function");
    expect(typeof FinanceModule.PerDiemService.calculatePerDiem).toBe(
      "function",
    );

    // 7. RetainageService
    expect(FinanceModule.RetainageService).toBeDefined();
    expect(
      typeof FinanceModule.RetainageService.getProjectRetainageRecords,
    ).toBe("function");
    expect(
      typeof FinanceModule.RetainageService.getProjectRetainageSummary,
    ).toBe("function");
    expect(typeof FinanceModule.RetainageService.createRetainageRecord).toBe(
      "function",
    );
    expect(typeof FinanceModule.RetainageService.requestRetainageRelease).toBe(
      "function",
    );
  });
});
