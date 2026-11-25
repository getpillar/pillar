import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ErpIntegrationPage } from "@/features/settings/pages/ErpIntegrationPage";
import { erpApi } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  erpApi: {
    getConnections: vi.fn(),
    getProviders: vi.fn(),
    createConnection: vi.fn(),
    deleteConnection: vi.fn(),
    syncConnection: vi.fn(),
    getSyncLogs: vi.fn(),
    retrySyncLog: vi.fn(),
  },
}));

describe("ErpIntegrationPage Component", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <ErpIntegrationPage />
      </QueryClientProvider>,
    );

  it("renders all ERP providers including QuickBooks, Sage, Procore, and Xero", async () => {
    vi.mocked(erpApi.getConnections).mockResolvedValue([]);
    vi.mocked(erpApi.getProviders).mockResolvedValue([
      {
        id: "quickbooks_online",
        name: "QuickBooks Online",
        status: "active",
        description:
          "Two-way sync for invoices, expenses, and budget line items.",
        supportedEntities: [
          "invoice",
          "expense",
          "budget_item",
          "purchase_order",
        ],
      },
      {
        id: "sage_300",
        name: "Sage 300 CRE",
        status: "coming_soon",
        description:
          "Enterprise construction accounting and job costing synchronization.",
        supportedEntities: ["invoice", "expense", "budget_item"],
      },
      {
        id: "procore",
        name: "Procore",
        status: "coming_soon",
        description:
          "Direct synchronization with Procore financials and project management.",
        supportedEntities: ["budget_item", "purchase_order"],
      },
      {
        id: "xero",
        name: "Xero",
        status: "coming_soon",
        description:
          "Cloud-based accounting synchronization for modern construction teams.",
        supportedEntities: ["invoice", "expense"],
      },
    ]);

    renderComponent();

    expect(await screen.findByText("QuickBooks Online")).toBeInTheDocument();
    expect(screen.getByText("Sage 300 CRE")).toBeInTheDocument();
    expect(screen.getByText("Procore")).toBeInTheDocument();
    expect(screen.getByText("Xero")).toBeInTheDocument();

    // Verify badges
    const comingSoonBadges = screen.getAllByText("Coming Soon");
    expect(comingSoonBadges.length).toBeGreaterThanOrEqual(3);

    // Verify buttons: 1 Connect Account for QuickBooks, 3 Coming Soon disabled buttons for Sage, Procore, Xero
    const connectButtons = screen.getAllByRole("button", {
      name: /connect account/i,
    });
    expect(connectButtons).toHaveLength(1);

    const disabledButtons = screen.getAllByRole("button", {
      name: /coming soon/i,
    });
    expect(disabledButtons).toHaveLength(3);
    disabledButtons.forEach((btn) => {
      expect(btn).toBeDisabled();
    });
  });

  it("displays connected status and actions when connection exists", async () => {
    vi.mocked(erpApi.getConnections).mockResolvedValue([
      {
        id: "qbo-conn-1",
        tenantId: "tenant-1",
        provider: "quickbooks_online",
        displayName: "QuickBooks Online",
        status: "connected",
        syncConfig: {
          syncExpenses: true,
          syncPurchaseOrders: true,
          syncBudgetItems: true,
          syncDirection: "bidirectional",
          autoSync: false,
          syncIntervalMins: 60,
          accountMappings: [],
        },
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: "success",
        lastSyncItemCount: 10,
        lastSyncErrorCount: 0,
        connectedBy: "user-1",
        connectedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);
    vi.mocked(erpApi.getProviders).mockResolvedValue([]);

    renderComponent();

    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /sync now/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /view sync logs/i }),
    ).toBeInTheDocument();
  });
});
