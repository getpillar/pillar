import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TaxAndApprovalsPage } from "@/features/finance/pages/TaxAndApprovalsPage";
import { taxAndApprovalsApi } from "@/lib/api/tax-and-approvals.api";

vi.mock("@/lib/api/tax-and-approvals.api", () => ({
  taxAndApprovalsApi: {
    listTaxProfiles: vi.fn(),
    createTaxProfile: vi.fn(),
    deleteTaxProfile: vi.fn(),
    previewTax: vi.fn(),
    listApprovalMatrices: vi.fn(),
    createApprovalMatrix: vi.fn(),
    deleteApprovalMatrix: vi.fn(),
    listApprovalRequests: vi.fn(),
    approveRequest: vi.fn(),
    rejectRequest: vi.fn(),
  },
}));

describe("[PROD-03] TaxAndApprovalsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(taxAndApprovalsApi.listTaxProfiles).mockResolvedValue([
      {
        id: "tp-1",
        tenantId: "t-1",
        name: "India GST 18% + TDS 2%",
        code: "IN_GST18_TDS2",
        regime: "GST",
        countryCode: "IN",
        indirectTaxRate: 18,
        components: [
          { code: "CGST", label: "CGST", ratePercent: 9 },
          { code: "SGST", label: "SGST", ratePercent: 9 },
        ],
        withholdingRate: 2,
        withholdingCode: "TDS_194C",
        withholdingBase: "SUBTOTAL",
        retainageTaxRule: "ON_GROSS",
        isRecoverableInputCredit: true,
        isDefault: true,
        isActive: true,
        createdAt: "2026-12-10T00:00:00Z",
        updatedAt: "2026-12-10T00:00:00Z",
      },
    ]);

    vi.mocked(taxAndApprovalsApi.listApprovalMatrices).mockResolvedValue([
      {
        id: "am-1",
        tenantId: "t-1",
        legalEntityId: null,
        name: "PO Tier 2 ($25k-$250k)",
        entityType: "PURCHASE_ORDER",
        minAmount: 25000,
        maxAmount: 250000,
        priority: 10,
        isActive: true,
        steps: [
          {
            id: "s-1",
            approvalMatrixId: "am-1",
            stepOrder: 1,
            requiredRole: "manager",
            stepLabel: "PM Sign-Off",
          },
          {
            id: "s-2",
            approvalMatrixId: "am-1",
            stepOrder: 2,
            requiredRole: "admin",
            stepLabel: "Director Sign-Off",
          },
        ],
        createdAt: "2026-12-10T00:00:00Z",
        updatedAt: "2026-12-10T00:00:00Z",
      },
    ]);

    vi.mocked(taxAndApprovalsApi.listApprovalRequests).mockResolvedValue([
      {
        id: "ar-1",
        tenantId: "t-1",
        approvalMatrixId: "am-1",
        entityType: "PURCHASE_ORDER",
        entityId: "44444444-4444-4444-4444-444444444444",
        amount: 120000,
        currency: "USD",
        currentStep: 1,
        totalSteps: 2,
        status: "PENDING",
        steps: [
          {
            id: "rs-1",
            approvalRequestId: "ar-1",
            stepOrder: 1,
            requiredRole: "manager",
            stepLabel: "PM Sign-Off",
            status: "PENDING",
          },
          {
            id: "rs-2",
            approvalRequestId: "ar-1",
            stepOrder: 2,
            requiredRole: "admin",
            stepLabel: "Director Sign-Off",
            status: "PENDING",
          },
        ],
        createdAt: "2026-12-10T00:00:00Z",
        updatedAt: "2026-12-10T00:00:00Z",
      },
    ]);

    vi.mocked(taxAndApprovalsApi.previewTax).mockResolvedValue({
      taxProfileId: "tp-1",
      taxProfileCode: "IN_GST18_TDS2",
      subtotal: 100000,
      retainageAmount: 10000,
      shippingCost: 0,
      taxableBase: 110000,
      indirectTaxRate: 18,
      taxAmount: 19800,
      recoverableTaxAmount: 19800,
      withholdingRate: 2,
      withholdingBaseAmount: 110000,
      withholdingAmount: 2200,
      grossTotal: 119800,
      netPayable: 117600,
      lines: [],
    });

    vi.mocked(taxAndApprovalsApi.approveRequest).mockResolvedValue({});
  });

  function renderPage() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <TaxAndApprovalsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("renders tax profiles, runs live tax simulator, and displays approval matrices & queue", async () => {
    renderPage();

    expect(await screen.findByText("IN_GST18_TDS2")).toBeInTheDocument();
    expect(screen.getByText(/18\.00%/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Compute Tax Breakdown/i }),
    );
    await waitFor(() => {
      expect(taxAndApprovalsApi.previewTax).toHaveBeenCalled();
    });
    expect(await screen.findByText("$117,600.00")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Approval Matrices/i }));
    expect(
      await screen.findByText("PO Tier 2 ($25k-$250k)"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Approval Queue/i }));
    const approveBtn = await screen.findByRole("button", {
      name: /Approve Step 1/i,
    });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(taxAndApprovalsApi.approveRequest).toHaveBeenCalledWith("ar-1");
    });
  });
});
