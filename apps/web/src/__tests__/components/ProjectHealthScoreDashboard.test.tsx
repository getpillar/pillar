import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ProjectHealthScoreDashboard } from "@/features/pillar-ai";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import type { ProjectAIHealthAssessment } from "@pillar/shared";

vi.mock("@/lib/api/pillar-ai.api", () => ({
  pillarAIApi: {
    getProjectAIHealth: vi.fn(),
    evaluateProjectAIHealth: vi.fn(),
  },
}));

const mockAssessment: ProjectAIHealthAssessment = {
  projectId: "proj-101",
  projectName: "Harborview Medical Center",
  compositeScore: 88,
  status: "HEALTHY",
  trend: "improving",
  confidenceScore: 95,
  generatedAt: "2026-09-12T10:00:00.000Z",
  isAiGenerated: true,
  evm: {
    budgetAtCompletion: 1000000,
    plannedValue: 500000,
    earnedValue: 550000,
    actualCost: 480000,
    costVariance: 70000,
    scheduleVariance: 50000,
    costPerformanceIndex: 1.15,
    schedulePerformanceIndex: 1.1,
    estimateAtCompletion: 869565,
    varianceAtCompletion: 130435,
    toCompletePerformanceIndex: 0.86,
    healthStatus: "HEALTHY",
    plannedProgressPercentage: 50,
    actualProgressPercentage: 55,
    forecastSummary: "Project is performing well with positive variance.",
  },
  riskRadar: {
    overallScore: 18.5,
    trendDirection: "improving",
    scheduleRiskScore: 12.0,
    financialRiskScore: 14.0,
    safetyRiskScore: 8.0,
    complianceRiskScore: 15.0,
    snapshotDate: "2026-09-12T09:00:00.000Z",
  },
  operationalFactors: {
    scheduleScore: 95,
    budgetScore: 92,
    rfiScore: 90,
    safetyScore: 100,
    activeTasks: 35,
    overdueTasks: 1,
    openRfis: 2,
    overdueRfis: 0,
    openSafetyIncidents: 0,
    highCriticalIncidents: 0,
  },
  executiveSummary:
    "Project 'Harborview Medical Center' is tracking with exceptional discipline at CPI 1.15 and SPI 1.10. Contingency remains preserved.",
  keyRiskDrivers: [
    {
      id: "driver-1",
      title: "Permit Clearance for Mechanical Plant",
      severity: "medium",
      category: "compliance",
      description: "Awaiting final municipal sign-off on chiller installation.",
    },
  ],
  recommendedActions: [
    {
      id: "action-1",
      title: "Lock In Drywall Subcontractor Procurement",
      priority: "medium",
      category: "operational",
      rationale: "Secure current pricing ahead of Q4 tariff adjustments.",
      estimatedCostImpact: 15000,
      estimatedScheduleImpactDays: 4,
    },
  ],
};

describe("ProjectHealthScoreDashboard Component Tests (Phase 4 Task 4.2)", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  const renderDashboard = (projectId = "proj-101") => {
    return render(
      <QueryClientProvider client={queryClient}>
        <ProjectHealthScoreDashboard projectId={projectId} />
      </QueryClientProvider>,
    );
  };

  it("should render health dashboard metrics, EVM, risk dimensions, and AI assessment", async () => {
    vi.mocked(pillarAIApi.getProjectAIHealth).mockResolvedValueOnce(
      mockAssessment,
    );

    renderDashboard();

    expect(
      await screen.findByTestId("project-health-dashboard"),
    ).toBeInTheDocument();

    // Verify composite score & badge
    expect(screen.getByText("88")).toBeInTheDocument();
    expect(screen.getByText("Healthy")).toBeInTheDocument();
    expect(screen.getByText("Improving")).toBeInTheDocument();

    // Verify EVM indices
    expect(screen.getByText("1.15")).toBeInTheDocument(); // CPI
    expect(screen.getByText("1.10")).toBeInTheDocument(); // SPI
    expect(screen.getByText("Under Budget")).toBeInTheDocument();
    expect(screen.getByText("Ahead of Schedule")).toBeInTheDocument();

    // Verify Risk Radar
    expect(screen.getByText("Schedule Risk")).toBeInTheDocument();
    expect(screen.getByText("Financial Risk")).toBeInTheDocument();
    expect(screen.getByText("Jobsite Safety Risk")).toBeInTheDocument();
    expect(screen.getByText("Compliance & Permits")).toBeInTheDocument();

    // Verify AI Executive Summary
    expect(
      screen.getByText(
        /Project 'Harborview Medical Center' is tracking with exceptional discipline/i,
      ),
    ).toBeInTheDocument();

    // Verify Risk Driver & Recommendation
    expect(
      screen.getByText("Permit Clearance for Mechanical Plant"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Lock In Drywall Subcontractor Procurement"),
    ).toBeInTheDocument();
  });

  it("should trigger re-evaluation when user clicks Re-evaluate button", async () => {
    const user = userEvent.setup();
    vi.mocked(pillarAIApi.getProjectAIHealth).mockResolvedValueOnce(
      mockAssessment,
    );
    vi.mocked(pillarAIApi.evaluateProjectAIHealth).mockResolvedValueOnce({
      ...mockAssessment,
      compositeScore: 91,
      executiveSummary: "Updated evaluation shows accelerating schedule.",
    });

    renderDashboard();

    await screen.findByTestId("project-health-dashboard");

    const reevaluateBtn = screen.getByRole("button", { name: /re-evaluate/i });
    await user.click(reevaluateBtn);

    await waitFor(() => {
      expect(pillarAIApi.evaluateProjectAIHealth).toHaveBeenCalledWith(
        "proj-101",
      );
    });
  });

  it("should render error fallback with retry button when API fails", async () => {
    const user = userEvent.setup();
    vi.mocked(pillarAIApi.getProjectAIHealth).mockRejectedValueOnce(
      new Error("AI Microservice down"),
    );

    renderDashboard();

    expect(
      await screen.findByText("AI Health Assessment Temporarily Unavailable"),
    ).toBeInTheDocument();
    expect(screen.getByText(/AI Microservice down/i)).toBeInTheDocument();

    const retryBtn = screen.getByRole("button", { name: /retry assessment/i });
    expect(retryBtn).toBeInTheDocument();

    vi.mocked(pillarAIApi.getProjectAIHealth).mockResolvedValueOnce(
      mockAssessment,
    );
    await user.click(retryBtn);

    await waitFor(() => {
      expect(pillarAIApi.getProjectAIHealth).toHaveBeenCalledTimes(2);
    });
  });
});
