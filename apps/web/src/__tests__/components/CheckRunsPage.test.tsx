import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { CheckRunsPage } from "@/features/finance/pages/CheckRunsPage";
import { checkRunsApi } from "@/lib/api";
import type { CheckRunDTO, PendingPayable } from "@pillar/shared";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    checkRunsApi: {
      getRuns: vi.fn(),
      getPendingPayables: vi.fn(),
      createRun: vi.fn(),
      addItem: vi.fn(),
      approveRun: vi.fn(),
      processRun: vi.fn(),
    },
  };
});

describe("CheckRunsPage Component", () => {
  let queryClient: QueryClient;

  const mockRuns: CheckRunDTO[] = [
    {
      id: "run-1",
      tenantId: "tenant-1",
      runNumber: "CR-2026-001",
      title: "Bi-Weekly Subcontractor Disbursement",
      runDate: new Date().toISOString(),
      paymentMethod: "check",
      bankAccount: null,
      totalItems: 3,
      totalAmount: 18500,
      status: "draft",
      createdBy: "user-1",
      approvedBy: null,
      approvedAt: null,
      processedAt: null,
      completedAt: null,
      notes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: "run-2",
      tenantId: "tenant-1",
      runNumber: "CR-2026-002",
      title: "Labor Per Diem",
      runDate: new Date().toISOString(),
      paymentMethod: "ach",
      bankAccount: null,
      totalItems: 5,
      totalAmount: 4200,
      status: "approved",
      createdBy: "user-1",
      approvedBy: "user-mgr",
      approvedAt: new Date().toISOString(),
      processedAt: null,
      completedAt: null,
      notes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const mockPayables: PendingPayable[] = [
    {
      id: "pay-101",
      sourceType: "per_diem",
      sourceId: "pd-101",
      payeeType: "worker",
      payeeId: "w-1",
      payeeName: "John Doe",
      amount: 450,
      description: "Per Diem: Week 12",
      dueDate: new Date().toISOString(),
    },
    {
      id: "pay-102",
      sourceType: "retainage_release",
      sourceId: "rr-202",
      payeeType: "subcontractor",
      payeeId: "sub-2",
      payeeName: "Apex Plumbing",
      amount: 12500,
      description: "Retainage Release Milestone 3",
      dueDate: new Date().toISOString(),
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    });

    vi.mocked(checkRunsApi.getRuns).mockResolvedValue({
      data: mockRuns,
    });
    vi.mocked(checkRunsApi.getPendingPayables).mockResolvedValue({
      data: mockPayables,
    });
  });

  const renderComponent = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <CheckRunsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("renders page header, check runs cards, and pending payables queue", async () => {
    renderComponent();

    expect(await screen.findByText("Batch Check Runs")).toBeInTheDocument();
    expect(screen.getByText("CR-2026-001")).toBeInTheDocument();
    expect(screen.getByText("CR-2026-002")).toBeInTheDocument();
    expect(
      screen.getByText("Bi-Weekly Subcontractor Disbursement"),
    ).toBeInTheDocument();
    expect(screen.getByText("Labor Per Diem")).toBeInTheDocument();

    expect(screen.getByText("Pending Payables Queue")).toBeInTheDocument();
    expect(screen.getByText("John Doe")).toBeInTheDocument();
    expect(screen.getByText("Apex Plumbing")).toBeInTheDocument();
  });

  it("displays active draft warning banner when a draft check run exists", async () => {
    renderComponent();

    expect(
      await screen.findByText(/Active Draft in Progress \(CR-2026-001\)/i),
    ).toBeInTheDocument();
  });

  it("allows selecting payables in queue and exposes batch action toolbar", async () => {
    const user = userEvent.setup();
    renderComponent();

    await screen.findByText("John Doe");

    // Select John Doe
    const johnDoeCheckbox = screen.getByRole("checkbox", {
      name: /Select payable for John Doe/i,
    });
    await user.click(johnDoeCheckbox);

    // Toolbar should show 1 selected ($450.00)
    expect(screen.getByText(/1 selected/i)).toBeInTheDocument();
    expect(screen.getAllByText(/\$450\.00/i).length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByRole("button", { name: /Create Run With Selected/i }),
    ).toBeInTheDocument();

    // Select Apex Plumbing
    const apexCheckbox = screen.getByRole("checkbox", {
      name: /Select payable for Apex Plumbing/i,
    });
    await user.click(apexCheckbox);

    // Toolbar should now show 2 selected ($12,950.00)
    expect(screen.getByText(/2 selected/i)).toBeInTheDocument();
    expect(screen.getByText(/\$12,950\.00/i)).toBeInTheDocument();
  });

  it("toggles all payables when clicking the table header master checkbox", async () => {
    const user = userEvent.setup();
    renderComponent();

    await screen.findByText("John Doe");

    const selectAllCheckbox = screen.getByRole("checkbox", {
      name: /Select all payables/i,
    });
    await user.click(selectAllCheckbox);

    expect(screen.getByText(/2 selected/i)).toBeInTheDocument();
    expect(screen.getByText(/\$12,950\.00/i)).toBeInTheDocument();

    // Click again to deselect all
    await user.click(selectAllCheckbox);
    expect(screen.queryByText(/selected \(/i)).not.toBeInTheDocument();
  });

  it("opens CreateCheckRunModal when clicking New Check Run", async () => {
    const user = userEvent.setup();
    renderComponent();

    await screen.findByText("Batch Check Runs");

    const newRunBtn = screen.getByRole("button", { name: /New Check Run/i });
    await user.click(newRunBtn);

    expect(await screen.findByText("New AP Check Run")).toBeInTheDocument();
  });

  it("calls approveRun when clicking Approve on a draft check run", async () => {
    const user = userEvent.setup();
    vi.mocked(checkRunsApi.approveRun).mockResolvedValue({
      data: { ...mockRuns[0], status: "approved" },
    });

    renderComponent();

    await screen.findByText("CR-2026-001");

    const approveButtons = screen.getAllByRole("button", { name: /Approve/i });
    await user.click(approveButtons[0]);

    await waitFor(() => {
      expect(checkRunsApi.approveRun).toHaveBeenCalledWith("run-1");
    });
  });

  it("calls processRun when clicking Print Checks on an approved check run", async () => {
    const user = userEvent.setup();
    vi.mocked(checkRunsApi.processRun).mockResolvedValue({
      data: { ...mockRuns[1], status: "processing" },
    });

    renderComponent();

    await screen.findByText("CR-2026-002");

    const printChecksBtn = screen.getByRole("button", {
      name: /Print Checks/i,
    });
    await user.click(printChecksBtn);

    await waitFor(() => {
      expect(checkRunsApi.processRun).toHaveBeenCalledWith("run-2");
    });
  });
});
