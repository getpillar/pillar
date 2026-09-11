import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { IntelligenceCard } from "@pillar/shared";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import { pillarAIKeys } from "@/lib/query-keys";
import { CardSeverityBadge } from "./CardSeverityBadge";
import { IntelligenceCardDetail } from "./IntelligenceCardDetail";
import {
  Sparkles,
  ChevronRight,
  Loader2,
  ArrowRight,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { Link } from "react-router-dom";

interface AIInsightsFeedProps {
  projectId: string;
}

export function AIInsightsFeed({ projectId }: AIInsightsFeedProps) {
  const [selectedCard, setSelectedCard] = useState<IntelligenceCard | null>(
    null,
  );

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: pillarAIKeys.cardsList({ projectId, limit: 5 }),
    queryFn: () => pillarAIApi.getCards({ projectId, limit: 5 }),
    staleTime: 15_000,
  });

  const cards = data?.cards || [];

  return (
    <div className="space-y-4 p-5 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#A68B5B]" />
          <h3 className="text-sm font-semibold text-white tracking-tight">
            PillarAI Insights
          </h3>
        </div>

        <Link
          to={`/projects/${projectId}/pillar-ai`}
          className="text-xs text-[#A68B5B] hover:text-[#B89B6A] font-medium flex items-center gap-1 transition-colors"
        >
          <span>View All</span>
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center p-6 text-zinc-500 space-x-2">
          <Loader2 className="h-4 w-4 animate-spin text-[#A68B5B]" />
          <span className="text-xs">Analyzing project telemetry...</span>
        </div>
      ) : isError ? (
        <div className="p-4 rounded-lg bg-amber-500/5 border border-amber-500/20 text-center space-y-2">
          <div className="flex items-center justify-center gap-1.5 text-xs text-amber-400 font-medium">
            <AlertCircle className="h-3.5 w-3.5" />
            <span>AI telemetry feed temporarily offline</span>
          </div>
          <p className="text-[11px] text-zinc-500">
            Core project schedules and field logs are unaffected.
          </p>
          <button
            onClick={() => refetch()}
            className="text-[11px] text-[#A68B5B] hover:underline inline-flex items-center gap-1 transition-colors"
          >
            <RefreshCw className="h-2.5 w-2.5" /> Retry
          </button>
        </div>
      ) : cards.length === 0 ? (
        <p className="text-xs text-zinc-500 italic p-4 text-center">
          No active intelligence alerts for this project.
        </p>
      ) : (
        <div className="space-y-2">
          {cards.map((card) => (
            <div
              key={card.id}
              onClick={() => setSelectedCard(card)}
              className="p-3 rounded-lg bg-[#111111] border border-[#1C1C1C] hover:border-[#A68B5B]/40 transition-colors cursor-pointer flex items-center justify-between gap-3 group"
            >
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <CardSeverityBadge
                    severity={card.severity}
                    showIcon={false}
                  />
                  <span className="text-[10px] text-zinc-500 truncate font-mono">
                    {card.cardType}
                  </span>
                </div>
                <h4 className="text-xs font-medium text-zinc-200 group-hover:text-white truncate">
                  {card.title}
                </h4>
              </div>

              <ChevronRight className="h-4 w-4 text-zinc-600 group-hover:text-white transition-colors shrink-0" />
            </div>
          ))}
        </div>
      )}

      {selectedCard && (
        <IntelligenceCardDetail
          card={selectedCard}
          onClose={() => setSelectedCard(null)}
        />
      )}
    </div>
  );
}
