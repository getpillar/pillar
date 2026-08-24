import { X, Activity, AlertTriangle, ShieldCheck, Clock } from "lucide-react";
import type { CpmAnalysisResult } from "@pillar/shared";

interface CpmSummaryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cpmData: CpmAnalysisResult | null;
  projectName?: string;
}

export function CpmSummaryDrawer({
  isOpen,
  onClose,
  cpmData,
  projectName,
}: CpmSummaryDrawerProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-xl bg-[#0F0F0F] border-l border-[#262626] shadow-2xl flex flex-col">
          {/* Header */}
          <div className="px-6 py-5 border-b border-[#262626] bg-[#141414] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-[#A68B5B]/10 border border-[#A68B5B]/30 rounded text-[#A68B5B]">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white tracking-wide">
                  Critical Path Method (CPM)
                </h2>
                <p className="text-xs text-[#737373] mt-0.5">
                  {projectName || "Project Schedule Network Analysis"}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="text-[#737373] hover:text-white transition-colors p-1"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {!cpmData ? (
              <div className="text-center py-12 text-[#737373]">
                <Clock className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">No CPM analysis data available yet.</p>
                <p className="text-xs mt-1">
                  Add tasks with dates and durations to generate schedule
                  networks.
                </p>
              </div>
            ) : (
              <>
                {/* Stats Summary Grid */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 bg-[#141414] border border-[#262626] rounded">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A3A3A3]">
                      Total Duration
                    </p>
                    <p className="text-2xl font-bold text-white mt-1">
                      {cpmData.totalDurationDays}{" "}
                      <span className="text-xs font-normal text-[#737373]">
                        days
                      </span>
                    </p>
                  </div>

                  <div className="p-4 bg-[#141414] border border-[#262626] rounded">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A3A3A3]">
                      Critical Path Tasks
                    </p>
                    <p className="text-2xl font-bold text-amber-400 mt-1">
                      {cpmData.criticalPathTaskIds.length}{" "}
                      <span className="text-xs font-normal text-[#737373]">
                        of {cpmData.tasks.length}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Critical Path Explanation Banner */}
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded flex items-start gap-3">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-200/90 leading-relaxed">
                    <strong>Zero-Float Warning:</strong> Tasks highlighted in
                    amber form the critical path. Any delay in these tasks
                    directly impacts the overall project completion milestone.
                  </div>
                </div>

                {/* Task-by-Task Float Table */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider">
                    Schedule Float & Slack Analysis
                  </h3>

                  <div className="border border-[#262626] rounded overflow-hidden">
                    <div className="divide-y divide-[#212121]">
                      {cpmData.tasks.map((task) => (
                        <div
                          key={task.taskId}
                          className={`p-3 text-xs flex flex-col gap-2 transition-colors ${
                            task.isCritical
                              ? "bg-amber-500/5 hover:bg-amber-500/10"
                              : "bg-[#141414] hover:bg-[#1A1A1A]"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`font-semibold truncate max-w-[280px] ${
                                task.isCritical
                                  ? "text-amber-300"
                                  : "text-zinc-200"
                              }`}
                            >
                              {task.title}
                            </span>
                            {task.isCritical ? (
                              <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/40 rounded">
                                Critical (0d Float)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 rounded flex items-center gap-1">
                                <ShieldCheck className="h-3 w-3" />
                                {task.totalFloatDays}d Float
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-4 gap-2 text-[11px] text-[#888888] bg-[#0D0D0D] p-2 rounded border border-[#222222]">
                            <div>
                              <span className="block text-[9px] uppercase text-[#555555]">
                                ES
                              </span>
                              Day {task.earlyStartDays}
                            </div>
                            <div>
                              <span className="block text-[9px] uppercase text-[#555555]">
                                EF
                              </span>
                              Day {task.earlyFinishDays}
                            </div>
                            <div>
                              <span className="block text-[9px] uppercase text-[#555555]">
                                LS
                              </span>
                              Day {task.lateStartDays}
                            </div>
                            <div>
                              <span className="block text-[9px] uppercase text-[#555555]">
                                LF
                              </span>
                              Day {task.lateFinishDays}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Drawer Footer */}
          <div className="p-4 border-t border-[#262626] bg-[#141414] flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-zinc-300 hover:text-white bg-[#222222] hover:bg-[#2A2A2A] rounded transition-colors"
            >
              Close Analyzer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
