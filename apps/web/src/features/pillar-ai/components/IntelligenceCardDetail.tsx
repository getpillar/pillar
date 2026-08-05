import { useState } from "react";
import type { IntelligenceCard, RecommendedAction } from "@pillar/shared";
import { CardSeverityBadge } from "./CardSeverityBadge";
import { RecommendedActionButton } from "./RecommendedActionButton";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import {
  X,
  Sparkles,
  Calendar,
  DollarSign,
  TrendingDown,
  CheckCircle2,
  XCircle,
  Clock,
} from "lucide-react";

interface IntelligenceCardDetailProps {
  card: IntelligenceCard;
  onClose: () => void;
  onRefresh?: () => void;
}

export function IntelligenceCardDetail({
  card,
  onClose,
  onRefresh,
}: IntelligenceCardDetailProps) {
  const [activeTab, setActiveTab] = useState<"actions" | "analysis" | "raw">(
    "actions",
  );
  const [isReviewing, setIsReviewing] = useState(false);

  const handleReview = async (status: "approved" | "rejected") => {
    setIsReviewing(true);
    try {
      await pillarAIApi.reviewCard(card.id, status);
      if (onRefresh) onRefresh();
      onClose();
    } catch {
      // Handled silently or state update
    } finally {
      setIsReviewing(false);
    }
  };

  const formatCurrency = (val?: number) => {
    if (!val) return null;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(val);
  };

  const actions = (card.recommendedActions || []) as RecommendedAction[];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col bg-[#0A0A0A] border border-[#1A1A1A] rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between p-6 border-b border-[#1A1A1A] bg-[#0E0E0E]">
          <div className="space-y-2 pr-6">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#A68B5B]" />
              <span className="text-xs font-mono uppercase tracking-widest text-[#A68B5B]">
                PillarAI Intelligence Card
              </span>
              <CardSeverityBadge severity={card.severity} />
            </div>
            <h2 className="text-xl font-bold text-white tracking-tight">
              {card.title}
            </h2>
            <div className="flex items-center gap-4 text-xs text-zinc-400">
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-zinc-500" />
                {new Date(card.createdAt).toLocaleString()}
              </span>
              <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 capitalize font-mono text-[10px]">
                Status: {card.status.replace(/_/g, " ")}
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800/60 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Impact Summary Bar */}
        <div className="grid grid-cols-3 gap-4 p-4 border-b border-[#1A1A1A] bg-[#080808]">
          <div className="p-3 rounded-lg bg-[#111111] border border-[#1C1C1C]">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400 mb-1">
              <Calendar className="h-3.5 w-3.5 text-amber-400" />
              <span>Schedule Impact</span>
            </div>
            <p className="text-lg font-bold text-white font-mono">
              {card.analysis.scheduleImpactDays
                ? `+${card.analysis.scheduleImpactDays} Days`
                : "0 Days"}
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[#111111] border border-[#1C1C1C]">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400 mb-1">
              <DollarSign className="h-3.5 w-3.5 text-emerald-400" />
              <span>Financial Impact</span>
            </div>
            <p className="text-lg font-bold text-white font-mono">
              {formatCurrency(card.analysis.financialImpactAmount) || "$0"}
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[#111111] border border-[#1C1C1C]">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400 mb-1">
              <TrendingDown className="h-3.5 w-3.5 text-rose-400" />
              <span>LD Exposure</span>
            </div>
            <p className="text-lg font-bold text-white font-mono">
              {formatCurrency(card.analysis.ldExposureAmount) || "$0"}
            </p>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Executive Summary */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Executive Summary
            </h3>
            <p className="text-sm text-zinc-300 leading-relaxed bg-[#111111] p-4 rounded-lg border border-[#1C1C1C]">
              {card.summary}
            </p>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center border-b border-[#1A1A1A] gap-4">
            <button
              onClick={() => setActiveTab("actions")}
              className={`pb-2 text-xs font-semibold tracking-wider transition-colors border-b-2 ${
                activeTab === "actions"
                  ? "border-[#A68B5B] text-[#A68B5B]"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Recommended Actions ({actions.length})
            </button>
            <button
              onClick={() => setActiveTab("analysis")}
              className={`pb-2 text-xs font-semibold tracking-wider transition-colors border-b-2 ${
                activeTab === "analysis"
                  ? "border-[#A68B5B] text-[#A68B5B]"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Causal Chain Analysis
            </button>
            <button
              onClick={() => setActiveTab("raw")}
              className={`pb-2 text-xs font-semibold tracking-wider transition-colors border-b-2 ${
                activeTab === "raw"
                  ? "border-[#A68B5B] text-[#A68B5B]"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Raw Output
            </button>
          </div>

          {/* Tab Panes */}
          {activeTab === "actions" && (
            <div className="space-y-3">
              {actions.length === 0 ? (
                <p className="text-xs text-zinc-500 italic">
                  No concrete actions recommended for this card.
                </p>
              ) : (
                actions.map((act) => (
                  <RecommendedActionButton
                    key={act.actionId}
                    cardId={card.id}
                    action={act}
                    onExecuted={onRefresh}
                  />
                ))
              )}
            </div>
          )}

          {activeTab === "analysis" && (
            <div className="space-y-3 bg-[#111111] p-4 rounded-lg border border-[#1C1C1C]">
              {card.analysis.causalChain &&
              card.analysis.causalChain.length > 0 ? (
                <ol className="space-y-2 list-decimal list-inside text-xs text-zinc-300">
                  {card.analysis.causalChain.map((step, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {step}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-zinc-400">
                  Risk Category:{" "}
                  <strong className="text-zinc-200 font-mono">
                    {card.analysis.riskCategory || "Multi-domain"}
                  </strong>
                </p>
              )}
            </div>
          )}

          {activeTab === "raw" && (
            <pre className="p-4 rounded-lg bg-[#050505] border border-[#1A1A1A] text-xs font-mono text-emerald-400 overflow-x-auto">
              <code>{JSON.stringify(card.analysis, null, 2)}</code>
            </pre>
          )}
        </div>

        {/* Footer Review Controls */}
        <div className="flex items-center justify-between p-4 border-t border-[#1A1A1A] bg-[#0E0E0E]">
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleReview("approved")}
              disabled={isReviewing || card.status === "approved"}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/30 transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Mark Approved</span>
            </button>
            <button
              onClick={() => handleReview("rejected")}
              disabled={isReviewing || card.status === "rejected"}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-500/20 text-rose-400 border border-rose-500/30 hover:bg-rose-500/30 transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <XCircle className="h-4 w-4" />
              <span>Reject Card</span>
            </button>
          </div>

          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800/60 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
