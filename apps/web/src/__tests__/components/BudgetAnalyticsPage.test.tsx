import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { BudgetAnalyticsPage } from "@/features/budget/pages/BudgetAnalyticsPage";
import { api, budgetApi } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
    budgetApi: {
      ...actual.budgetApi,
      getBurndown: vi.fn(),
      getItems: vi.fn(),
      bulkCreate: vi.fn(),
    },
  };
});

describe("BudgetAnalyticsPage Component", () => {
  let queryClient: QueryClient;
  const projectId = "proj-456";

  const mockAnalytics = {
    summary: {
      totalBudget: 500000,
      totalActual: 210000,
      variance: 290000,
      percentSpent: 42,
    },
    byCategory: [
      {
        category: "Concrete",
        estimatedCost: 150000,
        actualCost: 65000,
        variance: 85000,
      },
      {
        category: "Framing",
        estimatedCost: 120000,
        actualCost: 75000,
        variance: 45000,
      },
    ],
    overBudgetItems: [],
    spendingTrend: [
      { date: "2026-01-01", amount: 50000 },
      { date: "2026-02-01", amount: 160000 },
    ],
  };

  const mockBudgetItems = [
    {
      id: "item-1",
      description: "Foundation Footings",
      category: "Concrete",
      estimatedCost: 80000,
    },
    {
      id: "item-2",
      description: "Structural Slab Pour",
      category: "Concrete",
      estimatedCost: 70000,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });

    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url.includes(`/budget/projects/${projectId}/analytics`)) {
        return Promise.resolve({
          data: { success: true, data: mockAnalytics },
        });
      }
      if (url === `/budget/projects/${projectId}`) {
        // Fastify returns { success: true, data: { data: items } }
        return Promise.resolve({
          data: { success: true, data: { data: mockBudgetItems } },
        });
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    });

    vi.mocked(budgetApi.getBurndown).mockResolvedValue({
      data: { success: true, data: [] },
    } as never);
  });

  const renderComponent = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/projects/${projectId}/budget`]}>
          <Routes>
            <Route
              path="/projects/:projectId/budget"
              element={<BudgetAnalyticsPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("fetches budget items using authenticated api.get transport", async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText("Budget Analytics")).toBeInTheDocument();
    });

    expect(api.get).toHaveBeenCalledWith(`/budget/projects/${projectId}`);
    expect(screen.getByText("Total Budget")).toBeInTheDocument();
    expect(
      screen.getByText("Budget Burndown (Earned Value Analysis)"),
    ).toBeInTheDocument();
  });

  it("opens BudgetTransferModal with populated budget items when New Transfer is clicked", async () => {
    const user = userEvent.setup();
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText("New Transfer")).toBeInTheDocument();
    });

    const transferButton = screen.getByText("New Transfer");
    await user.click(transferButton);

    await waitFor(() => {
      expect(screen.getByText("Submit Budget Transfer")).toBeInTheDocument();
    });

    // Verify budget items are passed to the modal
    expect(screen.getByText("Source Budget Item (From)")).toBeInTheDocument();
    expect(
      screen.getByText("Destination Budget Item (To)"),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Foundation Footings/)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/Structural Slab Pour/)[0]).toBeInTheDocument();
  });
});
