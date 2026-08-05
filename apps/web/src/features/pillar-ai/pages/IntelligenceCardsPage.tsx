import { useState } from "react";
import { useParams } from "react-router-dom";
import { IntelligenceCardList } from "../components/IntelligenceCardList";
import { usePillarAISSE } from "../hooks/usePillarAISSE";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import { Sparkles, Play, Loader2, Radio } from "lucide-react";

export function IntelligenceCardsPage() {
  const { projectId } = useParams<{ projectId?: string }>();
  const [isTriggering, setIsTriggering] = useState(false);
  const [triggerMessage, setTriggerMessage] = useState<string | null>(null);
  const { isConnected } = usePillarAISSE();

  const handleManualTrigger = async () => {
    if (!projectId || isTriggering) return;
    setIsTriggering(true);
    setTriggerMessage(null);

    try {
      const res = await pillarAIApi.triggerAnalysis(projectId, "TASK_DELAYED");
      setTriggerMessage(`Analysis job queued! (Job ID: ${res.jobId || "ok"})`);
    } catch {
      setTriggerMessage("Failed to trigger analysis.");
    } finally {
      setIsTriggering(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-[#14120E] via-[#0D0D0D] to-[#0A0A0A] border border-[#262016]">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <Sparkles className="h-5 w-5 text-[#A68B5B]" />
            <h1 className="text-2xl font-bold text-white tracking-tight">
              PillarAI Intelligence Feed
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono border ${
                isConnected
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : "bg-zinc-800 text-zinc-500 border-zinc-700"
              }`}
            >
              <Radio
                className={`h-3 w-3 ${isConnected ? "animate-pulse" : ""}`}
              />
              <span>
                {isConnected ? "Live SSE Connected" : "Connecting..."}
              </span>
            </span>
          </div>
          <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
            Autonomous background AI engine evaluating cross-domain project
            mutations (schedule delays, budget overruns, overdue RFIs) to
            provide actionable mitigation strategies.
          </p>
        </div>

        {projectId && (
          <div className="flex flex-col items-end gap-2">
            <button
              onClick={handleManualTrigger}
              disabled={isTriggering}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#A68B5B] hover:bg-[#B89B6A] text-black transition-all flex items-center gap-2 shadow-lg active:scale-95 disabled:opacity-50"
            >
              {isTriggering ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
              <span>Trigger Manual Analysis</span>
            </button>
            {triggerMessage && (
              <span className="text-[11px] text-[#A68B5B] font-mono">
                {triggerMessage}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Main Cards List */}
      <IntelligenceCardList projectId={projectId} />
    </div>
  );
}
