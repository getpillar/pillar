/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { RiskRadarPage } from "@/features/analytics/pages/RiskRadarPage";
import { analyticsApi, projectsApi } from "@/lib/api";
import type { ProjectRiskScore } from "@pillar/shared";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    projectsApi: {
      get: vi.fn(),
    },
    analyticsApi: {
      ...actual.analyticsApi,
      getRiskRadar: vi.fn(),
      generateRiskRadar: vi.fn(),
    },
  };
});

const mockProject = {
  id: "proj-101",
  name: "Apex Luxury Residence",
  status: "active",
};

const mockRiskRadarData: ProjectRiskScore = {
  id: "risk-score-1",
  projectId: "proj-101",
  tenantId: "tenant-101",
  snapshotDate: "2026-09-15T00:00:00.000Z",
  overallScore: 54.5,
  trendDirection: "deteriorating",
  scheduleRiskScore: 60.0,
  financialRiskScore: 50.0,
  safetyRiskScore: 25.0,
  qualityRiskScore: 70.0,
  complianceRiskScore: 30.0,
  activeRisks: [
    {
      category: "schedule",
      description: "6 overdue RFIs blocking curtain wall fabrication.",
      severity: "critical",
      impactScore: 60,
    },
    {
      category: "quality",
      description: "2 failed rebar inspections in basement zone B.",
      severity: "high",
      impactScore: 40,
    },
  ],
  recommendations: [
    {
      action: "Escalate Overdue RFIs to Structural Engineer",
      rationale:
        "Overdue RFIs are the leading indicator of schedule slip on envelope delivery.",
    },
    {
      action: "Schedule Re-inspection for Basement Rebar",
      rationale: "Unresolved failed inspections will trigger stop-work notice.",
    },
  ],
  createdAt: "2026-09-15T00:00:00.000Z",
};

describe("RiskRadarPage Component", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          staleTime: 0,
        },
      },
    });

    vi.mocked(projectsApi.get).mockResolvedValue({
      data: { data: mockProject },
    } as any);
  });

  const renderComponent = (projectId = "proj-101") => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/projects/${projectId}/risk-radar`]}>
          <Routes>
            <Route
              path="/projects/:projectId/risk-radar"
              element={<RiskRadarPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("renders empty state when no risk scan data is available", async () => {
    vi.mocked(analyticsApi.getRiskRadar).mockResolvedValue({
      data: { data: null },
    } as any);

    renderComponent();

    await waitFor(() => {
      expect(
        screen.getByText("No Risk Radar Scan Available"),
      ).toBeInTheDocument();
    });

    expect(screen.getByText("Run Initial Risk Scan")).toBeInTheDocument();
  });

  it("triggers initial scan when clicking the empty state CTA", async () => {
    const user = userEvent.setup();
    vi.mocked(analyticsApi.getRiskRadar).mockResolvedValue({
      data: { data: null },
    } as any);
    vi.mocked(analyticsApi.generateRiskRadar).mockResolvedValue({
      data: { message: "Queued" },
    } as any);

    renderComponent();

    const scanBtn = await screen.findByText("Run Initial Risk Scan");
    await user.click(scanBtn);

    expect(analyticsApi.generateRiskRadar).toHaveBeenCalledWith("proj-101");
  });

  it("renders full risk radar report with overall score, domain sub-scores, and recommendations", async () => {
    vi.mocked(analyticsApi.getRiskRadar).mockResolvedValue({
      data: { data: mockRiskRadarData },
    } as any);

    renderComponent();

    // Verify Title & Project Name
    expect(await screen.findByText("Compound Risk Radar")).toBeInTheDocument();
    expect(
      screen.getByText("Back to Apex Luxury Residence"),
    ).toBeInTheDocument();

    // Verify Overall Score & Tier
    expect(screen.getByText("54.5")).toBeInTheDocument();
    expect(screen.getByText("High Risk Tier")).toBeInTheDocument();
    expect(screen.getByText("Deteriorating Risk Profile")).toBeInTheDocument();

    // Verify 5 Sub-Scores
    expect(screen.getByText("Schedule Risk")).toBeInTheDocument();
    expect(screen.getByText("Financial Risk")).toBeInTheDocument();
    expect(screen.getByText("Safety Risk")).toBeInTheDocument();
    expect(screen.getByText("Quality Risk")).toBeInTheDocument();
    expect(screen.getByText("Compliance Risk")).toBeInTheDocument();

    // Verify 6 Telemetry Vectors are listed
    expect(screen.getByText("Overdue RFIs")).toBeInTheDocument();
    expect(screen.getByText("Failed Inspections")).toBeInTheDocument();
    expect(screen.getByText("Overdue Purchase Orders")).toBeInTheDocument();
    expect(screen.getByText("Over-Budget Cost Codes")).toBeInTheDocument();
    expect(screen.getByText("Safety Incidents")).toBeInTheDocument();
    expect(screen.getByText("Expired Compliance")).toBeInTheDocument();

    // Verify Active Identified Risks
    expect(
      screen.getByText("6 overdue RFIs blocking curtain wall fabrication."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("2 failed rebar inspections in basement zone B."),
    ).toBeInTheDocument();

    // Verify Recommendations
    expect(
      screen.getByText("Escalate Overdue RFIs to Structural Engineer"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Schedule Re-inspection for Basement Rebar"),
    ).toBeInTheDocument();
  });

  it("handles 'Scan & Refresh' button click when data is loaded", async () => {
    const user = userEvent.setup();
    vi.mocked(analyticsApi.getRiskRadar).mockResolvedValue({
      data: { data: mockRiskRadarData },
    } as any);
    vi.mocked(analyticsApi.generateRiskRadar).mockResolvedValue({
      data: { message: "Queued" },
    } as any);

    renderComponent();

    const refreshBtn = await screen.findByText("Scan & Refresh");
    await user.click(refreshBtn);

    expect(analyticsApi.generateRiskRadar).toHaveBeenCalledWith("proj-101");
  });

  it("renders error state when fetching risk radar fails", async () => {
    vi.mocked(analyticsApi.getRiskRadar).mockRejectedValue(
      new Error("Network connection error"),
    );

    renderComponent();

    expect(
      await screen.findByText("Failed to Load Risk Radar"),
    ).toBeInTheDocument();
    expect(screen.getByText("Network connection error")).toBeInTheDocument();
    expect(screen.getByText("Retry Analysis")).toBeInTheDocument();
  });
});
