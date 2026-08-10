import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tasksApi } from "@/lib/api/tasks.api";
import {
  X,
  Camera,
  GitCompare,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Calendar,
} from "lucide-react";
import type { ScheduleBaselineDiff } from "@pillar/shared";

interface BaselineItem {
  id: string;
  name: string;
  description?: string | null;
  createdAt: string;
}

interface ScheduleBaselineModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
}

export function ScheduleBaselineModal({
  isOpen,
  onClose,
  projectId,
}: ScheduleBaselineModalProps) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"list" | "create" | "compare">("list");
  const [baselineName, setBaselineName] = useState("");
  const [baselineDescription, setBaselineDescription] = useState("");
  const [selectedBaselineId, setSelectedBaselineId] = useState<string | null>(
    null,
  );

  const { data: baselinesRes, isLoading: isLoadingBaselines } = useQuery({
    queryKey: ["schedule-baselines", projectId],
    queryFn: () => tasksApi.getBaselines(projectId),
    enabled: isOpen && !!projectId,
  });

  const baselines: BaselineItem[] = baselinesRes?.data?.data ?? [];

  const { data: diff, isLoading: isLoadingDiff } =
    useQuery<ScheduleBaselineDiff | null>({
      queryKey: ["schedule-baseline-diff", projectId, selectedBaselineId],
      queryFn: async () => {
        if (!selectedBaselineId) return null;
        const res = await tasksApi.compareBaseline(
          projectId,
          selectedBaselineId,
        );
        return res.data.data;
      },
      enabled: isOpen && mode === "compare" && !!selectedBaselineId,
    });

  const captureMutation = useMutation({
    mutationFn: (data: { name: string; description?: string }) =>
      tasksApi.captureBaseline(projectId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["schedule-baselines", projectId],
      });
      setMode("list");
      setBaselineName("");
      setBaselineDescription("");
    },
  });

  const handleCaptureSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!baselineName.trim()) return;
    captureMutation.mutate({
      name: baselineName.trim(),
      description: baselineDescription.trim() || undefined,
    });
  };

  const handleSelectCompare = (baselineId: string) => {
    setSelectedBaselineId(baselineId);
    setMode("compare");
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-in fade-in-80">
      <div className="w-full max-w-2xl bg-[#0A0A0A] border-l border-[#1A1A1A] h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="p-6 border-b border-[#1A1A1A] flex items-center justify-between bg-[#111111]">
          <div>
            <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-1">
              Schedule Variance & Control
            </p>
            <h2 className="text-xl font-bold text-white tracking-tight">
              Schedule Baselines & Comparisons
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-[#4A5568] hover:text-white transition-colors rounded"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Toolbar Mode Switcher */}
        <div className="p-4 border-b border-[#1A1A1A] flex items-center justify-between bg-[#0A0A0A]">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMode("list")}
              className={`px-3 py-1 text-xs font-semibold rounded transition-colors uppercase tracking-wider ${
                mode === "list"
                  ? "bg-[#A68B5B] text-[#0A0A0A]"
                  : "bg-[#111111] text-[#718096] border border-[#1A1A1A] hover:text-white"
              }`}
            >
              Saved Baselines
            </button>
            {mode === "compare" && (
              <span className="text-xs font-medium text-[#A68B5B] bg-[#A68B5B]/10 border border-[#A68B5B]/20 px-2.5 py-1 rounded">
                Comparing Baseline Diff
              </span>
            )}
          </div>

          {mode !== "create" && (
            <button
              onClick={() => setMode("create")}
              className="px-3 py-1.5 bg-[#111] border border-[#1A1A1A] text-white text-xs font-semibold rounded hover:bg-[#1A1A1A] flex items-center gap-1.5 transition-colors uppercase tracking-wider"
            >
              <Camera className="h-3.5 w-3.5 text-[#A68B5B]" />
              Capture Baseline
            </button>
          )}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {mode === "create" && (
            <form
              onSubmit={handleCaptureSubmit}
              className="space-y-4 bg-[#111111] p-5 rounded border border-[#1A1A1A]"
            >
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                Capture Current Schedule Snapshot
              </h3>
              <p className="text-xs text-[#718096]">
                Save target start/finish dates for all tasks in the project to
                measure delay drift and critical path shifts.
              </p>

              <div>
                <label className="block text-xs text-[#718096] uppercase mb-1 font-medium">
                  Baseline Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g., Initial Execution Baseline v1.0"
                  value={baselineName}
                  onChange={(e) => setBaselineName(e.target.value)}
                  className="w-full p-2.5 bg-[#0A0A0A] border border-[#1A1A1A] text-white text-sm rounded focus:border-[#A68B5B] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[#718096] uppercase mb-1 font-medium">
                  Description
                </label>
                <textarea
                  rows={3}
                  placeholder="Notes about schedule constraints, weather buffers, milestone targets..."
                  value={baselineDescription}
                  onChange={(e) => setBaselineDescription(e.target.value)}
                  className="w-full p-2.5 bg-[#0A0A0A] border border-[#1A1A1A] text-white text-sm rounded focus:border-[#A68B5B] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMode("list")}
                  className="px-3 py-1.5 border border-[#1A1A1A] text-xs font-semibold text-[#718096] rounded uppercase hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={captureMutation.isPending}
                  className="px-4 py-1.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-semibold rounded uppercase hover:bg-[#8A7048] disabled:opacity-50"
                >
                  {captureMutation.isPending ? "Saving..." : "Save Baseline"}
                </button>
              </div>
            </form>
          )}

          {mode === "list" &&
            (isLoadingBaselines ? (
              <div className="flex flex-col items-center justify-center h-48 text-[#718096]">
                <Clock className="h-8 w-8 animate-spin text-[#A68B5B] mb-3" />
                <p className="text-sm">Fetching baselines...</p>
              </div>
            ) : baselines.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 text-[#718096] text-center border border-dashed border-[#1A1A1A] rounded p-8">
                <Calendar
                  className="h-10 w-10 text-[#2A2A2A] mb-3"
                  strokeWidth={1}
                />
                <p className="text-white font-medium">No baselines captured</p>
                <p className="text-xs text-[#4A5568] mt-1">
                  Capture a schedule baseline to compare planned vs actual
                  milestone completion dates.
                </p>
              </div>
            ) : (
              baselines.map((b) => (
                <div
                  key={b.id}
                  className="p-4 rounded border border-[#1A1A1A] bg-[#111111] flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-white">{b.name}</h4>
                      <span className="text-[10px] text-[#A68B5B] bg-[#A68B5B]/10 px-2 py-0.5 rounded uppercase">
                        {new Date(b.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    {b.description && (
                      <p className="text-xs text-[#718096] mt-1">
                        {b.description}
                      </p>
                    )}
                  </div>

                  <button
                    onClick={() => handleSelectCompare(b.id)}
                    className="px-3 py-1.5 bg-[#1A1A1A] hover:bg-[#2A2A2A] text-xs font-semibold text-white rounded border border-[#2A2A2A] flex items-center gap-1.5 transition-colors uppercase tracking-wider shrink-0"
                  >
                    <GitCompare className="h-3.5 w-3.5 text-[#A68B5B]" />
                    Compare Diff
                  </button>
                </div>
              ))
            ))}

          {mode === "compare" &&
            (isLoadingDiff ? (
              <div className="flex flex-col items-center justify-center h-48 text-[#718096]">
                <Clock className="h-8 w-8 animate-spin text-[#A68B5B] mb-3" />
                <p className="text-sm">Calculating schedule variance diff...</p>
              </div>
            ) : !diff ? (
              <div className="text-center py-12 text-[#718096]">
                Unable to load baseline comparison diff.
              </div>
            ) : (
              <div className="space-y-4">
                {/* Summary Cards */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 bg-[#111111] border border-[#1A1A1A] rounded text-center">
                    <span className="text-xs text-[#718096] uppercase block">
                      Delayed
                    </span>
                    <span className="text-lg font-bold text-red-400">
                      {diff.delayedTasksCount} Tasks
                    </span>
                  </div>
                  <div className="p-3 bg-[#111111] border border-[#1A1A1A] rounded text-center">
                    <span className="text-xs text-[#718096] uppercase block">
                      Ahead / Fast
                    </span>
                    <span className="text-lg font-bold text-green-400">
                      {diff.acceleratedTasksCount} Tasks
                    </span>
                  </div>
                  <div className="p-3 bg-[#111111] border border-[#1A1A1A] rounded text-center">
                    <span className="text-xs text-[#718096] uppercase block">
                      On Schedule
                    </span>
                    <span className="text-lg font-bold text-[#A68B5B]">
                      {diff.unchangedTasksCount} Tasks
                    </span>
                  </div>
                </div>

                {/* Variance List */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#718096] uppercase tracking-wider">
                    Task Schedule Variances vs {diff.baselineName}
                  </h4>

                  {diff.taskVariances.map((tv) => (
                    <div
                      key={tv.taskId}
                      className={`p-3 rounded border flex items-center justify-between text-xs transition-all ${
                        tv.status === "delayed"
                          ? "border-red-900/30 bg-red-950/10"
                          : tv.status === "accelerated"
                            ? "border-green-900/30 bg-green-950/10"
                            : "border-[#1A1A1A] bg-[#111111]"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {tv.status === "delayed" ? (
                          <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
                        ) : tv.status === "accelerated" ? (
                          <CheckCircle2 className="h-4 w-4 text-green-400 shrink-0" />
                        ) : (
                          <Clock className="h-4 w-4 text-[#A68B5B] shrink-0" />
                        )}
                        <span className="font-semibold text-white">
                          {tv.title}
                        </span>
                      </div>

                      <div className="text-right font-mono">
                        {tv.finishVarianceDays > 0 ? (
                          <span className="text-red-400 font-bold">
                            +{tv.finishVarianceDays} days late
                          </span>
                        ) : tv.finishVarianceDays < 0 ? (
                          <span className="text-green-400 font-bold">
                            {tv.finishVarianceDays} days ahead
                          </span>
                        ) : (
                          <span className="text-[#718096]">On Schedule</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
