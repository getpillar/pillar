import { useState, useEffect } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  Layers,
  Activity,
  Trash2,
  Save,
  Plus,
  GitBranch,
  ShieldCheck,
  Edit3,
} from "lucide-react";

import { formatDate } from "@pillar/shared";
import {
  useTasks,
  TASK_STATUS_CONFIG,
  TASK_PRIORITY_CONFIG,
} from "@/features/tasks/hooks/useTasks";
import { CreateTaskModal } from "@/features/tasks/components/CreateTaskModal";
import type {
  Task,
  TaskStatus,
  TaskPriority,
  UpdateTaskInput,
} from "@pillar/shared";

export function TaskDetailPage() {
  const { projectId, taskId } = useParams<{
    projectId: string;
    taskId: string;
  }>();
  const navigate = useNavigate();

  const {
    allTasks,
    cpmData,
    criticalPathSet,
    isLoading,
    updateTaskMutation,
    updateProgressMutation,
    completeTaskMutation,
    deleteTaskMutation,
    createTaskMutation,
  } = useTasks(projectId);

  const task = allTasks.find((t) => t.id === taskId);
  const isCritical = taskId ? criticalPathSet.has(taskId) : false;

  // Edit form state
  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<TaskStatus>("pending");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [estimatedHours, setEstimatedHours] = useState<string>("");
  const [actualHours, setActualHours] = useState<string>("");
  const [progressPercent, setProgressPercent] = useState<number>(0);

  // Subtask creation modal
  const [isSubtaskModalOpen, setIsSubtaskModalOpen] = useState(false);

  useEffect(() => {
    if (task) {
      setTitle(task.title || "");
      setDescription(task.description || "");
      setStatus(task.status as TaskStatus);
      setPriority(task.priority as TaskPriority);
      setStartDate(
        task.startDate
          ? new Date(task.startDate).toISOString().split("T")[0]
          : "",
      );
      setDueDate(
        task.dueDate ? new Date(task.dueDate).toISOString().split("T")[0] : "",
      );
      setEstimatedHours(
        task.estimatedHours != null ? String(task.estimatedHours) : "",
      );
      setActualHours(task.actualHours != null ? String(task.actualHours) : "");
      setProgressPercent(task.progressPercent || 0);
    }
  }, [task]);

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto py-16 text-center text-[#737373] text-sm">
        <Clock className="h-6 w-6 animate-spin mx-auto mb-2 text-[#A68B5B]" />
        Loading task details...
      </div>
    );
  }

  if (!task) {
    return (
      <div className="max-w-5xl mx-auto py-16 text-center">
        <Layers className="h-10 w-10 text-[#3A3A3A] mx-auto mb-3" />
        <h2 className="text-base font-semibold text-white">Task not found</h2>
        <p className="text-xs text-[#737373] mt-1">
          This task may have been removed or does not exist in this project.
        </p>
        <Link
          to={`/projects/${projectId}/tasks`}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-[#1A1A1A] hover:bg-[#262626] text-white text-xs font-semibold uppercase tracking-wider rounded transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Tasks
        </Link>
      </div>
    );
  }

  const handleSaveDetails = async () => {
    if (!taskId) return;
    const updatePayload: UpdateTaskInput = {
      title: title.trim() || undefined,
      description: description.trim() || undefined,
      status,
      priority,
      startDate: startDate || undefined,
      dueDate: dueDate || undefined,
      estimatedHours: estimatedHours ? Number(estimatedHours) : undefined,
      actualHours: actualHours ? Number(actualHours) : undefined,
    };

    await updateTaskMutation.mutateAsync({ id: taskId, data: updatePayload });
    setIsEditing(false);
  };

  const handleProgressChange = (val: number) => {
    setProgressPercent(val);
    if (taskId) {
      updateProgressMutation.mutate({ id: taskId, progressPercent: val });
    }
  };

  // Find parent task, child subtasks, and dependency tasks
  const parentTask = task.parentId
    ? allTasks.find((t) => t.id === task.parentId)
    : null;
  const childSubtasks = allTasks.filter((t) => t.parentId === task.id);
  const predecessorTasks = (task.dependsOn || [])
    .map((depId) => allTasks.find((t) => t.id === depId))
    .filter(Boolean) as Task[];
  const successorTasks = allTasks.filter((t) => t.dependsOn?.includes(task.id));

  // Find CPM metrics for this task
  const cpmMetric = cpmData?.tasks.find((m) => m.taskId === task.id);

  const statusCfg =
    TASK_STATUS_CONFIG[task.status as TaskStatus] || TASK_STATUS_CONFIG.pending;
  const priorityCfg =
    TASK_PRIORITY_CONFIG[task.priority] || TASK_PRIORITY_CONFIG.medium;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Back Navigation */}
      <Link
        to={`/projects/${projectId}/tasks`}
        className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#737373] hover:text-white transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Task List
      </Link>

      {/* Main Task Header Card */}
      <div className="p-6 bg-[#0F0F0F] border border-[#262626] rounded-lg relative overflow-hidden space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-2 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              {task.wbsNumber && (
                <span className="px-2.5 py-0.5 bg-[#171717] border border-[#2E2E2E] text-xs font-mono text-[#A68B5B] font-bold rounded">
                  {task.wbsNumber}
                </span>
              )}
              <span
                className={`px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border ${statusCfg.bg} ${statusCfg.text} ${statusCfg.border}`}
              >
                {statusCfg.label}
              </span>
              <span
                className={`px-2.5 py-0.5 text-[10px] font-semibold uppercase rounded ${priorityCfg.bg} ${priorityCfg.text}`}
              >
                {priorityCfg.label} Priority
              </span>
              {isCritical && (
                <span className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded flex items-center gap-1">
                  <Activity className="h-3.5 w-3.5" />
                  Critical Path (0d Float)
                </span>
              )}
            </div>

            {isEditing ? (
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full text-xl font-bold text-white bg-[#171717] border border-[#2E2E2E] px-3 py-1.5 rounded focus:outline-none focus:border-[#A68B5B]"
              />
            ) : (
              <h1 className="text-2xl font-bold text-white tracking-tight">
                {task.title}
              </h1>
            )}

            {parentTask && (
              <p className="text-xs text-[#737373] flex items-center gap-1.5">
                <span>Parent Phase:</span>
                <Link
                  to={`/projects/${projectId}/tasks/${parentTask.id}`}
                  className="text-[#A68B5B] hover:underline font-medium"
                >
                  {parentTask.wbsNumber ? `[${parentTask.wbsNumber}] ` : ""}
                  {parentTask.title}
                </Link>
              </p>
            )}
          </div>

          {/* Header Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            {isEditing ? (
              <>
                <button
                  onClick={() => setIsEditing(false)}
                  className="px-3.5 py-2 bg-[#1A1A1A] hover:bg-[#262626] text-zinc-300 text-xs font-semibold uppercase tracking-wider rounded transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveDetails}
                  disabled={updateTaskMutation.isPending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#A68B5B] hover:bg-[#8F7448] text-[#0A0A0A] text-xs font-bold uppercase tracking-wider rounded transition-colors shadow"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setIsEditing(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#171717] hover:bg-[#222222] border border-[#2E2E2E] text-zinc-200 text-xs font-semibold uppercase tracking-wider rounded transition-colors"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
                {task.status !== "completed" ? (
                  <button
                    onClick={() => completeTaskMutation.mutate(task.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-400 text-xs font-bold uppercase tracking-wider rounded transition-colors"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Complete
                  </button>
                ) : (
                  <span className="px-3.5 py-2 bg-emerald-500/10 text-emerald-400 text-xs font-semibold rounded flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4" />
                    Completed
                  </span>
                )}
                <button
                  onClick={() => {
                    if (confirm(`Delete task "${task.title}"?`)) {
                      deleteTaskMutation.mutate(task.id, {
                        onSuccess: () =>
                          navigate(`/projects/${projectId}/tasks`),
                      });
                    }
                  }}
                  className="p-2 text-[#666666] hover:text-rose-400 bg-[#171717] hover:bg-rose-500/10 border border-[#2E2E2E] rounded transition-colors"
                  title="Delete Task"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Interactive Progress Bar */}
        <div className="pt-4 border-t border-[#212121] space-y-2">
          <div className="flex justify-between items-center text-xs font-semibold">
            <span className="text-[#A3A3A3] uppercase tracking-wider">
              Completion Progress
            </span>
            <span className="text-white font-bold">{progressPercent}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={progressPercent}
            onChange={(e) => handleProgressChange(Number(e.target.value))}
            className="w-full h-2 bg-[#212121] rounded-lg appearance-none cursor-pointer accent-[#A68B5B]"
          />
          <div className="flex items-center gap-2 pt-1">
            {[0, 25, 50, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => handleProgressChange(pct)}
                className={`px-2.5 py-1 text-[10px] font-bold rounded border transition-colors ${
                  progressPercent === pct
                    ? "bg-[#A68B5B] text-[#0A0A0A] border-[#A68B5B]"
                    : "bg-[#171717] text-[#888888] border-[#2A2A2A] hover:text-white"
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Grid: Details & CPM Float Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left 2 Cols: Description & Schedule */}
        <div className="md:col-span-2 space-y-6">
          {/* Scope / Description */}
          <div className="p-5 bg-[#0F0F0F] border border-[#262626] rounded-lg space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#A3A3A3]">
              Scope of Work & Notes
            </h3>
            {isEditing ? (
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Enter description, technical requirements, or safety conditions..."
                className="w-full p-3 bg-[#171717] border border-[#2E2E2E] text-white text-sm rounded focus:outline-none focus:border-[#A68B5B] placeholder-[#525252]"
              />
            ) : (
              <p className="text-sm text-zinc-300 whitespace-pre-wrap leading-relaxed">
                {task.description || (
                  <span className="text-[#555555] italic">
                    No description provided.
                  </span>
                )}
              </p>
            )}
          </div>

          {/* Predecessors and Successors CPM Network */}
          <div className="p-5 bg-[#0F0F0F] border border-[#262626] rounded-lg space-y-4">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-[#A68B5B]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#A3A3A3]">
                Dependency Network
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Predecessors */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#888888] uppercase tracking-wider">
                  Predecessors (Must Finish First)
                </p>
                {predecessorTasks.length === 0 ? (
                  <p className="text-xs text-[#555555] italic">
                    None (Root prerequisite)
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {predecessorTasks.map((pt) => (
                      <Link
                        key={pt.id}
                        to={`/projects/${projectId}/tasks/${pt.id}`}
                        className="block p-2 bg-[#141414] hover:bg-[#1C1C1C] border border-[#262626] rounded text-xs transition-colors"
                      >
                        <span className="text-zinc-200 font-semibold truncate block">
                          {pt.wbsNumber ? `[${pt.wbsNumber}] ` : ""}
                          {pt.title}
                        </span>
                        <span className="text-[10px] text-[#737373] uppercase">
                          {pt.status} • {pt.progressPercent}%
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Successors */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#888888] uppercase tracking-wider">
                  Successors (Blocked until this finishes)
                </p>
                {successorTasks.length === 0 ? (
                  <p className="text-xs text-[#555555] italic">
                    None (Leaf task)
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {successorTasks.map((st) => (
                      <Link
                        key={st.id}
                        to={`/projects/${projectId}/tasks/${st.id}`}
                        className="block p-2 bg-[#141414] hover:bg-[#1C1C1C] border border-[#262626] rounded text-xs transition-colors"
                      >
                        <span className="text-zinc-200 font-semibold truncate block">
                          {st.wbsNumber ? `[${st.wbsNumber}] ` : ""}
                          {st.title}
                        </span>
                        <span className="text-[10px] text-[#737373] uppercase">
                          {st.status} • {st.progressPercent}%
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Child Subtasks Section */}
          <div className="p-5 bg-[#0F0F0F] border border-[#262626] rounded-lg space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#A68B5B]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#A3A3A3]">
                  Subtasks & Child Phases ({childSubtasks.length})
                </h3>
              </div>
              <button
                onClick={() => setIsSubtaskModalOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-1 bg-[#171717] hover:bg-[#222222] border border-[#2E2E2E] text-zinc-300 text-xs font-semibold rounded transition-colors"
              >
                <Plus className="h-3.5 w-3.5 text-[#A68B5B]" />
                Add Subtask
              </button>
            </div>

            {childSubtasks.length === 0 ? (
              <p className="text-xs text-[#555555] italic py-2">
                No child subtasks defined. This task is a leaf node in the WBS.
              </p>
            ) : (
              <div className="divide-y divide-[#212121] border border-[#262626] rounded overflow-hidden">
                {childSubtasks.map((sub) => (
                  <Link
                    key={sub.id}
                    to={`/projects/${projectId}/tasks/${sub.id}`}
                    className="p-3 bg-[#141414] hover:bg-[#1A1A1A] flex items-center justify-between text-xs transition-colors block"
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      {sub.wbsNumber && (
                        <span className="font-mono text-[#A68B5B] font-semibold text-[11px]">
                          {sub.wbsNumber}
                        </span>
                      )}
                      <span className="font-semibold text-zinc-200 truncate">
                        {sub.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[10px] uppercase text-[#737373]">
                        {sub.status}
                      </span>
                      <span className="font-bold text-white text-[11px]">
                        {sub.progressPercent}%
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 1 Col: Schedule Dates & CPM Float */}
        <div className="space-y-6">
          {/* Schedule & Estimation Card */}
          <div className="p-5 bg-[#0F0F0F] border border-[#262626] rounded-lg space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#A3A3A3]">
              Schedule & Hours
            </h3>

            <div className="space-y-3 text-xs">
              <div>
                <span className="block text-[10px] uppercase text-[#737373] font-semibold">
                  Start Date
                </span>
                {isEditing ? (
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 bg-[#171717] border border-[#2E2E2E] text-white text-xs rounded [color-scheme:dark]"
                  />
                ) : (
                  <span className="text-zinc-200 font-medium">
                    {task.startDate ? formatDate(task.startDate) : "Not set"}
                  </span>
                )}
              </div>

              <div>
                <span className="block text-[10px] uppercase text-[#737373] font-semibold">
                  Due Date
                </span>
                {isEditing ? (
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 bg-[#171717] border border-[#2E2E2E] text-white text-xs rounded [color-scheme:dark]"
                  />
                ) : (
                  <span className="text-zinc-200 font-medium">
                    {task.dueDate ? formatDate(task.dueDate) : "Not set"}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#212121]">
                <div>
                  <span className="block text-[10px] uppercase text-[#737373] font-semibold">
                    Est. Hours
                  </span>
                  {isEditing ? (
                    <input
                      type="number"
                      value={estimatedHours}
                      onChange={(e) => setEstimatedHours(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 bg-[#171717] border border-[#2E2E2E] text-white text-xs rounded"
                    />
                  ) : (
                    <span className="text-zinc-200 font-medium">
                      {task.estimatedHours != null
                        ? `${task.estimatedHours}h`
                        : "N/A"}
                    </span>
                  )}
                </div>

                <div>
                  <span className="block text-[10px] uppercase text-[#737373] font-semibold">
                    Actual Hours
                  </span>
                  {isEditing ? (
                    <input
                      type="number"
                      value={actualHours}
                      onChange={(e) => setActualHours(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 bg-[#171717] border border-[#2E2E2E] text-white text-xs rounded"
                    />
                  ) : (
                    <span className="text-zinc-200 font-medium">
                      {task.actualHours != null
                        ? `${task.actualHours}h`
                        : "N/A"}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* CPM Network Float Card */}
          <div className="p-5 bg-[#0F0F0F] border border-[#262626] rounded-lg space-y-4">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#A68B5B]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#A3A3A3]">
                CPM Schedule Analysis
              </h3>
            </div>

            {cpmMetric ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between p-2.5 bg-[#141414] rounded border border-[#212121]">
                  <span className="text-[#888888]">Duration:</span>
                  <span className="font-bold text-white">
                    {cpmMetric.durationDays} days
                  </span>
                </div>

                <div className="flex items-center justify-between p-2.5 bg-[#141414] rounded border border-[#212121]">
                  <span className="text-[#888888]">Total Float (Slack):</span>
                  <span
                    className={`font-bold ${
                      cpmMetric.isCritical
                        ? "text-amber-400"
                        : "text-emerald-400"
                    }`}
                  >
                    {cpmMetric.totalFloatDays} days
                  </span>
                </div>

                <div className="flex items-center justify-between p-2.5 bg-[#141414] rounded border border-[#212121]">
                  <span className="text-[#888888]">Free Float:</span>
                  <span className="font-bold text-zinc-300">
                    {cpmMetric.freeFloatDays} days
                  </span>
                </div>

                <div className="p-3 bg-[#141414] rounded border border-[#212121] grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-[9px] uppercase text-[#666666] block">
                      Early Start
                    </span>
                    Day {cpmMetric.earlyStartDays}
                  </div>
                  <div>
                    <span className="text-[9px] uppercase text-[#666666] block">
                      Early Finish
                    </span>
                    Day {cpmMetric.earlyFinishDays}
                  </div>
                  <div>
                    <span className="text-[9px] uppercase text-[#666666] block">
                      Late Start
                    </span>
                    Day {cpmMetric.lateStartDays}
                  </div>
                  <div>
                    <span className="text-[9px] uppercase text-[#666666] block">
                      Late Finish
                    </span>
                    Day {cpmMetric.lateFinishDays}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#666666] italic">
                CPM metrics will be calculated once the project task network is
                evaluated.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Subtask Creation Modal */}
      {projectId && (
        <CreateTaskModal
          isOpen={isSubtaskModalOpen}
          onClose={() => setIsSubtaskModalOpen(false)}
          onSubmit={async (data) => {
            await createTaskMutation.mutateAsync(data);
          }}
          projectId={projectId}
          existingTasks={allTasks}
          initialParentId={task.id}
          isSubmitting={createTaskMutation.isPending}
        />
      )}
    </div>
  );
}
