import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { CapacityPlannerPage } from "@/features/labor/pages/CapacityPlannerPage";
import { projectsApi, capacityApi, shiftApi } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  projectsApi: {
    list: vi.fn(),
  },
  capacityApi: {
    getSummary: vi.fn(),
    getBurnoutAlerts: vi.fn(),
  },
  shiftApi: {
    getProjectShifts: vi.fn(),
  },
}));

describe("CapacityPlannerPage", () => {
  let queryClient: QueryClient;

  const mockProjects = [
    { id: "proj-101", name: "Skyline Residential Towers", code: "SRT-01" },
    { id: "proj-102", name: "Seaside Luxury Villas", code: "SSV-02" },
  ];

  const mockShifts = [
    {
      id: "shift-1",
      projectId: "proj-101",
      workerId: "worker-1",
      shiftDate: "2026-09-22T08:00:00.000Z",
      startTime: "08:00",
      endTime: "16:00",
      totalHours: 8,
      status: "scheduled",
      worker: { id: "worker-1", name: "Carlos Gomez" },
      project: { id: "proj-101", name: "Skyline Residential Towers" },
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.mocked(projectsApi.list).mockResolvedValue({
      data: {
        data: {
          items: mockProjects,
          pagination: { total: 2, page: 1, limit: 10, totalPages: 1 },
        },
      },
    } as unknown as Awaited<ReturnType<typeof projectsApi.list>>);

    vi.mocked(capacityApi.getSummary).mockResolvedValue({
      totalWorkers: 15,
      totalHoursScheduled: 120,
      totalHoursAvailable: 160,
      projects: [],
    } as unknown as Awaited<ReturnType<typeof capacityApi.getSummary>>);

    vi.mocked(capacityApi.getBurnoutAlerts).mockResolvedValue(
      [] as unknown as Awaited<ReturnType<typeof capacityApi.getBurnoutAlerts>>,
    );

    vi.mocked(shiftApi.getProjectShifts).mockResolvedValue(
      mockShifts as unknown as Awaited<
        ReturnType<typeof shiftApi.getProjectShifts>
      >,
    );
  });

  const renderPage = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <CapacityPlannerPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("renders page header and date controls", () => {
    renderPage();

    expect(screen.getByText("Labor Capacity Planner")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Optimize workforce allocation and prevent burnout across projects/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Project Focus")).toBeInTheDocument();
  });

  it("populates the project dropdown and auto-selects the first available project", async () => {
    renderPage();

    // Verify select control renders with accessible label
    const select = await screen.findByLabelText(/Select Project/i);
    expect(select).toBeInTheDocument();

    // Verify project options rendered with [code] name
    await waitFor(() => {
      expect(
        screen.getByRole("option", {
          name: "[SRT-01] Skyline Residential Towers",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("option", {
          name: "[SSV-02] Seaside Luxury Villas",
        }),
      ).toBeInTheDocument();
    });

    // Verify first project was auto-selected
    expect(select).toHaveValue("proj-101");
  });

  it("fetches and renders shifts for the auto-selected project", async () => {
    renderPage();

    await waitFor(() => {
      expect(shiftApi.getProjectShifts).toHaveBeenCalledWith(
        "proj-101",
        expect.any(Object),
      );
    });

    // Verify Shift Calendar displays shift details
    expect(await screen.findByText("Carlos Gomez")).toBeInTheDocument();
    expect(screen.getByText("Skyline Residential Towers")).toBeInTheDocument();
  });

  it("allows switching projects via the dropdown and updates shift view", async () => {
    renderPage();

    const select = await screen.findByLabelText(/Select Project/i);
    await waitFor(() => {
      expect(select).toHaveValue("proj-101");
    });

    // Switch to second project
    fireEvent.change(select, { target: { value: "proj-102" } });
    expect(select).toHaveValue("proj-102");

    await waitFor(() => {
      expect(shiftApi.getProjectShifts).toHaveBeenCalledWith(
        "proj-102",
        expect.any(Object),
      );
    });
  });

  it("displays friendly empty state when no projects are available", async () => {
    vi.mocked(projectsApi.list).mockResolvedValue({
      data: {
        data: {
          items: [],
          pagination: { total: 0, page: 1, limit: 10, totalPages: 0 },
        },
      },
    } as unknown as Awaited<ReturnType<typeof projectsApi.list>>);

    renderPage();

    expect(
      await screen.findByText(/No active projects found/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});
