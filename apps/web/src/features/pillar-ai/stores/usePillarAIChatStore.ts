import { create } from "zustand";

export interface PillarChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  status: "sending" | "complete" | "error";
  error?: string;
  metadata?: {
    usage?: {
      inputTokens?: number;
      outputTokens?: number;
    };
    estimatedCostUsd?: number;
    durationMs?: number;
    runId?: string;
  };
}

interface PillarAIChatState {
  isOpen: boolean;
  isExpanded: boolean;
  activeProjectId: string | null;
  messages: PillarChatMessage[];
  isThinking: boolean;
  thinkingStep: string;

  // Actions
  openChat: (projectId?: string) => void;
  closeChat: () => void;
  toggleChat: (projectId?: string) => void;
  toggleExpand: () => void;
  setActiveProjectId: (projectId: string | null) => void;
  addMessage: (message: PillarChatMessage) => void;
  updateLastMessage: (update: Partial<PillarChatMessage>) => void;
  setIsThinking: (isThinking: boolean, step?: string) => void;
  clearMessages: () => void;
}

export const usePillarAIChatStore = create<PillarAIChatState>((set) => ({
  isOpen: false,
  isExpanded: false,
  activeProjectId: null,
  messages: [],
  isThinking: false,
  thinkingStep: "Analyzing project data...",

  openChat: (projectId) =>
    set((state) => ({
      isOpen: true,
      activeProjectId:
        projectId !== undefined ? projectId : state.activeProjectId,
    })),

  closeChat: () => set({ isOpen: false }),

  toggleChat: (projectId) =>
    set((state) => ({
      isOpen: !state.isOpen,
      activeProjectId:
        projectId !== undefined ? projectId : state.activeProjectId,
    })),

  toggleExpand: () => set((state) => ({ isExpanded: !state.isExpanded })),

  setActiveProjectId: (projectId) => set({ activeProjectId: projectId }),

  addMessage: (message) =>
    set((state) => ({
      messages: [...state.messages, message],
    })),

  updateLastMessage: (update) =>
    set((state) => {
      if (state.messages.length === 0) return state;
      const lastIndex = state.messages.length - 1;
      return {
        messages: state.messages.map((msg, idx) =>
          idx === lastIndex ? { ...msg, ...update } : msg,
        ),
      };
    }),

  setIsThinking: (isThinking, step = "Analyzing project data...") =>
    set({ isThinking, thinkingStep: step }),

  clearMessages: () => set({ messages: [], isThinking: false }),
}));
