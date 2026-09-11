import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { IntelligenceCard } from "@pillar/shared";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import { pillarAIKeys } from "@/lib/query-keys";
import { CardSeverityBadge } from "./CardSeverityBadge";
import { IntelligenceCardDetail } from "./IntelligenceCardDetail";
import {
  Sparkles,
  Search,
  ChevronRight,
  Clock,
  Loader2,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

interface IntelligenceCardListProps {
  projectId?: string;
}

export function IntelligenceCardList({ projectId }: IntelligenceCardListProps) {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCard, setSelectedCard] = useState<IntelligenceCard | null>(
    null,
  );

  const queryFilters = {
    projectId,
    status: statusFilter !== "all" ? statusFilter : undefined,
    severity: severityFilter !== "all" ? severityFilter : undefined,
    page: 1,
    limit: 50,
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: pillarAIKeys.cardsList(queryFilters),
    queryFn: () => pillarAIApi.getCards(queryFilters),
    staleTime: 10_000,
  });

  const cards = data?.cards || [];

  const filteredCards = cards.filter((c) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.title.toLowerCase().includes(q) ||
      c.summary.toLowerCase().includes(q) ||
      c.cardType.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      {/* Controls & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A]">
        {/* Status Tabs */}
        <div className="flex items-center gap-1 bg-[#121212] p-1 rounded-lg border border-[#1E1E1E]">
          {["all", "pending_review", "approved", "rejected"].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-all ${
                statusFilter === st
                  ? "bg-[#A68B5B] text-black font-semibold shadow-sm"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              {st === "all" ? "All Cards" : st.replace(/_/g, " ")}
            </button>
          ))}
        </div>

        {/* Severity Filter & Search */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-48">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              placeholder="Search cards..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#121212] border border-[#1E1E1E] rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:border-[#A68B5B]"
            />
          </div>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#121212] border border-[#1E1E1E] rounded-lg text-white focus:outline-none focus:border-[#A68B5B]"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <button
            onClick={() => refetch()}
            className="p-2 rounded-lg bg-[#121212] border border-[#1E1E1E] text-zinc-400 hover:text-white transition-colors"
            title="Refresh Feed"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Cards List */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center p-12 bg-[#0A0A0A] border border-[#1A1A1A] rounded-xl text-zinc-400 space-y-3">
          <Loader2 className="h-6 w-6 animate-spin text-[#A68B5B]" />
          <p className="text-xs">Fetching intelligence cards...</p>
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center justify-center p-10 bg-amber-500/5 border border-amber-500/20 rounded-xl text-center space-y-3">
          <div className="p-3 bg-amber-500/10 rounded-full text-amber-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div className="space-y-1 max-w-md">
            <h4 className="text-sm font-semibold text-white">
              Intelligence Telemetry Offline
            </h4>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Real-time card generation and risk analyses are temporarily paused
              while our AI services recover. All project schedules, financial
              records, and field logs are 100% operational and safe.
            </p>
          </div>
          <button
            onClick={() => refetch()}
            className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141414] border border-[#222] hover:border-[#A68B5B]/50 text-xs font-medium text-zinc-200 hover:text-white transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#A68B5B]" />
            <span>Retry Connection</span>
          </button>
        </div>
      ) : filteredCards.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 bg-[#0A0A0A] border border-[#1A1A1A] rounded-xl text-zinc-500 space-y-2">
          <Sparkles className="h-8 w-8 text-zinc-700" />
          <p className="text-sm font-medium text-zinc-400">
            No Intelligence Cards Found
          </p>
          <p className="text-xs text-zinc-600">
            PillarAI generates cards when project mutations (delays, overruns)
            occur.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCards.map((card) => (
            <div
              key={card.id}
              onClick={() => setSelectedCard(card)}
              className="group p-5 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] hover:border-[#A68B5B]/50 transition-all cursor-pointer shadow-sm hover:shadow-md space-y-3"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-2">
                    <CardSeverityBadge severity={card.severity} />
                    <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest">
                      {card.cardType}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-white group-hover:text-[#A68B5B] transition-colors">
                    {card.title}
                  </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-zinc-500 flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {new Date(card.createdAt).toLocaleDateString()}
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-600 group-hover:text-white transition-colors" />
                </div>
              </div>

              <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                {card.summary}
              </p>

              {/* Card Footer Quick Metrics */}
              <div className="flex items-center justify-between text-xs text-zinc-500 pt-2 border-t border-[#141414]">
                <div className="flex items-center gap-4">
                  {card.analysis?.scheduleImpactDays ? (
                    <span className="text-amber-400 font-mono text-[11px]">
                      +{card.analysis.scheduleImpactDays}d delay
                    </span>
                  ) : null}
                  {card.analysis?.financialImpactAmount ? (
                    <span className="text-emerald-400 font-mono text-[11px]">
                      ${card.analysis.financialImpactAmount.toLocaleString()}{" "}
                      impact
                    </span>
                  ) : null}
                </div>

                <span className="capitalize font-mono text-[10px] px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                  {card.status.replace(/_/g, " ")}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detail Modal */}
      {selectedCard && (
        <IntelligenceCardDetail
          card={selectedCard}
          onClose={() => setSelectedCard(null)}
          onRefresh={() => refetch()}
        />
      )}
    </div>
  );
}
