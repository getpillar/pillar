import {
  Calendar,
  AlertTriangle,
  Clock,
  CheckCircle,
  Upload,
  Zap,
  ChevronRight,
  ChevronDown,
  Edit2,
  X,
  Save,
  GitCompare,
} from "lucide-react";
import { useParams } from "react-router-dom";
import { useState } from "react";
import { CsvImportModal } from "@/components/ui/CsvImportModal";
import { ScheduleBaselineModal } from "@/features/tasks/components/ScheduleBaselineModal";
import { tasksApi } from "@/lib/api/tasks.api";
import { useQueryClient } from "@tanstack/react-query";
import { useProjectTimeline } from "@/features/projects/hooks/useProjectTimeline";
import type { CreateTaskInput } from "@pillar/shared";

interface TimelineTaskItem {
  id: string;
  name?: string;
  title?: string;
  status: string;
  color?: string;
  progress?: number;
  start?: string;
  end?: string;
  priority?: string;
  assignee?: string | { name: string } | null;
  daysOverdue?: number;
  dependencies?: string[];
  parentId?: string | null;
  hasChildren?: boolean;
}

export function ProjectTimelinePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const {
    isLoading,
    timelineData,
    overdueTasks,
    criticalPathTasks,
    showCriticalPath,
    setShowCriticalPath,
    updateProgressMutation,
    updateDatesMutation,
  } = useProjectTimeline();

  const [showImport, setShowImport] = useState(false);
  const [showBaselineModal, setShowBaselineModal] = useState(false);
  const [expandedParents, setExpandedParents] = useState<
    Record<string, boolean>
  >({});
  const [editingTask, setEditingTask] = useState<TimelineTaskItem | null>(null);
  const [editForm, setEditForm] = useState<{
    progress: number;
    startDate: string;
    dueDate: string;
  }>({
    progress: 0,
    startDate: "",
    dueDate: "",
  });

  const queryClient = useQueryClient();

  const handleImport = async (data: Partial<CreateTaskInput>[]) => {
    const tasksWithProject = data.map((t) => ({
      ...t,
      projectId,
    })) as CreateTaskInput[];
    await tasksApi.bulkCreate(tasksWithProject);
    await queryClient.invalidateQueries({ queryKey: ["timeline", projectId] });
  };

  const toggleParentExpand = (parentId: string) => {
    setExpandedParents((prev) => ({ ...prev, [parentId]: !prev[parentId] }));
  };

  const handleOpenEdit = (task: TimelineTaskItem) => {
    setEditingTask(task);
    setEditForm({
      progress: task.progress ?? 0,
      startDate: task.start || "",
      dueDate: task.end || "",
    });
  };

  const handleSaveEdit = () => {
    if (!editingTask) return;
    if (editForm.progress !== editingTask.progress) {
      updateProgressMutation.mutate({
        taskId: editingTask.id,
        progressPercent: editForm.progress,
      });
    }
    if (
      editForm.startDate !== editingTask.start ||
      editForm.dueDate !== editingTask.end
    ) {
      updateDatesMutation.mutate({
        taskId: editingTask.id,
        startDate: editForm.startDate || undefined,
        dueDate: editForm.dueDate || undefined,
      });
    }
    setEditingTask(null);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#A68B5B] border-t-transparent" />
      </div>
    );
  }

  if (!timelineData) {
    return (
      <div className="text-center py-12 text-[#718096]">
        No timeline data available
      </div>
    );
  }

  const { project, tasks, summary } = timelineData;
  const criticalPathSet = new Set(
    criticalPathTasks.map((c: TimelineTaskItem) => c.id),
  );

  // Calculate timeline range
  const startDate = project.startDate
    ? new Date(project.startDate)
    : new Date();
  const endDate = project.endDate
    ? new Date(project.endDate)
    : new Date(startDate.getTime() + 90 * 24 * 60 * 60 * 1000);
  const totalDays = Math.max(
    1,
    Math.ceil(
      (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
    ),
  );

  const getTaskPosition = (task: TimelineTaskItem) => {
    if (!task.start) return { left: 0, width: 10 };
    const taskStart = new Date(task.start);
    const taskEnd = task.end
      ? new Date(task.end)
      : new Date(taskStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    const daysDiff = Math.ceil(
      (taskStart.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
    );
    const taskDuration = Math.ceil(
      (taskEnd.getTime() - taskStart.getTime()) / (1000 * 60 * 60 * 24),
    );
    return {
      left: Math.max(0, (daysDiff / totalDays) * 100),
      width: Math.max(4, (taskDuration / totalDays) * 100),
    };
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#12161F] p-6 border border-[#1E2638] rounded-xl shadow-lg">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <Calendar className="h-6 w-6 text-[#A68B5B]" />
            Gantt Schedule & Timeline
          </h2>
          <p className="text-sm text-gray-400 mt-1">
            {project.startDate &&
              new Date(project.startDate).toLocaleDateString()}{" "}
            —{" "}
            {project.endDate && new Date(project.endDate).toLocaleDateString()}
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={() => setShowBaselineModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#1E2638] border border-[#2D3748] text-gray-300 hover:border-[#A68B5B] text-xs font-bold rounded-lg transition-all"
          >
            <GitCompare className="h-3.5 w-3.5 text-[#A68B5B]" />
            Baselines & Diff
          </button>

          <button
            onClick={() => setShowCriticalPath(!showCriticalPath)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-lg border transition-all ${
              showCriticalPath
                ? "bg-rose-950/60 border-rose-500 text-rose-300 shadow-rose-900/40 shadow-md"
                : "bg-[#1E2638] border-[#2D3748] text-gray-300 hover:border-[#A68B5B]"
            }`}
          >
            <Zap className="h-3.5 w-3.5 text-amber-400" />
            {showCriticalPath
              ? "Critical Path Active"
              : "Calculate Critical Path"}
          </button>

          <button
            onClick={() => setShowImport(true)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#A68B5B] text-black text-xs font-bold rounded-lg hover:bg-[#b89b6c] transition-colors shadow-md"
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV
          </button>
        </div>
      </div>

      <ScheduleBaselineModal
        isOpen={showBaselineModal}
        onClose={() => setShowBaselineModal(false)}
        projectId={projectId || ""}
      />

      {/* Summary KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-[#12161F] p-4 border border-[#1E2638] rounded-xl">
          <span className="text-xs text-gray-400 font-medium">
            Total Schedule Tasks
          </span>
          <div className="text-xl font-bold text-white mt-1">
            {summary.totalTasks}
          </div>
        </div>
        <div className="bg-[#12161F] p-4 border border-[#1E2638] rounded-xl">
          <span className="text-xs font-medium text-emerald-400">
            Completed Tasks
          </span>
          <div className="text-xl font-bold text-emerald-400 mt-1">
            {summary.completed}
          </div>
        </div>
        <div className="bg-[#12161F] p-4 border border-[#1E2638] rounded-xl">
          <span className="text-xs font-medium text-amber-400">
            In Progress
          </span>
          <div className="text-xl font-bold text-amber-400 mt-1">
            {summary.inProgress}
          </div>
        </div>
        <div className="bg-[#12161F] p-4 border border-[#1E2638] rounded-xl">
          <span className="text-xs font-medium text-rose-400">
            Overdue Tasks
          </span>
          <div className="text-xl font-bold text-rose-400 mt-1">
            {summary.overdue}
          </div>
        </div>
      </div>

      <CsvImportModal
        isOpen={showImport}
        onClose={() => setShowImport(false)}
        title="Import Tasks"
        fields={[
          { key: "title", label: "Task Title", required: true },
          { key: "description", label: "Description" },
          { key: "priority", label: "Priority (low, medium, high, urgent)" },
          { key: "startDate", label: "Start Date (YYYY-MM-DD)" },
          { key: "dueDate", label: "Due Date (YYYY-MM-DD)" },
        ]}
        onImport={handleImport}
      />

      {/* Overdue Alert */}
      {overdueTasks.length > 0 && (
        <div className="bg-rose-950/20 border border-rose-600/30 rounded-xl p-4">
          <h3 className="font-semibold text-rose-300 flex items-center gap-2 mb-2 text-sm">
            <AlertTriangle className="h-4 w-4 text-rose-400" /> Overdue Critical
            Path Tasks ({overdueTasks.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {overdueTasks.slice(0, 6).map((task: TimelineTaskItem) => (
              <div
                key={task.id}
                className="flex items-center justify-between p-2 bg-[#1A202C] border border-[#2D3748] rounded text-xs text-gray-200"
              >
                <span className="truncate font-medium">{task.title}</span>
                <span className="text-rose-400 font-mono font-bold shrink-0 ml-2">
                  +{task.daysOverdue}d
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Gantt Chart Container */}
      <div className="bg-[#12161F] rounded-xl border border-[#1E2638] overflow-hidden shadow-xl">
        {/* Timeline Axis Header */}
        <div className="border-b border-[#1E2638] bg-[#0F131C] p-4 flex items-center">
          <div className="w-80 flex-shrink-0 font-bold text-xs text-[#A68B5B] uppercase tracking-wider">
            Task Name & Progress
          </div>
          <div className="flex-1 relative">
            <div className="flex justify-between text-xs font-mono text-gray-400">
              {[...Array(6)].map((_, i) => {
                const date = new Date(
                  startDate.getTime() +
                    (i / 5) * totalDays * 24 * 60 * 60 * 1000,
                );
                return (
                  <span key={i} className="px-1">
                    {date.toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Task Rows */}
        {tasks.length === 0 ? (
          <div className="text-center py-12 text-gray-500 italic">
            No tasks scheduled for this project.
          </div>
        ) : (
          <div className="divide-y divide-[#1E2638]/60">
            {tasks.map((task: TimelineTaskItem) => {
              const position = getTaskPosition(task);
              const isCritical = criticalPathSet.has(task.id);
              const isExpanded = expandedParents[task.id];

              return (
                <div
                  key={task.id}
                  className={`flex items-center hover:bg-[#1A202C]/60 transition-colors ${
                    isCritical ? "bg-rose-950/10" : ""
                  }`}
                >
                  {/* Left WBS Column */}
                  <div className="w-80 flex-shrink-0 p-3 flex items-center justify-between border-r border-[#1E2638]">
                    <div className="flex items-center gap-2 truncate pr-2">
                      {task.hasChildren ? (
                        <button
                          onClick={() => toggleParentExpand(task.id)}
                          className="text-gray-400 hover:text-white"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      ) : task.status === "completed" ? (
                        <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <Clock className="h-4 w-4 text-amber-400 shrink-0" />
                      )}

                      <span
                        className={`text-sm truncate font-medium ${
                          task.status === "completed"
                            ? "text-gray-500 line-through"
                            : "text-gray-100"
                        }`}
                      >
                        {task.name || task.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isCritical && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 bg-rose-900/60 text-rose-300 rounded border border-rose-500/40">
                          CPM
                        </span>
                      )}
                      <button
                        onClick={() => handleOpenEdit(task)}
                        className="p-1 text-gray-400 hover:text-[#A68B5B] transition-colors"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Right Timeline Canvas */}
                  <div className="flex-1 p-3 relative h-12 flex items-center">
                    <div
                      className={`absolute h-7 rounded-lg transition-all border ${
                        isCritical
                          ? "bg-rose-600/80 border-rose-400 shadow-rose-900/50 shadow"
                          : task.status === "completed"
                            ? "bg-emerald-600/70 border-emerald-400"
                            : "bg-blue-600/70 border-blue-400"
                      }`}
                      style={{
                        left: `${position.left}%`,
                        width: `${position.width}%`,
                        minWidth: "28px",
                      }}
                    >
                      {/* Progress Inner Bar */}
                      {(task.progress ?? 0) > 0 && (
                        <div
                          className="h-full bg-white/20 rounded-lg transition-all"
                          style={{ width: `${task.progress}%` }}
                        />
                      )}
                      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white drop-shadow">
                        {task.progress ?? 0}%
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Task Edit Modal */}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-[#12161F] border border-[#1E2638] rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#1E2638] pb-3">
              <h3 className="text-lg font-bold text-white">
                Update Task Progress & Schedule
              </h3>
              <button
                onClick={() => setEditingTask(null)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div>
                <label className="text-xs font-semibold text-gray-300 block mb-1">
                  Progress Percentage ({editForm.progress}%)
                </label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={editForm.progress}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      progress: Number(e.target.value),
                    })
                  }
                  className="w-full h-2 bg-[#1A202C] rounded-lg appearance-none cursor-pointer accent-[#A68B5B]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-300 block mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={editForm.startDate}
                  onChange={(e) =>
                    setEditForm({ ...editForm, startDate: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#1A202C] border border-[#2D3748] rounded-lg text-white focus:outline-none focus:border-[#A68B5B]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-300 block mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={editForm.dueDate}
                  onChange={(e) =>
                    setEditForm({ ...editForm, dueDate: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#1A202C] border border-[#2D3748] rounded-lg text-white focus:outline-none focus:border-[#A68B5B]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setEditingTask(null)}
                className="px-4 py-2 text-xs text-gray-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#A68B5B] text-black font-bold text-xs rounded-lg hover:bg-[#b89b6c] transition-colors"
              >
                <Save className="h-3.5 w-3.5" /> Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
