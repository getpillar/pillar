import { useEffect, useRef, useCallback, useMemo } from "react";
import { useParams } from "react-router-dom";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import type { ChatMessage, AIChatResponse } from "@pillar/shared";
import {
  usePillarAIChatStore,
  type PillarChatMessage,
} from "../stores/usePillarAIChatStore";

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
    messages,
    isThinking,
    thinkingStep,
    openChat,
    closeChat,
    toggleChat,
    toggleExpand,
    setActiveProjectId,
    addMessage,
    updateLastMessage,
    setIsThinking,
    clearMessages,
  } = usePillarAIChatStore();

  const thinkingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const streamTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Sync route projectId with store
  useEffect(() => {
    if (effectiveProjectId && effectiveProjectId !== activeProjectId) {
      setActiveProjectId(effectiveProjectId);
    }
  }, [effectiveProjectId, activeProjectId, setActiveProjectId]);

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

      try {
        const result = await pillarAIApi.chat({
          projectId: targetProjectId,
          message: trimmed,
          history,
        });

        if (thinkingIntervalRef.current) {
          clearInterval(thinkingIntervalRef.current);
          thinkingIntervalRef.current = null;
        }

        const durationMs = Date.now() - startTime;
        streamTextProgressively(result.response, result, durationMs);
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

        updateLastMessage({
          content:
            "⚠️ **PillarAI Error**: Unable to complete reasoning. " +
            (errorMessage.includes("Guardrail")
              ? "The prompt violated security or safety guardrails."
              : errorMessage),
          status: "error",
          error: errorMessage,
        });
      }
    },
    [
      effectiveProjectId,
      activeProjectId,
      isThinking,
      messages,
      addMessage,
      setIsThinking,
      updateLastMessage,
      streamTextProgressively,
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
    messages,
    isThinking,
    thinkingStep,
    suggestedPrompts,
    openChat,
    closeChat,
    toggleChat,
    toggleExpand,
    setActiveProjectId,
    sendMessage,
    retryLastMessage,
    clearChat: clearMessages,
  };
}
