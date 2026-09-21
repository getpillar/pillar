import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DailyReportsPage } from "@/features/reports/pages/DailyReportsPage";
import { dailyReportApi } from "@/lib/api/reports.api";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { toast } from "sonner";
import { useAuthStore } from "@/features/auth";

import type { DailyReportItem } from "@/features/reports/hooks/useDailyReports";
import { api } from "@/lib/api";

vi.mock("@/lib/api/reports.api", () => ({
  dailyReportApi: {
    signOff: vi.fn(),
    getFieldIntelligence: vi.fn().mockResolvedValue({
      data: {
        data: {
          totalReportsLogged: 5,
          signOffCompliancePercent: 80,
          uniqueWorkersOnSite: 24,
        },
      },
    }),
    generateExecutiveSummary: vi.fn().mockResolvedValue({
      data: { data: { summary: "Executive summary text" } },
    }),
  },
}));

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
  projectsApi: {
    list: vi.fn().mockResolvedValue({
      data: { data: { items: [{ id: "proj-1", name: "Tower 1" }] } },
    }),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("DailyReportSignOff", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    useAuthStore.setState({
      user: { id: "user-1", email: "manager@pillar.build", name: "Manager" },
      accessToken: "token-123",
      isAuthenticated: true,
      currentTenantId: "tenant-1",
      memberships: [
        {
          tenantId: "tenant-1",
          tenantName: "Pillar Builders",
          role: "manager",
        },
      ],
    });
  });

  const renderComponent = (reports: DailyReportItem[]) => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        data: {
          items: reports,
          pagination: { total: reports.length },
        },
      },
    });

    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/projects/proj-1/reports"]}>
          <Routes>
            <Route
              path="/projects/:projectId/reports"
              element={<DailyReportsPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("renders Signed Off badge when supervisorSignOff is true", async () => {
    const mockReports = [
      {
        id: "rep-1",
        reportDate: new Date().toISOString(),
        workSummary: "Finished dry-walling floor 2",
        workersCount: 8,
        supervisorSignOff: true,
        author: { name: "Bob Foreman" },
      },
    ];

    renderComponent(mockReports);

    await waitFor(() => {
      expect(screen.getByText("Signed Off")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Sign Off/i }),
      ).not.toBeInTheDocument();
    });
  });

  it("renders Pending badge and Sign Off button when supervisorSignOff is false", async () => {
    const mockReports = [
      {
        id: "rep-2",
        reportDate: new Date().toISOString(),
        workSummary: "Completed plumbing rough-ins",
        workersCount: 12,
        supervisorSignOff: false,
        author: { name: "Alice Supt" },
      },
    ];

    renderComponent(mockReports);

    await waitFor(() => {
      expect(screen.getByText("Pending")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Sign Off/i }),
      ).toBeInTheDocument();
    });
  });

  it("calls dailyReportApi.signOff when Sign Off button is clicked", async () => {
    const user = userEvent.setup();
    vi.mocked(dailyReportApi.signOff).mockResolvedValue({
      data: { id: "rep-2", supervisorSignOff: true },
    } as unknown as Awaited<ReturnType<typeof dailyReportApi.signOff>>);

    const mockReports = [
      {
        id: "rep-2",
        reportDate: new Date().toISOString(),
        workSummary: "Completed plumbing rough-ins",
        workersCount: 12,
        supervisorSignOff: false,
        author: { name: "Alice Supt" },
      },
    ];

    renderComponent(mockReports);

    const signOffBtn = await screen.findByRole("button", { name: /Sign Off/i });
    await user.click(signOffBtn);

    await waitFor(() => {
      expect(dailyReportApi.signOff).toHaveBeenCalledWith("rep-2");
      expect(toast.success).toHaveBeenCalledWith(
        "Daily report signed off successfully",
      );
    });
  });

  it("handles sign-off failure with error toast", async () => {
    const user = userEvent.setup();
    vi.mocked(dailyReportApi.signOff).mockRejectedValue({
      response: {
        data: {
          error: {
            message: "Only owners, admins, and managers can sign off reports",
          },
        },
      },
    });

    const mockReports = [
      {
        id: "rep-3",
        reportDate: new Date().toISOString(),
        workSummary: "Electrical wiring tests",
        workersCount: 6,
        supervisorSignOff: false,
        author: { name: "Dan Sparks" },
      },
    ];

    renderComponent(mockReports);

    const signOffBtn = await screen.findByRole("button", { name: /Sign Off/i });
    await user.click(signOffBtn);

    await waitFor(() => {
      expect(dailyReportApi.signOff).toHaveBeenCalledWith("rep-3");
      expect(toast.error).toHaveBeenCalledWith(
        "Only owners, admins, and managers can sign off reports",
      );
    });
  });
});
