import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EnterpriseConsolidationPage } from "@/features/finance/pages/EnterpriseConsolidationPage";
import { enterpriseFinanceApi } from "@/lib/api/enterprise-finance.api";

vi.mock("@/lib/api/enterprise-finance.api", () => ({
  enterpriseFinanceApi: {
    listLegalEntities: vi.fn(),
    getConsolidationSummary: vi.fn(),
    listAccountingPeriods: vi.fn(),
    listFxRates: vi.fn(),
    createLegalEntity: vi.fn(),
    createAccountingPeriod: vi.fn(),
    transitionAccountingPeriod: vi.fn(),
    upsertFxRate: vi.fn(),
  },
}));

describe("[PROD-02] EnterpriseConsolidationPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(enterpriseFinanceApi.listLegalEntities).mockResolvedValue([
      {
        id: "ent-1",
        tenantId: "t-1",
        parentEntityId: null,
        name: "Midtown Tower SPV",
        code: "SPV-EU",
        entityType: "spv",
        ownershipPercentage: 80,
        baseCurrency: "EUR",
        isActive: true,
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      },
    ]);

    vi.mocked(enterpriseFinanceApi.getConsolidationSummary).mockResolvedValue({
      reportingCurrency: "USD",
      rootEntityId: null,
      asOfDate: "2026-12-09T00:00:00Z",
      totalCredits: 2400,
      totalDebits: 1200,
      totalNetBalance: 1200,
      totalEffectiveOwnershipNetBalance: 960,
      totalApprovedExpenses: 600,
      totalOpenCommitments: 500,
      entities: [
        {
          entityId: "ent-1",
          code: "SPV-EU",
          name: "Midtown Tower SPV",
          entityType: "spv",
          parentEntityId: null,
          ownershipPercentage: 80,
          entityBaseCurrency: "EUR",
          reportingCurrency: "USD",
          fxRateToReporting: 1.2,
          projectCount: 1,
          ledgerCreditsBase: 2000,
          ledgerDebitsBase: 1000,
          netLedgerBase: 1000,
          approvedExpensesBase: 500,
          openCommitmentsBase: 416.67,
          consolidatedNetBalance: 1200,
          effectiveOwnershipNetBalance: 960,
        },
      ],
      unassignedProjectsSummary: {
        projectCount: 0,
        netLedgerBase: 0,
        approvedExpensesBase: 0,
      },
    });

    vi.mocked(enterpriseFinanceApi.listAccountingPeriods).mockResolvedValue([
      {
        id: "per-1",
        tenantId: "t-1",
        legalEntityId: null,
        name: "2026-11",
        fiscalYear: 2026,
        periodNumber: 11,
        startDate: "2026-11-01",
        endDate: "2026-11-30",
        status: "open",
        createdAt: "2026-11-01T00:00:00Z",
        updatedAt: "2026-11-01T00:00:00Z",
      },
    ]);

    vi.mocked(enterpriseFinanceApi.listFxRates).mockResolvedValue([
      {
        id: "fx-1",
        tenantId: "t-1",
        baseCurrency: "USD",
        quoteCurrency: "EUR",
        rate: "1.20",
        effectiveDate: "2026-12-01",
        source: "manual",
        createdAt: "2026-12-01T00:00:00Z",
      },
    ]);
  });

  const renderPage = () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <EnterpriseConsolidationPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("displays consolidated SPV rollup metrics and entity currency translation row", async () => {
    renderPage();

    await waitFor(() => {
      expect(
        screen.getByRole("cell", { name: "SPV-EU — Midtown Tower SPV" }),
      ).toBeInTheDocument();
    });

    expect(screen.getByText("1 EUR = 1.2 USD")).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
  });

  it("allows closing an open accounting period and inspecting FX rates tab", async () => {
    vi.mocked(
      enterpriseFinanceApi.transitionAccountingPeriod,
    ).mockResolvedValue({
      id: "per-1",
      tenantId: "t-1",
      legalEntityId: null,
      name: "2026-11",
      fiscalYear: 2026,
      periodNumber: 11,
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      status: "soft_closed",
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/Accounting Periods \(1\)/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText(/Accounting Periods \(1\)/i));
    fireEvent.click(screen.getByText("Soft Close"));

    await waitFor(() => {
      expect(
        enterpriseFinanceApi.transitionAccountingPeriod,
      ).toHaveBeenCalledWith("per-1", { status: "soft_closed" });
    });

    fireEvent.click(screen.getByText(/FX Rates \(1\)/i));
    expect(screen.getByText("EUR → USD")).toBeInTheDocument();
  });
});
