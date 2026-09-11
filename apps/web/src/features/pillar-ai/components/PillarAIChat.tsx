import React, { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Sparkles,
  X,
  Send,
  Maximize2,
  Minimize2,
  Trash2,
  Copy,
  Check,
  Building2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Clock,
  Coins,
  ChevronDown,
  Plus,
  MessageSquare,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { projectsApi } from "@/lib/api/projects.api";
import { projectKeys } from "@/lib/query-keys";
import { usePillarAIChat } from "../hooks/usePillarAIChat";

interface PillarAIChatProps {
  projectId?: string;
  defaultOpen?: boolean;
}

function formatRelativeTime(dateInput: string | Date | undefined): string {
  if (!dateInput) return "";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const now = new Date();
  const diffMs = Math.max(0, now.getTime() - date.getTime());
  const diffMins = Math.floor(diffMs / (1000 * 60));
  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function PillarAIChat({ projectId: propProjectId }: PillarAIChatProps) {
  const {
    isOpen,
    isExpanded,
    projectId,
    activeConversationId,
    conversations,
    isLoadingConversations,
    isLoadingHistory,
    messages,
    isThinking,
    thinkingStep,
    suggestedPrompts,
    isServiceDegraded,
    retryAfterSeconds,
    checkServiceStatus,
    closeChat,
    toggleExpand,
    setActiveProjectId,
    switchConversation,
    newChat,
    deleteConversation,
    sendMessage,
    retryLastMessage,
    clearChat,
  } = usePillarAIChat({ projectId: propProjectId });

  const [inputPrompt, setInputPrompt] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showProjectPicker, setShowProjectPicker] = useState(false);
  const [showConversationPicker, setShowConversationPicker] = useState(false);
  const [userHasScrolledUp, setUserHasScrolledUp] = useState(false);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Fetch projects for project context switcher
  const { data: projectsData } = useQuery({
    queryKey: projectKeys.list(""),
    queryFn: () => projectsApi.list(),
    enabled: isOpen,
    staleTime: 60_000,
  });

  // Safe extraction of project items
  const projects: Array<{ id: string; name: string }> =
    projectsData?.data?.data?.items ||
    projectsData?.data?.items ||
    projectsData?.data ||
    [];

  const currentProject = projects.find((p) => p.id === projectId);
  const activeConversation = conversations.find(
    (c) => c.id === activeConversationId,
  );
  const activeChatTitle = activeConversation?.title || "New Chat";

  // Auto-scroll to bottom unless user scrolled up
  useEffect(() => {
    if (messagesContainerRef.current && !userHasScrolledUp) {
      messagesContainerRef.current.scrollTop =
        messagesContainerRef.current.scrollHeight;
    }
  }, [messages, isThinking, thinkingStep, userHasScrolledUp]);

  // Focus textarea when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => textareaRef.current?.focus(), 150);
    }
  }, [isOpen]);

  // Keyboard shortcut: Escape to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        closeChat();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, closeChat]);

  // Handle scroll detection
  const handleScroll = () => {
    if (!messagesContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } =
      messagesContainerRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 40;
    setUserHasScrolledUp(!isAtBottom);
  };

  const handleSend = async () => {
    if (!inputPrompt.trim() || isThinking) return;
    const textToSend = inputPrompt;
    if (isServiceDegraded) {
      await sendMessage(textToSend);
      return;
    }
    setInputPrompt("");
    setUserHasScrolledUp(false);
    const result = (await sendMessage(textToSend)) as
      | { success: boolean; isCircuitOpen?: boolean }
      | undefined;
    if (result && !result.success && result.isCircuitOpen) {
      setInputPrompt(textToSend);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Fallback
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-label="PillarAI Assistant"
      className={`fixed top-0 right-0 z-50 h-screen flex flex-col bg-[#0D0D0D] border-l border-[#222222] shadow-2xl transition-all duration-300 ease-in-out animate-in slide-in-from-right ${
        isExpanded ? "w-full md:w-[720px]" : "w-full sm:w-[460px]"
      }`}
    >
      {/* Header */}
      <header className="h-16 px-4 border-b border-[#1E1E1E] bg-[#111111]/95 backdrop-blur-md flex items-center justify-between shrink-0 select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#262016] to-[#121212] border border-[#A68B5B]/30 flex items-center justify-center shrink-0 shadow-sm">
            <Sparkles className="h-4 w-4 text-[#A68B5B]" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-white tracking-tight">
                PillarAI Assistant
              </h2>
              <span className="px-1.5 py-0.2 bg-[#A68B5B]/15 text-[#A68B5B] border border-[#A68B5B]/30 rounded text-[9px] font-mono uppercase tracking-wider">
                Agentic PM
              </span>
            </div>

            {/* Scope selectors row: Project and Conversation */}
            <div className="flex items-center gap-2">
              {/* Project Context selector pill */}
              <div className="relative">
                <button
                  onClick={() => {
                    setShowProjectPicker(!showProjectPicker);
                    setShowConversationPicker(false);
                  }}
                  className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors truncate max-w-[130px] sm:max-w-[160px]"
                  title={currentProject?.name || "Select project context"}
                >
                  <Building2 className="h-3 w-3 text-[#A68B5B] shrink-0" />
                  <span className="truncate">
                    {currentProject?.name ||
                      (projectId
                        ? `Project: ${projectId.slice(0, 8)}...`
                        : "Select Project")}
                  </span>
                  <ChevronDown className="h-3 w-3 opacity-60 shrink-0" />
                </button>

                {showProjectPicker && (
                  <div className="absolute top-full left-0 mt-1 w-64 max-h-56 overflow-y-auto bg-[#161616] border border-[#2A2A2A] rounded-lg shadow-xl z-50 p-1 space-y-0.5">
                    <div className="px-2 py-1 text-[10px] uppercase font-bold text-zinc-500 tracking-wider">
                      Select Project Scope
                    </div>
                    {projects.length === 0 ? (
                      <div className="p-2 text-xs text-zinc-500 italic">
                        No projects found
                      </div>
                    ) : (
                      projects.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => {
                            setActiveProjectId(p.id);
                            setShowProjectPicker(false);
                          }}
                          className={`w-full text-left px-2 py-1.5 rounded text-xs truncate transition-colors flex items-center gap-2 ${
                            projectId === p.id
                              ? "bg-[#A68B5B]/20 text-white font-medium"
                              : "text-zinc-300 hover:bg-zinc-800"
                          }`}
                        >
                          <Building2 className="h-3 w-3 text-[#A68B5B] shrink-0" />
                          <span className="truncate">{p.name}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <span className="text-zinc-600 text-xs">•</span>

              {/* Conversation history picker pill */}
              <div className="relative">
                <button
                  onClick={() => {
                    setShowConversationPicker(!showConversationPicker);
                    setShowProjectPicker(false);
                  }}
                  className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors truncate max-w-[130px] sm:max-w-[160px]"
                  title={activeChatTitle}
                  aria-label="Previous chats"
                >
                  <MessageSquare className="h-3 w-3 text-[#A68B5B] shrink-0" />
                  <span className="truncate">{activeChatTitle}</span>
                  <ChevronDown className="h-3 w-3 opacity-60 shrink-0" />
                </button>

                {showConversationPicker && (
                  <div className="absolute top-full left-0 mt-1 w-72 max-h-64 overflow-y-auto bg-[#161616] border border-[#2A2A2A] rounded-lg shadow-xl z-50 p-1 space-y-1">
                    <button
                      onClick={() => {
                        newChat();
                        setShowConversationPicker(false);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded text-xs text-[#A68B5B] hover:bg-[#A68B5B]/15 transition-colors flex items-center gap-2 font-medium"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>New Chat</span>
                    </button>

                    <div className="border-t border-zinc-800/80 my-1" />

                    <div className="px-2 py-0.5 text-[10px] uppercase font-bold text-zinc-500 tracking-wider">
                      Recent Chats
                    </div>

                    {isLoadingConversations ? (
                      <div className="p-3 text-center text-xs text-zinc-500 flex items-center justify-center gap-2">
                        <RefreshCw className="h-3 w-3 animate-spin text-[#A68B5B]" />
                        <span>Loading chats...</span>
                      </div>
                    ) : conversations.length === 0 ? (
                      <div className="p-2 text-xs text-zinc-500 italic">
                        No past conversations
                      </div>
                    ) : (
                      conversations.map((c) => (
                        <div
                          key={c.id}
                          className={`group flex items-center justify-between px-2 py-1.5 rounded text-xs transition-colors cursor-pointer ${
                            activeConversationId === c.id
                              ? "bg-[#A68B5B]/20 text-white font-medium"
                              : "text-zinc-300 hover:bg-zinc-800"
                          }`}
                          onClick={() => {
                            switchConversation(c.id);
                            setShowConversationPicker(false);
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <MessageSquare className="h-3 w-3 text-[#A68B5B] shrink-0" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs leading-tight">
                                {c.title || "Conversation"}
                              </p>
                              <p className="text-[10px] text-zinc-500">
                                {formatRelativeTime(c.updatedAt)}
                              </p>
                            </div>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteConversation(c.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-400 text-zinc-500 transition-opacity"
                            title="Delete conversation"
                            aria-label={`Delete conversation ${c.title || c.id}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Header Action Buttons */}
        <div className="flex items-center gap-1 text-zinc-400">
          <button
            onClick={newChat}
            className="px-2 py-1 flex items-center gap-1 bg-[#A68B5B]/10 hover:bg-[#A68B5B]/20 text-[#A68B5B] border border-[#A68B5B]/30 rounded-lg text-xs font-medium transition-colors"
            title="Start new chat"
            aria-label="New chat"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">New Chat</span>
          </button>

          {messages.length > 0 && (
            <button
              onClick={clearChat}
              className="p-2 hover:text-white hover:bg-white/5 rounded-lg transition-colors"
              title="Clear conversation"
              aria-label="Clear conversation"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}

          <button
            onClick={toggleExpand}
            className="p-2 hover:text-white hover:bg-white/5 rounded-lg transition-colors hidden sm:flex items-center justify-center"
            title={isExpanded ? "Collapse width" : "Expand width"}
            aria-label={isExpanded ? "Collapse width" : "Expand width"}
          >
            {isExpanded ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>

          <button
            onClick={closeChat}
            className="p-2 hover:text-white hover:bg-white/5 rounded-lg transition-colors"
            title="Close (Esc)"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Graceful Degradation / Outage Notice */}
      {isServiceDegraded && (
        <div
          role="status"
          aria-live="polite"
          className="mx-4 mt-3 p-3 rounded-xl bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-transparent border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5 animate-in fade-in duration-300 shrink-0"
        >
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-amber-300">
                AI Reasoning Paused (Graceful Degradation)
              </span>
              {retryAfterSeconds ? (
                <span className="text-[10px] font-mono text-amber-400 bg-amber-500/20 px-1.5 py-0.5 rounded shrink-0">
                  Recovery probe in ~{retryAfterSeconds}s
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-zinc-300 leading-relaxed">
              Upstream AI models are currently experiencing an outage or
              maintenance. Core project operations, tasks, budgets, and change
              orders remain 100% operational.
            </p>
            <div className="pt-1 flex items-center gap-3">
              <button
                onClick={checkServiceStatus}
                className="text-[11px] text-amber-300 hover:text-amber-200 font-medium underline flex items-center gap-1 transition-colors"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Check AI Recovery Status</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Messages Viewport */}
      <div
        ref={messagesContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto p-4 space-y-4 scroll-smooth scrollbar-thin scrollbar-thumb-zinc-800"
      >
        {isLoadingHistory ? (
          <div className="h-full flex flex-col justify-center items-center text-center px-4 py-8 space-y-3">
            <RefreshCw className="h-6 w-6 text-[#A68B5B] animate-spin" />
            <span className="text-xs text-zinc-400">
              Loading conversation history...
            </span>
          </div>
        ) : messages.length === 0 ? (
          /* Empty State */
          <div className="h-full flex flex-col justify-center items-center text-center px-4 py-8 space-y-6">
            <div className="relative">
              <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-[#2A2318] to-[#121212] border border-[#A68B5B]/30 flex items-center justify-center shadow-lg shadow-[#A68B5B]/5">
                <Sparkles className="h-7 w-7 text-[#A68B5B]" />
              </div>
              <div className="absolute -bottom-1 -right-1 h-3.5 w-3.5 bg-emerald-500 rounded-full border-2 border-[#0D0D0D]" />
            </div>

            <div className="space-y-2 max-w-sm">
              <h3 className="text-base font-semibold text-white tracking-tight">
                How can PillarAI assist your project?
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                I am connected directly to your project’s schedule CPM, budget
                line items, EVM indicators, pending RFIs, and risk radar.
              </p>
            </div>

            {/* Suggested Prompts */}
            <div className="w-full space-y-2 pt-2 text-left">
              <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider px-1">
                Suggested Questions
              </span>
              <div className="grid grid-cols-1 gap-2">
                {suggestedPrompts.map((prompt, idx) => (
                  <button
                    key={idx}
                    onClick={() => sendMessage(prompt)}
                    className="p-2.5 rounded-xl bg-[#141414] hover:bg-[#1A1A1A] border border-[#222222] hover:border-[#A68B5B]/40 text-left text-xs text-zinc-300 hover:text-white transition-all group flex items-start gap-2 shadow-sm"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#A68B5B] shrink-0 mt-0.5 opacity-70 group-hover:opacity-100 transition-opacity" />
                    <span className="leading-snug">{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Message List */
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`group relative transition-all duration-200 ${
                  msg.role === "user"
                    ? "bg-[#1F1B14] text-zinc-100 border border-[#3A3123] rounded-2xl rounded-tr-sm px-4 py-2.5 max-w-[85%] text-xs sm:text-sm shadow-sm"
                    : "bg-[#141414] text-zinc-100 border border-[#242424] rounded-2xl rounded-tl-sm px-4 py-3 max-w-[94%] text-xs sm:text-sm shadow-md"
                }`}
              >
                {/* Assistant header avatar & role */}
                {msg.role === "assistant" && (
                  <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-zinc-800/60 text-[11px] text-zinc-400">
                    <div className="flex items-center gap-1.5 font-medium text-white">
                      <Sparkles className="h-3 w-3 text-[#A68B5B]" />
                      <span>PillarAI</span>
                    </div>

                    <div className="flex items-center gap-1">
                      {msg.status === "complete" && msg.content && (
                        <button
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="p-1 text-zinc-500 hover:text-zinc-200 rounded transition-colors"
                          title="Copy response"
                          aria-label="Copy response"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Message Content */}
                {msg.role === "user" ? (
                  <p className="whitespace-pre-wrap leading-relaxed">
                    {msg.content}
                  </p>
                ) : msg.status === "sending" && !msg.content ? (
                  /* Thinking skeleton state */
                  <div className="space-y-2 py-1">
                    <div className="flex items-center gap-2 text-xs text-[#A68B5B]">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span className="font-medium animate-pulse">
                        {thinkingStep}
                      </span>
                    </div>
                    <div className="h-2 bg-zinc-800/80 rounded w-3/4 animate-pulse" />
                    <div className="h-2 bg-zinc-800/60 rounded w-1/2 animate-pulse" />
                  </div>
                ) : (
                  /* Formatted Markdown response */
                  <div className="space-y-2 leading-relaxed text-zinc-200">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        p: ({ children }) => (
                          <p className="mb-2 last:mb-0 leading-relaxed text-zinc-300">
                            {children}
                          </p>
                        ),
                        h1: ({ children }) => (
                          <h1 className="text-base font-bold text-white mt-3 mb-1.5">
                            {children}
                          </h1>
                        ),
                        h2: ({ children }) => (
                          <h2 className="text-sm font-semibold text-white mt-2.5 mb-1">
                            {children}
                          </h2>
                        ),
                        h3: ({ children }) => (
                          <h3 className="text-xs font-semibold text-[#A68B5B] mt-2 mb-0.5">
                            {children}
                          </h3>
                        ),
                        ul: ({ children }) => (
                          <ul className="list-disc pl-4 space-y-1 my-1.5 text-zinc-300">
                            {children}
                          </ul>
                        ),
                        ol: ({ children }) => (
                          <ol className="list-decimal pl-4 space-y-1 my-1.5 text-zinc-300">
                            {children}
                          </ol>
                        ),
                        li: ({ children }) => (
                          <li className="text-xs leading-relaxed">
                            {children}
                          </li>
                        ),
                        blockquote: ({ children }) => (
                          <blockquote className="border-l-2 border-[#A68B5B] pl-3 py-0.5 text-zinc-400 italic my-2 text-xs bg-[#A68B5B]/5 rounded-r">
                            {children}
                          </blockquote>
                        ),
                        table: ({ children }) => (
                          <div className="overflow-x-auto my-2 rounded border border-zinc-800">
                            <table className="min-w-full text-xs text-left border-collapse">
                              {children}
                            </table>
                          </div>
                        ),
                        th: ({ children }) => (
                          <th className="bg-zinc-900/90 px-2.5 py-1 text-zinc-300 font-semibold border-b border-zinc-800 text-[11px]">
                            {children}
                          </th>
                        ),
                        td: ({ children }) => (
                          <td className="px-2.5 py-1 border-b border-zinc-800/60 text-zinc-300 text-[11px]">
                            {children}
                          </td>
                        ),
                        strong: ({ children }) => (
                          <strong className="text-white font-semibold">
                            {children}
                          </strong>
                        ),
                        code: ({ className, children, ...props }) => {
                          const isInline = !className;
                          return isInline ? (
                            <code
                              className="bg-black/60 px-1 py-0.5 rounded text-[11px] font-mono text-[#E4E4E7] border border-zinc-800"
                              {...props}
                            >
                              {children}
                            </code>
                          ) : (
                            <div className="bg-black/70 p-2.5 rounded-lg border border-zinc-800 my-2 overflow-x-auto">
                              <code
                                className="text-[11px] font-mono text-zinc-300 block"
                                {...props}
                              >
                                {children}
                              </code>
                            </div>
                          );
                        },
                      }}
                    >
                      {msg.content}
                    </ReactMarkdown>

                    {/* Progressive typing blinker */}
                    {msg.status === "sending" && (
                      <span className="inline-block w-1.5 h-3 bg-[#A68B5B] ml-1 animate-pulse" />
                    )}
                  </div>
                )}

                {/* Error Banner */}
                {msg.status === "error" && (
                  <div className="mt-2 pt-2 border-t border-red-500/20 flex items-center justify-between text-xs text-rose-400">
                    <div className="flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Request could not be completed</span>
                    </div>
                    <button
                      onClick={retryLastMessage}
                      className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px] font-medium transition-colors"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {/* Telemetry / Metadata Footer */}
                {msg.status === "complete" && msg.metadata && (
                  <div className="mt-2.5 pt-1.5 border-t border-zinc-800/60 flex items-center gap-3 text-[10px] text-zinc-500 font-mono">
                    {msg.metadata.durationMs && (
                      <span className="flex items-center gap-1">
                        <Clock className="h-2.5 w-2.5" />
                        {(msg.metadata.durationMs / 1000).toFixed(1)}s
                      </span>
                    )}

                    {msg.metadata.usage && (
                      <span className="flex items-center gap-1">
                        <Coins className="h-2.5 w-2.5" />
                        {(msg.metadata.usage.inputTokens || 0) +
                          (msg.metadata.usage.outputTokens || 0)}{" "}
                        tokens
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer / Input Area */}
      <footer className="p-3 border-t border-[#1E1E1E] bg-[#111111]/90 backdrop-blur-md shrink-0 space-y-2">
        <div className="relative flex items-end gap-2 bg-[#171717] border border-[#282828] focus-within:border-[#A68B5B]/60 rounded-xl p-2 transition-colors">
          <textarea
            ref={textareaRef}
            value={inputPrompt}
            onChange={(e) => setInputPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isServiceDegraded
                ? "AI reasoning is temporarily paused — you can still draft and save your query..."
                : projectId
                  ? "Ask about CPM schedules, budget variance, RFIs, EVM..."
                  : "Select project above to query project data..."
            }
            rows={1}
            className="flex-1 bg-transparent text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 resize-none outline-none max-h-28 scrollbar-thin"
          />

          <button
            onClick={handleSend}
            disabled={!inputPrompt.trim() || isThinking}
            className="p-2 rounded-lg bg-[#A68B5B] hover:bg-[#B89B6A] disabled:bg-zinc-800 text-black disabled:text-zinc-600 transition-all shrink-0 active:scale-95"
            title="Send (Enter)"
            aria-label="Send message"
          >
            {isThinking ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <div className="flex items-center justify-between px-1 text-[10px] text-zinc-500">
          <span>
            Press <kbd className="font-mono text-zinc-400">Enter</kbd> to send,{" "}
            <kbd className="font-mono text-zinc-400">Shift+Enter</kbd> for
            newline
          </span>
          <span className="hidden sm:inline">
            Grounded with tenant isolation
          </span>
        </div>
      </footer>
    </div>
  );
}
