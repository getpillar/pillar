import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { CashFlowPage } from "@/features/finance/pages/CashFlowPage";
import { CashFlowApi, projectsApi } from "@/lib/api";

// Mock Recharts ResponsiveContainer to avoid jsdom zero-dimension issues
vi.mock("recharts", async () => {
  const actual = await vi.importActual<typeof import("recharts")>("recharts");
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="mock-responsive-container">{children}</div>
    ),
  };
});

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    projectsApi: {
      list: vi.fn(),
    },
    CashFlowApi: {
      getLatestForecast: vi.fn(),
      generateForecast: vi.fn(),
    },
  };
});

describe("CashFlowPage", () => {
  let queryClient: QueryClient;

  const mockProjects = [
    { id: "proj-1", name: "Skyline Tower", status: "active" },
    { id: "proj-2", name: "Harbor Bridge", status: "planning" },
  ];

  const mockForecast = {
    id: "forecast-1",
    projectId: "proj-1",
    tenantId: "tenant-1",
    forecastDate: "2026-09-01T00:00:00.000Z",
    dailyProjections: Array.from({ length: 90 }, (_, i) => {
      const d = new Date(2026, 8, 1);
      d.setDate(d.getDate() + i);
      const dateStr = d.toISOString().split("T")[0];
      return {
        date: dateStr,
        projectedCashPosition: 50000 + i * 1000 - (i === 15 ? 80000 : 0),
        inflows: i % 15 === 0 ? 30000 : 0,
        outflows: i % 10 === 0 ? 15000 : 500,
      };
    }),
    cashGapAlerts: [
      {
        date: "2026-09-16T00:00:00.000Z",
        amount: -15000,
        description:
          "Projected cash shortfall of $15,000.00 due to vendor POs.",
      },
    ],
    recommendations: [
      {
        action: "Accelerate Pay App Submission",
        impact: 45000,
        description: "Submit Pay App #4 five days earlier to avoid cash dip.",
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    // Default mock responses
    vi.mocked(projectsApi.list).mockResolvedValue({
      data: { data: { items: mockProjects, total: 2 } },
    } as never);

    vi.mocked(CashFlowApi.getLatestForecast).mockResolvedValue({
      data: { data: mockForecast },
    } as never);
  });

  const renderComponent = (initialRoute = "/finance/cash-flow") => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialRoute]}>
          <Routes>
            <Route path="/finance/cash-flow" element={<CashFlowPage />} />
            <Route
              path="/projects/:projectId/cash-flow"
              element={<CashFlowPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("renders page header and project selector when accessed globally", async () => {
    renderComponent("/finance/cash-flow");

    expect(screen.getByText("Cash Flow Forecasting")).toBeInTheDocument();
    expect(screen.getByText("Finance & Treasury")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText("Select Project")[0]).toBeInTheDocument();
      expect(
        screen.getByRole("combobox", { name: "Select Project" }),
      ).toBeInTheDocument();
    });
  });

  it("renders KPI metric cards when forecast data is present", async () => {
    renderComponent("/finance/cash-flow");

    await waitFor(() => {
      expect(screen.getByText("Starting Cash Balance")).toBeInTheDocument();
      expect(
        screen.getByText("Lowest Projected Dip (90D)"),
      ).toBeInTheDocument();
      expect(screen.getByText("Total Inflows (90D)")).toBeInTheDocument();
      expect(screen.getByText("Total Outflows (90D)")).toBeInTheDocument();
    });
  });

  it("renders liquidity alerts and AI treasury recommendations", async () => {
    renderComponent("/finance/cash-flow");

    await waitFor(() => {
      expect(screen.getByText("Liquidity Gap Alerts")).toBeInTheDocument();
      expect(
        screen.getByText(/Projected cash shortfall of \$15,000\.00/),
      ).toBeInTheDocument();
      expect(screen.getByText("Treasury Recommendations")).toBeInTheDocument();
      expect(
        screen.getByText("Accelerate Pay App Submission"),
      ).toBeInTheDocument();
      expect(screen.getByText(/Submit Pay App #4/)).toBeInTheDocument();
    });
  });

  it("allows switching time horizons (30D, 60D, 90D)", async () => {
    const user = userEvent.setup();
    renderComponent("/finance/cash-flow");

    await waitFor(() => {
      expect(
        screen.getByText("Lowest Projected Dip (90D)"),
      ).toBeInTheDocument();
    });

    const button30D = screen.getByRole("button", { name: "30D" });
    await user.click(button30D);

    expect(screen.getByText("Lowest Projected Dip (30D)")).toBeInTheDocument();
  });

  it("toggles the daily simulation schedule table", async () => {
    const user = userEvent.setup();
    renderComponent("/finance/cash-flow");

    await waitFor(() => {
      expect(screen.getByText(/Daily Simulation Schedule/)).toBeInTheDocument();
    });

    // Initially collapsed
    expect(screen.queryByText("Net Day Change")).not.toBeInTheDocument();

    // Click Expand
    const expandButton = screen.getByRole("button", {
      name: /Daily Simulation Schedule/,
    });
    await user.click(expandButton);

    expect(screen.getByText("Net Day Change")).toBeInTheDocument();
    expect(screen.getByText("Closing Position")).toBeInTheDocument();

    // Click Collapse
    await user.click(expandButton);
    expect(screen.queryByText("Net Day Change")).not.toBeInTheDocument();
  });

  it("handles empty state and triggers forecast generation", async () => {
    const user = userEvent.setup();
    vi.mocked(CashFlowApi.getLatestForecast).mockResolvedValue({
      data: { data: null },
    } as never);

    vi.mocked(CashFlowApi.generateForecast).mockResolvedValue({
      data: { success: true },
    } as never);

    renderComponent("/finance/cash-flow");

    await waitFor(() => {
      expect(screen.getByText("Skyline Tower")).toBeInTheDocument();
      expect(
        screen.getByText("No Cash Flow Forecast Found"),
      ).toBeInTheDocument();
    });

    const generateBtn = screen.getByRole("button", {
      name: /Generate 90-Day Forecast/i,
    });
    expect(generateBtn).not.toBeDisabled();
    await user.click(generateBtn);

    await waitFor(() => {
      expect(CashFlowApi.generateForecast).toHaveBeenCalledWith("proj-1");
    });
  });

  it("renders back link and omits global project selector when projectId param is in URL", async () => {
    renderComponent("/projects/proj-1/cash-flow");

    await waitFor(() => {
      expect(screen.getByText("Back to Project Overview")).toBeInTheDocument();
    });

    expect(screen.queryByText("Select Project")).not.toBeInTheDocument();
  });
});
