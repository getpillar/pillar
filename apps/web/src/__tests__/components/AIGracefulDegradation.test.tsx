import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import {
  AIErrorBoundary,
  usePillarAIServiceStatus,
  PillarAIChat,
  usePillarAIChatStore,
} from "@/features/pillar-ai";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";

// Mock API
vi.mock("@/lib/api/pillar-ai.api", () => ({
  pillarAIApi: {
    getHealth: vi.fn(),
    chat: vi.fn(),
    getConversations: vi.fn().mockResolvedValue({ conversations: [] }),
    getConversation: vi.fn().mockResolvedValue({ id: "conv-1", messages: [] }),
    createConversation: vi.fn(),
    deleteConversation: vi.fn().mockResolvedValue({ success: true }),
    getCards: vi.fn().mockResolvedValue({ cards: [] }),
  },
}));

vi.mock("@/lib/api/projects.api", () => ({
  projectsApi: {
    list: vi.fn().mockResolvedValue({
      data: { data: { items: [{ id: "p-1", name: "Metro Hub" }] } },
    }),
  },
}));

// Problematic component that throws
function BuggyAIComponent({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("PillarAI rendering failed unexpectedly");
  }
  return <div data-testid="healthy-ai-component">AI Component Operational</div>;
}

// Test hook consumer component
function ServiceStatusConsumer() {
  const status = usePillarAIServiceStatus();
  return (
    <div>
      <span data-testid="status-label">{status.statusLabel}</span>
      <span data-testid="is-available">{String(status.isAvailable)}</span>
      <span data-testid="is-degraded">{String(status.isDegraded)}</span>
      <span data-testid="is-unavailable">{String(status.isUnavailable)}</span>
    </div>
  );
}

describe("PillarAI Graceful Degradation & Fault Tolerance", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    // Suppress console.error for expected ErrorBoundary errors
    vi.spyOn(console, "error").mockImplementation(() => {});

    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    usePillarAIChatStore.setState({
      isOpen: true,
      isExpanded: false,
      activeProjectId: "p-1",
      activeConversationId: null,
      conversations: [],
      isLoadingConversations: false,
      isLoadingHistory: false,
      messages: [],
      isThinking: false,
      thinkingStep: "Analyzing project data...",
    });
  });

  describe("AIErrorBoundary", () => {
    it("renders children normally when no error occurs", () => {
      render(
        <AIErrorBoundary>
          <BuggyAIComponent shouldThrow={false} />
        </AIErrorBoundary>,
      );

      expect(screen.getByTestId("healthy-ai-component")).toBeInTheDocument();
      expect(screen.getByText("AI Component Operational")).toBeInTheDocument();
    });

    it("catches rendering error in standard mode and displays graceful degradation UI", () => {
      render(
        <AIErrorBoundary>
          <BuggyAIComponent shouldThrow={true} />
        </AIErrorBoundary>,
      );

      // Verify fallback UI
      expect(
        screen.getByText("PillarAI Feature Temporarily Unavailable"),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          /Core project operations, tasks, budgets, and schedules are unaffected/i,
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Reload AI Component/i }),
      ).toBeInTheDocument();
    });

    it("catches rendering error in compact mode and renders non-intrusive badge", () => {
      render(
        <AIErrorBoundary compact={true}>
          <BuggyAIComponent shouldThrow={true} />
        </AIErrorBoundary>,
      );

      expect(
        screen.getByText("PillarAI Feature Temporarily Unavailable"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Retry/i }),
      ).toBeInTheDocument();
    });
  });

  describe("usePillarAIServiceStatus Hook", () => {
    it("reports healthy state when AI service is operational", async () => {
      vi.mocked(pillarAIApi.getHealth).mockResolvedValueOnce({
        status: "healthy",
        service: "@pillar/ai",
        version: "0.1.0",
        uptimeSeconds: 1200,
        available: true,
        timestamp: new Date().toISOString(),
        circuitBreaker: {
          state: "CLOSED",
          failureCount: 0,
        },
      });

      render(
        <QueryClientProvider client={queryClient}>
          <ServiceStatusConsumer />
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId("status-label")).toHaveTextContent("Active");
        expect(screen.getByTestId("is-available")).toHaveTextContent("true");
        expect(screen.getByTestId("is-degraded")).toHaveTextContent("false");
        expect(screen.getByTestId("is-unavailable")).toHaveTextContent("false");
      });
    });

    it("reports degraded state when circuit breaker is open", async () => {
      vi.mocked(pillarAIApi.getHealth).mockResolvedValueOnce({
        status: "degraded",
        service: "@pillar/ai",
        version: "0.1.0",
        uptimeSeconds: 1200,
        available: false,
        timestamp: new Date().toISOString(),
        circuitBreaker: {
          state: "OPEN",
          failureCount: 5,
          nextAttemptTime: Date.now() + 45_000,
        },
      });

      render(
        <QueryClientProvider client={queryClient}>
          <ServiceStatusConsumer />
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId("status-label")).toHaveTextContent(
          "Circuit Open (Cooling Down)",
        );
        expect(screen.getByTestId("is-available")).toHaveTextContent("false");
        expect(screen.getByTestId("is-degraded")).toHaveTextContent("true");
        expect(screen.getByTestId("is-unavailable")).toHaveTextContent("false");
      });
    });

    it("reports unavailable state when AI health check fails or throws", async () => {
      vi.mocked(pillarAIApi.getHealth).mockRejectedValueOnce(
        new Error("Connection refused to AI microservice"),
      );

      render(
        <QueryClientProvider client={queryClient}>
          <ServiceStatusConsumer />
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId("status-label")).toHaveTextContent(
          "Unavailable",
        );
        expect(screen.getByTestId("is-available")).toHaveTextContent("false");
        expect(screen.getByTestId("is-degraded")).toHaveTextContent("false");
        expect(screen.getByTestId("is-unavailable")).toHaveTextContent("true");
      });
    });
  });

  describe("PillarAIChat Graceful Degradation on Upstream 503 Outage", () => {
    it("preserves user drafted text and shows degradation banner when AI circuit opens", async () => {
      // Simulate upstream 503 or LLM_CIRCUIT_OPEN
      const circuitOpenError = Object.assign(
        new Error("AI service temporarily degraded or circuit open (503)"),
        {
          response: {
            status: 503,
            data: {
              code: "LLM_CIRCUIT_OPEN",
              message: "Upstream LLM circuit is OPEN. Auto-recovering in 30s.",
              retryAfterSeconds: 30,
            },
          },
        },
      );

      vi.mocked(pillarAIApi.chat).mockRejectedValueOnce(circuitOpenError);

      const user = userEvent.setup();
      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <PillarAIChat />
          </MemoryRouter>
        </QueryClientProvider>,
      );

      const textarea = screen.getByPlaceholderText(/Ask about CPM schedules/i);
      await user.type(textarea, "Generate delay impact analysis for phase 2");
      await user.click(screen.getByRole("button", { name: "Send message" }));

      // Verify graceful degradation banner appears
      await waitFor(() => {
        expect(
          screen.getByText(/AI Reasoning Paused \(Graceful Degradation\)/i),
        ).toBeInTheDocument();
        expect(
          screen.getByText(
            /Core project operations, tasks, budgets, and change orders remain 100% operational/i,
          ),
        ).toBeInTheDocument();
      });

      // Verify the user's drafted message was preserved in the textarea!
      expect(textarea).toHaveValue(
        "Generate delay impact analysis for phase 2",
      );

      // Verify recovery action button exists
      expect(
        screen.getByRole("button", { name: /Check AI Recovery Status/i }),
      ).toBeInTheDocument();
    });
  });
});
