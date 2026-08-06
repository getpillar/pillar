import { api } from "@/lib/api/core";
import type {
  AIChatInput,
  AIChatResponse,
  EmbedDocumentInput,
  EmbedDocumentResponse,
  AICostAggregationParams,
  AICostAggregationResponse,
  IntelligenceCard,
  PillarAIRunLog,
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
    const res = await api.post<AIChatResponse>("/pillar-ai/chat", data);
    return res.data;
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
};
