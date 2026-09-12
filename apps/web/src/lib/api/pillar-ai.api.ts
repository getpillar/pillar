import { api } from "@/lib/api/core";
import { useAuthStore } from "@/features/auth";
import type {
  AIChatInput,
  AIChatResponse,
  AIChatStreamEvent,
  AIConversation,
  AIMessage,
  EmbedDocumentInput,
  EmbedDocumentResponse,
  AICostAggregationParams,
  AICostAggregationResponse,
  IntelligenceCard,
  PillarAIRunLog,
  ProjectAIHealthAssessment,
} from "@pillar/shared";

export interface GetCardsParams {
  projectId?: string;
  status?: string;
  severity?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedCardsResponse {
  cards: IntelligenceCard[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ExecuteActionResponse {
  success: boolean;
  message: string;
  executedAt: string;
}

export interface PillarAIServiceHealth {
  status: "healthy" | "degraded" | "unavailable";
  available: boolean;
  circuitBreaker?: {
    state?: "CLOSED" | "OPEN" | "HALF_OPEN";
    failureCount?: number;
    successCount?: number;
    nextAttemptTime?: number | null;
  };
  service?: string;
  version?: string;
  uptimeSeconds?: number;
  enabled?: boolean;
  error?: string;
  timestamp: string;
}

export interface TriggerAnalysisResponse {
  success: boolean;
  message: string;
  jobId?: string;
  eventId: string;
}

export interface GetRunLogsParams {
  projectId?: string;
  status?: string;
  limit?: number;
}

export const pillarAIApi = {
  getCards: async (
    params?: GetCardsParams,
  ): Promise<PaginatedCardsResponse> => {
    const res = await api.get<PaginatedCardsResponse>("/pillar-ai/cards", {
      params,
    });
    return res.data;
  },

  getCard: async (cardId: string): Promise<IntelligenceCard> => {
    const res = await api.get<IntelligenceCard>(`/pillar-ai/cards/${cardId}`);
    return res.data;
  },

  reviewCard: async (
    cardId: string,
    status: "approved" | "rejected",
  ): Promise<IntelligenceCard> => {
    const res = await api.patch<IntelligenceCard>(
      `/pillar-ai/cards/${cardId}/review`,
      { status },
    );
    return res.data;
  },

  executeAction: async (
    cardId: string,
    actionId: string,
  ): Promise<ExecuteActionResponse> => {
    const res = await api.post<ExecuteActionResponse>(
      `/pillar-ai/cards/${cardId}/actions/${actionId}/execute`,
    );
    return res.data;
  },

  triggerAnalysis: async (
    projectId: string,
    eventType: string = "TASK_DELAYED",
  ): Promise<TriggerAnalysisResponse> => {
    const res = await api.post<TriggerAnalysisResponse>("/pillar-ai/analyze", {
      projectId,
      eventType,
    });
    return res.data;
  },

  chat: async (data: AIChatInput): Promise<AIChatResponse> => {
    const res = await api.post<AIChatResponse>("/pillar-ai/chat", {
      ...data,
      stream: false,
    });
    return res.data;
  },

  chatStream: async (
    data: AIChatInput,
    callbacks?: {
      onStart?: (conversationId: string) => void;
      onToken?: (token: string) => void;
      onDone?: (event: AIChatResponse) => void;
      onError?: (error: Error) => void;
    },
    signal?: AbortSignal,
  ): Promise<AIChatResponse> => {
    const { accessToken, currentTenantId } = useAuthStore.getState();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (currentTenantId) headers["X-Tenant-ID"] = currentTenantId;

    const baseURL = api.defaults.baseURL || "/api/v1";
    const res = await fetch(`${baseURL}/pillar-ai/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({ ...data, stream: true }),
      signal,
    });

    if (!res.ok) {
      const errorText = await res.text();
      const err = new Error(
        `PillarAI chat failed (${res.status}): ${errorText}`,
      );
      callbacks?.onError?.(err);
      throw err;
    }

    let accumulatedText = "";
    let finalPayload: AIChatResponse | null = null;

    if (res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      let isDone = false;
      try {
        while (!isDone) {
          const { done, value } = await reader.read();
          if (done) {
            isDone = true;
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";

          for (const block of blocks) {
            const trimmed = block.trim();
            if (!trimmed || trimmed === "data: [DONE]") continue;

            if (trimmed.startsWith("data: ")) {
              try {
                const event = JSON.parse(trimmed.slice(6)) as AIChatStreamEvent;
                if (event.type === "start" && event.conversationId) {
                  callbacks?.onStart?.(event.conversationId);
                } else if (event.type === "token" && event.token) {
                  accumulatedText += event.token;
                  callbacks?.onToken?.(event.token);
                } else if (event.type === "done") {
                  finalPayload = event as unknown as AIChatResponse;
                  callbacks?.onDone?.(event as unknown as AIChatResponse);
                } else if (event.type === "error") {
                  const err = new Error(event.error || "Streaming error");
                  callbacks?.onError?.(err);
                  throw err;
                }
              } catch (parseErr) {
                if (
                  parseErr instanceof Error &&
                  parseErr.message.includes("Streaming error")
                ) {
                  throw parseErr;
                }
              }
            }
          }
        }
      } finally {
        reader.releaseLock();
      }
    }

    return (
      finalPayload || {
        response: accumulatedText,
        timestamp: new Date().toISOString(),
      }
    );
  },

  embedDocument: async (
    data: EmbedDocumentInput,
  ): Promise<EmbedDocumentResponse> => {
    const res = await api.post<EmbedDocumentResponse>(
      "/pillar-ai/documents/embed",
      data,
    );
    return res.data;
  },

  getRunLogs: async (
    params?: GetRunLogsParams,
  ): Promise<{ runs: PillarAIRunLog[] }> => {
    const res = await api.get<{ runs: PillarAIRunLog[] }>("/pillar-ai/runs", {
      params,
    });
    return res.data;
  },

  getCostAggregation: async (
    params?: AICostAggregationParams,
  ): Promise<AICostAggregationResponse> => {
    const res = await api.get<AICostAggregationResponse>("/pillar-ai/costs", {
      params,
    });
    return res.data;
  },

  getStreamTicket: async (): Promise<{ ticket: string }> => {
    const res = await api.post<{ ticket: string }>("/pillar-ai/stream/ticket");
    return res.data;
  },

  getConversations: async (params?: {
    projectId?: string;
    limit?: number;
  }): Promise<{ conversations: AIConversation[] }> => {
    const res = await api.get<{ conversations: AIConversation[] }>(
      "/pillar-ai/conversations",
      { params },
    );
    return res.data;
  },

  getConversation: async (
    conversationId: string,
  ): Promise<AIConversation & { messages: AIMessage[] }> => {
    const res = await api.get<AIConversation & { messages: AIMessage[] }>(
      `/pillar-ai/conversations/${conversationId}`,
    );
    return res.data;
  },

  createConversation: async (data?: {
    projectId?: string;
    title?: string;
  }): Promise<AIConversation> => {
    const res = await api.post<AIConversation>(
      "/pillar-ai/conversations",
      data || {},
    );
    return res.data;
  },

  deleteConversation: async (
    conversationId: string,
  ): Promise<{ success: boolean; conversationId: string }> => {
    const res = await api.delete<{ success: boolean; conversationId: string }>(
      `/pillar-ai/conversations/${conversationId}`,
    );
    return res.data;
  },

  getHealth: async (): Promise<PillarAIServiceHealth> => {
    try {
      const res = await api.get<PillarAIServiceHealth>("/pillar-ai/health");
      return res.data;
    } catch (err: unknown) {
      return {
        status: "unavailable",
        available: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to connect to PillarAI service",
        circuitBreaker: { state: "OPEN" },
        timestamp: new Date().toISOString(),
      };
    }
  },

  getProjectAIHealth: async (
    projectId: string,
    forceFresh = false,
  ): Promise<ProjectAIHealthAssessment> => {
    const res = await api.get<
      | { success: boolean; data: ProjectAIHealthAssessment }
      | ProjectAIHealthAssessment
    >(`/pillar-ai/projects/${projectId}/health-assessment`, {
      params: { forceFresh: forceFresh ? "true" : undefined },
    });
    const data =
      (res.data as { data?: ProjectAIHealthAssessment }).data ||
      (res.data as ProjectAIHealthAssessment);
    return data;
  },

  evaluateProjectAIHealth: async (
    projectId: string,
  ): Promise<ProjectAIHealthAssessment> => {
    const res = await api.post<
      | { success: boolean; data: ProjectAIHealthAssessment }
      | ProjectAIHealthAssessment
    >(`/pillar-ai/projects/${projectId}/health-assessment`, {
      forceFresh: true,
    });
    const data =
      (res.data as { data?: ProjectAIHealthAssessment }).data ||
      (res.data as ProjectAIHealthAssessment);
    return data;
  },
};
