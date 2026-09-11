import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useParams } from "react-router-dom";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import type { ChatMessage, AIChatResponse } from "@pillar/shared";
import {
  usePillarAIChatStore,
  type PillarChatMessage,
} from "../stores/usePillarAIChatStore";
import { usePillarAIServiceStatus } from "./usePillarAIServiceStatus";

export const DEFAULT_SUGGESTED_PROMPTS = [
  "What are the top schedule risks and CPM delays on this project?",
  "Summarize budget variance and projected cost overruns",
  "What pending or overdue RFIs require immediate escalation?",
  "Predict Earned Value (EVM) CPI and SPI indicators",
  "Detect lookahead bottlenecks across materials and subcontractors",
  "Analyze change orders with high cost or schedule risk",
];

const THINKING_PHASES = [
  "Scanning project tasks and CPM critical path...",
  "Evaluating budget ledger and EVM metrics...",
  "Querying risk radar and active submittals...",
  "Checking weather impact and schedule correlations...",
  "Synthesizing recommendations...",
];

export interface UsePillarAIChatOptions {
  projectId?: string;
  disableTypewriter?: boolean;
}

export function usePillarAIChat(options?: UsePillarAIChatOptions) {
  const routeParams = useParams<{ projectId?: string }>();
  const effectiveProjectId =
    options?.projectId || routeParams.projectId || null;

  const {
    isOpen,
    isExpanded,
    activeProjectId,
    activeConversationId,
    conversations,
    isLoadingConversations,
    isLoadingHistory,
    messages,
    isThinking,
    thinkingStep,
    openChat,
    closeChat,
    toggleChat,
    toggleExpand,
    setActiveProjectId,
    setActiveConversationId,
    setConversations,
    setIsLoadingConversations,
    setIsLoadingHistory,
    setMessages,
    addMessage,
    updateLastMessage,
    setIsThinking,
    newConversation,
    clearMessages,
  } = usePillarAIChatStore();

  const [localDegradedError, setLocalDegradedError] = useState<string | null>(
    null,
  );
  const serviceStatus = usePillarAIServiceStatus();

  const isServiceDegraded =
    serviceStatus.isDegraded || Boolean(localDegradedError);
  const retryAfterSeconds = serviceStatus.retryAfterSeconds;

  const thinkingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const streamTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Sync route projectId with store
  useEffect(() => {
    if (effectiveProjectId && effectiveProjectId !== activeProjectId) {
      setActiveProjectId(effectiveProjectId);
    }
  }, [effectiveProjectId, activeProjectId, setActiveProjectId]);

  // Load conversations list for current project or tenant
  const loadConversations = useCallback(
    async (projId?: string | null) => {
      setIsLoadingConversations(true);
      try {
        const res = await pillarAIApi.getConversations({
          projectId: projId || undefined,
          limit: 30,
        });
        setConversations(res.conversations || []);
      } catch {
        // Non-blocking fallback
      } finally {
        setIsLoadingConversations(false);
      }
    },
    [setIsLoadingConversations, setConversations],
  );

  // Load conversations whenever the drawer opens or active project changes
  useEffect(() => {
    if (isOpen) {
      loadConversations(effectiveProjectId || activeProjectId);
    }
  }, [isOpen, effectiveProjectId, activeProjectId, loadConversations]);

  // Switch active conversation and hydrate messages from server
  const switchConversation = useCallback(
    async (conversationId: string) => {
      if (conversationId === activeConversationId) return;
      setActiveConversationId(conversationId);
      setIsLoadingHistory(true);
      try {
        const conv = await pillarAIApi.getConversation(conversationId);
        if (conv.projectId && conv.projectId !== activeProjectId) {
          setActiveProjectId(conv.projectId);
        }
        const mappedMessages: PillarChatMessage[] = (conv.messages || []).map(
          (msg) => ({
            id: msg.id,
            role: msg.role as "user" | "assistant" | "system",
            content: msg.content,
            timestamp:
              typeof msg.createdAt === "string"
                ? msg.createdAt
                : new Date(msg.createdAt).toISOString(),
            status: "complete" as const,
            metadata: (msg.metadata as PillarChatMessage["metadata"]) || {
              usage: {
                inputTokens: msg.inputTokens ?? undefined,
                outputTokens: msg.outputTokens ?? undefined,
              },
              estimatedCostUsd: msg.estimatedCostUsd ?? undefined,
              durationMs: msg.durationMs ?? undefined,
              runId: msg.runId ?? undefined,
            },
          }),
        );
        setMessages(mappedMessages);
      } catch (err: unknown) {
        const errMsg =
          err instanceof Error
            ? err.message
            : "Failed to load conversation history";
        setMessages([
          {
            id: "err-" + Date.now(),
            role: "assistant",
            content: `⚠️ Unable to load conversation: ${errMsg}`,
            timestamp: new Date().toISOString(),
            status: "error",
            error: errMsg,
          },
        ]);
      } finally {
        setIsLoadingHistory(false);
      }
    },
    [
      activeConversationId,
      activeProjectId,
      setActiveConversationId,
      setActiveProjectId,
      setIsLoadingHistory,
      setMessages,
    ],
  );

  // Start a fresh conversation
  const newChat = useCallback(() => {
    newConversation(effectiveProjectId || activeProjectId || undefined);
  }, [newConversation, effectiveProjectId, activeProjectId]);

  // Delete a conversation
  const deleteConversation = useCallback(
    async (conversationId: string) => {
      try {
        await pillarAIApi.deleteConversation(conversationId);
        setConversations(conversations.filter((c) => c.id !== conversationId));
        if (activeConversationId === conversationId) {
          newChat();
        }
      } catch {
        // Ignore deletion errors
      }
    },
    [conversations, setConversations, activeConversationId, newChat],
  );

  // Clean up any ongoing animations on unmount
  useEffect(() => {
    return () => {
      if (thinkingIntervalRef.current)
        clearInterval(thinkingIntervalRef.current);
      if (streamTimeoutRef.current) clearTimeout(streamTimeoutRef.current);
    };
  }, []);

  const streamTextProgressively = useCallback(
    (
      fullText: string,
      chatResponse: AIChatResponse,
      durationMs: number,
      onComplete?: () => void,
    ) => {
      // In test environments or when explicitly disabled, complete immediately
      const isTestEnv =
        typeof process !== "undefined" &&
        (process.env.NODE_ENV === "test" || process.env.VITEST === "true");

      if (options?.disableTypewriter || isTestEnv || fullText.length < 20) {
        updateLastMessage({
          content: fullText,
          status: "complete",
          metadata: {
            usage: chatResponse.usage,
            estimatedCostUsd: chatResponse.usage?.estimatedCostUsd,
            durationMs,
            runId: chatResponse.runId,
          },
        });
        setIsThinking(false);
        onComplete?.();
        return;
      }

      // Progressive typewriter streaming (chunk by words)
      const words = fullText.split(/(\s+)/);
      let currentIndex = 0;
      let accumulated = "";

      const step = () => {
        if (currentIndex < words.length) {
          // Take 2-3 words per tick for smooth natural streaming
          const chunkSize = Math.min(3, words.length - currentIndex);
          for (let i = 0; i < chunkSize; i++) {
            accumulated += words[currentIndex++];
          }

          updateLastMessage({
            content: accumulated,
            status: "sending",
          });

          streamTimeoutRef.current = setTimeout(step, 18);
        } else {
          updateLastMessage({
            content: fullText,
            status: "complete",
            metadata: {
              usage: chatResponse.usage,
              estimatedCostUsd: chatResponse.usage?.estimatedCostUsd,
              durationMs,
              runId: chatResponse.runId,
            },
          });
          setIsThinking(false);
          onComplete?.();
        }
      };

      step();
    },
    [options?.disableTypewriter, updateLastMessage, setIsThinking],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isThinking) return;

      const targetProjectId = effectiveProjectId || activeProjectId;
      if (!targetProjectId) {
        const errorMsg: PillarChatMessage = {
          id: "err-" + Date.now(),
          role: "assistant",
          content:
            "⚠️ Please select a project context before sending a message. PillarAI needs a project to analyze data, CPM schedules, and budgets.",
          timestamp: new Date().toISOString(),
          status: "error",
          error: "No active project context selected",
        };
        addMessage(errorMsg);
        return;
      }

      // Optimistic user message
      const userMessage: PillarChatMessage = {
        id: "usr-" + Date.now(),
        role: "user",
        content: trimmed,
        timestamp: new Date().toISOString(),
        status: "complete",
      };
      addMessage(userMessage);

      // Assistant placeholder for progressive streaming
      const assistantId = "asst-" + (Date.now() + 1);
      const assistantPlaceholder: PillarChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        timestamp: new Date().toISOString(),
        status: "sending",
      };
      addMessage(assistantPlaceholder);

      // Start dynamic thinking phases
      setIsThinking(true, THINKING_PHASES[0] ?? "Analyzing project data...");
      let phaseIdx = 0;
      if (thinkingIntervalRef.current)
        clearInterval(thinkingIntervalRef.current);
      thinkingIntervalRef.current = setInterval(() => {
        phaseIdx = (phaseIdx + 1) % THINKING_PHASES.length;
        const nextStep =
          THINKING_PHASES.at(phaseIdx) ?? "Analyzing project data...";
        setIsThinking(true, nextStep);
      }, 1600);

      // Prepare conversation history (exclude failed or currently sending messages)
      const history: ChatMessage[] = messages
        .filter(
          (m) =>
            m.status === "complete" &&
            (m.role === "user" || m.role === "assistant"),
        )
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        }));

      const startTime = Date.now();
      const isTestEnv =
        typeof process !== "undefined" &&
        (process.env.NODE_ENV === "test" || process.env.VITEST === "true");

      try {
        if (
          typeof pillarAIApi.chatStream === "function" &&
          !isTestEnv &&
          !options?.disableTypewriter
        ) {
          let accumulatedContent = "";
          await pillarAIApi.chatStream(
            {
              projectId: targetProjectId,
              message: trimmed,
              conversationId: activeConversationId || undefined,
              history,
            },
            {
              onStart: (convId) => {
                if (convId && convId !== activeConversationId) {
                  setActiveConversationId(convId);
                }
              },
              onToken: (token) => {
                if (thinkingIntervalRef.current) {
                  clearInterval(thinkingIntervalRef.current);
                  thinkingIntervalRef.current = null;
                }
                setIsThinking(false);
                accumulatedContent += token;
                updateLastMessage({
                  content: accumulatedContent,
                  status: "sending",
                });
              },
              onDone: (doneEvent) => {
                if (thinkingIntervalRef.current) {
                  clearInterval(thinkingIntervalRef.current);
                  thinkingIntervalRef.current = null;
                }
                setIsThinking(false);
                updateLastMessage({
                  content: doneEvent.response || accumulatedContent,
                  status: "complete",
                  metadata: {
                    usage: doneEvent.usage,
                    estimatedCostUsd: doneEvent.usage?.estimatedCostUsd,
                    durationMs: doneEvent.durationMs ?? Date.now() - startTime,
                    runId: doneEvent.runId,
                  },
                });
                if (
                  doneEvent.conversationId &&
                  doneEvent.conversationId !== activeConversationId
                ) {
                  setActiveConversationId(doneEvent.conversationId);
                }
                setLocalDegradedError(null);
                loadConversations(targetProjectId);
              },
            },
          );
        } else {
          const result = await pillarAIApi.chat({
            projectId: targetProjectId,
            message: trimmed,
            conversationId: activeConversationId || undefined,
            history,
          });

          if (thinkingIntervalRef.current) {
            clearInterval(thinkingIntervalRef.current);
            thinkingIntervalRef.current = null;
          }

          if (
            result.conversationId &&
            result.conversationId !== activeConversationId
          ) {
            setActiveConversationId(result.conversationId);
          }
          // Refresh conversations list asynchronously
          loadConversations(targetProjectId);

          const durationMs = Date.now() - startTime;
          setLocalDegradedError(null);
          streamTextProgressively(result.response, result, durationMs);
          return { success: true };
        }
      } catch (err: unknown) {
        if (thinkingIntervalRef.current) {
          clearInterval(thinkingIntervalRef.current);
          thinkingIntervalRef.current = null;
        }
        setIsThinking(false);

        const errorMessage =
          err instanceof Error
            ? err.message
            : "An error occurred while communicating with PillarAI.";

        interface AxiosLikeError {
          response?: {
            status?: number;
            data?: {
              code?: string;
              message?: string;
            };
          };
        }

        const axiosErr = err as AxiosLikeError;
        const errorData = axiosErr?.response?.data;
        const statusCode = axiosErr?.response?.status;

        const isCircuitOpen =
          statusCode === 503 ||
          errorData?.code === "LLM_CIRCUIT_OPEN" ||
          errorMessage.includes("LLM_CIRCUIT_OPEN") ||
          errorMessage.includes("Circuit Breaker") ||
          errorMessage.includes("503") ||
          errorMessage.includes("Service Unavailable") ||
          errorMessage.includes("outage");

        if (isCircuitOpen) {
          setLocalDegradedError(errorMessage);
        }

        updateLastMessage({
          content: isCircuitOpen
            ? "⚡ **AI Reasoning Temporarily Paused**: Upstream AI intelligence providers are experiencing an outage or maintenance window. Your project schedules, tasks, and budgets remain fully intact and operational. The system will automatically resume once the circuit recovers."
            : "⚠️ **PillarAI Error**: Unable to complete reasoning. " +
              (errorMessage.includes("Guardrail")
                ? "The prompt violated security or safety guardrails."
                : errorMessage),
          status: "error",
          error: errorMessage,
        });

        return { success: false, isCircuitOpen, error: errorMessage };
      }
    },
    [
      effectiveProjectId,
      activeProjectId,
      activeConversationId,
      isThinking,
      messages,
      addMessage,
      setIsThinking,
      setActiveConversationId,
      loadConversations,
      updateLastMessage,
      streamTextProgressively,
      options?.disableTypewriter,
    ],
  );

  const retryLastMessage = useCallback(() => {
    const lastUserMessage = [...messages]
      .reverse()
      .find((m) => m.role === "user");
    if (lastUserMessage) {
      sendMessage(lastUserMessage.content);
    }
  }, [messages, sendMessage]);

  const suggestedPrompts = useMemo(() => DEFAULT_SUGGESTED_PROMPTS, []);

  return {
    isOpen,
    isExpanded,
    projectId: effectiveProjectId || activeProjectId,
    activeConversationId,
    conversations,
    isLoadingConversations,
    isLoadingHistory,
    messages,
    isThinking,
    thinkingStep,
    suggestedPrompts,
    isServiceDegraded,
    degradationReason: localDegradedError || serviceStatus.errorMessage,
    circuitBreakerState: serviceStatus.circuitBreakerState,
    retryAfterSeconds,
    checkServiceStatus: () => {
      setLocalDegradedError(null);
      serviceStatus.checkNow();
    },
    openChat,
    closeChat,
    toggleChat,
    toggleExpand,
    setActiveProjectId,
    switchConversation,
    newChat,
    deleteConversation,
    sendMessage,
    retryLastMessage,
    clearChat: clearMessages,
  };
}
