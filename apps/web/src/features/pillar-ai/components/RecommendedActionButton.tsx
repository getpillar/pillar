import { useState } from "react";
import type { RecommendedAction } from "@pillar/shared";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import { Play, Check, AlertCircle, Loader2 } from "lucide-react";

interface RecommendedActionButtonProps {
  cardId: string;
  action: RecommendedAction;
  onExecuted?: () => void;
  disabled?: boolean;
}

export function RecommendedActionButton({
  cardId,
  action,
  onExecuted,
  disabled = false,
}: RecommendedActionButtonProps) {
  const [isExecuting, setIsExecuting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExecute = async () => {
    if (isExecuting || isSuccess || disabled) return;

    setIsExecuting(true);
    setError(null);

    try {
      await pillarAIApi.executeAction(cardId, action.actionId);
      setIsSuccess(true);
      if (onExecuted) onExecuted();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Execution failed";
      setError(msg);
    } finally {
      setIsExecuting(false);
    }
  };

  const formatCost = (amount: number) => {
    if (!amount) return null;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(amount);
  };

  return (
    <div className="flex flex-col gap-1.5 p-3 rounded-lg bg-[#141414] border border-[#222222] hover:border-[#333333] transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#A68B5B]">
              {action.type.replace(/_/g, " ")}
            </span>
            {action.estimatedScheduleImpactDays > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 font-mono">
                +{action.estimatedScheduleImpactDays}d delay
              </span>
            )}
          </div>
          <p className="text-sm font-medium text-zinc-200 mt-1">
            {action.label}
          </p>
        </div>

        <button
          onClick={handleExecute}
          disabled={disabled || isExecuting || isSuccess}
          className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all shrink-0 ${
            isSuccess
              ? "bg-green-500/20 text-green-400 border border-green-500/30 cursor-default"
              : error
                ? "bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30"
                : "bg-[#A68B5B] hover:bg-[#B89B6A] text-black font-semibold shadow-sm active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
          }`}
        >
          {isExecuting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Executing...</span>
            </>
          ) : isSuccess ? (
            <>
              <Check className="h-3.5 w-3.5" />
              <span>Executed</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Approve & Execute</span>
            </>
          )}
        </button>
      </div>

      <div className="flex items-center justify-between text-xs text-zinc-400 pt-1 border-t border-[#1C1C1C]">
        <span>
          Est. Cost:{" "}
          <strong className="text-zinc-200 font-mono">
            {formatCost(action.estimatedCost) || "$0"}
          </strong>
        </span>
        <span className="capitalize text-zinc-500">
          Risk: {action.riskLevel}
        </span>
      </div>

      {error && (
        <div className="flex items-center gap-1.5 text-xs text-red-400 mt-1">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
