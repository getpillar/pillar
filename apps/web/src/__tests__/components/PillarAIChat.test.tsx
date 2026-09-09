import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { PillarAIChat, usePillarAIChatStore } from "@/features/pillar-ai";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";

// Mock the pillarAIApi
vi.mock("@/lib/api/pillar-ai.api", () => ({
  pillarAIApi: {
    chat: vi.fn(),
  },
}));

// Mock projectsApi
vi.mock("@/lib/api/projects.api", () => ({
  projectsApi: {
    list: vi.fn().mockResolvedValue({
      data: {
        data: {
          items: [
            { id: "proj-101", name: "Metro Station Hub" },
            { id: "proj-102", name: "Skyline Tower" },
          ],
        },
      },
    }),
  },
}));

describe("PillarAIChat Component", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    usePillarAIChatStore.setState({
      isOpen: true,
      isExpanded: false,
      activeProjectId: "proj-101",
      messages: [],
      isThinking: false,
      thinkingStep: "Analyzing project data...",
    });

    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  const renderComponent = (props: { projectId?: string } = {}) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <PillarAIChat {...props} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("does not render when isOpen is false", () => {
    usePillarAIChatStore.setState({ isOpen: false });
    renderComponent();

    expect(
      screen.queryByRole("dialog", { name: "PillarAI Assistant" }),
    ).not.toBeInTheDocument();
  });

  it("renders when isOpen is true and shows empty state with suggested questions", () => {
    renderComponent();

    expect(
      screen.getByRole("dialog", { name: "PillarAI Assistant" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("How can PillarAI assist your project?"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "What are the top schedule risks and CPM delays on this project?",
      ),
    ).toBeInTheDocument();
  });

  it("sends a message when clicking a suggested prompt chip", async () => {
    vi.mocked(pillarAIApi.chat).mockResolvedValueOnce({
      response:
        "The foundation task is on the critical path and delayed by 4 days.",
      usage: { inputTokens: 150, outputTokens: 45, estimatedCostUsd: 0.0002 },
      timestamp: new Date().toISOString(),
    });

    const user = userEvent.setup();
    renderComponent();

    const promptChip = screen.getByText(
      "What are the top schedule risks and CPM delays on this project?",
    );
    await user.click(promptChip);

    // Should call API with prompt, activeProjectId, and empty history
    await waitFor(() => {
      expect(pillarAIApi.chat).toHaveBeenCalledWith({
        projectId: "proj-101",
        message:
          "What are the top schedule risks and CPM delays on this project?",
        history: [],
      });
    });

    // Should render response
    await waitFor(() => {
      expect(
        screen.getByText(
          /The foundation task is on the critical path and delayed by 4 days/,
        ),
      ).toBeInTheDocument();
    });
  });

  it("sends a typed user message and renders markdown response", async () => {
    vi.mocked(pillarAIApi.chat).mockResolvedValueOnce({
      response:
        "### EVM Summary\n- **CPI**: 0.94 (Cost overrun)\n- **SPI**: 1.02 (Ahead of schedule)",
      usage: { inputTokens: 120, outputTokens: 60, estimatedCostUsd: 0.00018 },
      timestamp: new Date().toISOString(),
    });

    const user = userEvent.setup();
    renderComponent();

    const textarea = screen.getByPlaceholderText(/Ask about CPM schedules/i);
    await user.type(textarea, "Give me an EVM summary");

    const sendButton = screen.getByRole("button", { name: "Send message" });
    await user.click(sendButton);

    await waitFor(() => {
      expect(pillarAIApi.chat).toHaveBeenCalledWith({
        projectId: "proj-101",
        message: "Give me an EVM summary",
        history: [],
      });
    });

    await waitFor(() => {
      expect(screen.getByText("EVM Summary")).toBeInTheDocument();
      expect(screen.getByText("CPI")).toBeInTheDocument();
    });
  });

  it("handles API errors gracefully with error banner and retry option", async () => {
    vi.mocked(pillarAIApi.chat).mockRejectedValueOnce(
      new Error("Network connection lost"),
    );

    const user = userEvent.setup();
    renderComponent();

    const textarea = screen.getByPlaceholderText(/Ask about CPM schedules/i);
    await user.type(textarea, "Check budget");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(
        screen.getByText(/Request could not be completed/i),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    });
  });

  it("clears conversation messages when clear button is clicked", async () => {
    usePillarAIChatStore.setState({
      messages: [
        {
          id: "m1",
          role: "user",
          content: "Hello",
          timestamp: new Date().toISOString(),
          status: "complete",
        },
        {
          id: "m2",
          role: "assistant",
          content: "Hi! How can I help?",
          timestamp: new Date().toISOString(),
          status: "complete",
        },
      ],
    });

    const user = userEvent.setup();
    renderComponent();

    expect(screen.getByText("Hi! How can I help?")).toBeInTheDocument();

    const clearButton = screen.getByRole("button", {
      name: "Clear conversation",
    });
    await user.click(clearButton);

    expect(screen.queryByText("Hi! How can I help?")).not.toBeInTheDocument();
    expect(
      screen.getByText("How can PillarAI assist your project?"),
    ).toBeInTheDocument();
  });

  it("closes the chat drawer when close button is clicked", async () => {
    const user = userEvent.setup();
    renderComponent();

    const closeButton = screen.getByRole("button", { name: "Close" });
    await user.click(closeButton);

    expect(usePillarAIChatStore.getState().isOpen).toBe(false);
  });
});
