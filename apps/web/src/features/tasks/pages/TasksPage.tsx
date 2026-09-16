import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  Layers,
  Plus,
  Search,
  Activity,
  Camera,
  Calendar,
  CheckCircle2,
  Clock,
  Trash2,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import { formatDate } from "@pillar/shared";
import {
  useTasks,
  TASK_STATUS_CONFIG,
  TASK_PRIORITY_CONFIG,
} from "@/features/tasks/hooks/useTasks";
import { CreateTaskModal } from "@/features/tasks/components/CreateTaskModal";
import { CpmSummaryDrawer } from "@/features/tasks/components/CpmSummaryDrawer";
import { ScheduleBaselineModal } from "@/features/tasks/components/ScheduleBaselineModal";
import { useProjectsList } from "@/features/projects/hooks/useProjects";
import type { TaskStatus } from "@pillar/shared";

export function TasksPage() {
  const params = useParams<{ projectId?: string }>();
  const { projects, isLoading: isLoadingProjects } = useProjectsList();

  // Active Project ID from URL param or fallback to first available project
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const activeProjectId =
    params.projectId ||
    selectedProjectId ||
    (projects[0] as { id: string } | undefined)?.id ||
    "";
  const activeProject = (projects as Array<{ id: string; name: string }>).find(
    (p) => p.id === activeProjectId,
  );

  const {
    tasks,
    allTasks,
    cpmData,
    criticalPathSet,
    stats,
    filters,
    setFilters,
    isLoading: isLoadingTasks,
    createTaskMutation,
    completeTaskMutation,
    deleteTaskMutation,
  } = useTasks(activeProjectId);

  // Modals & Drawers state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCpmDrawerOpen, setIsCpmDrawerOpen] = useState(false);
  const [isBaselineModalOpen, setIsBaselineModalOpen] = useState(false);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Link
              to="/projects"
              className="text-xs font-semibold tracking-[0.2em] text-[#A68B5B] uppercase hover:underline"
            >
              Projects
            </Link>
            {activeProject && (
              <>
                <ChevronRight className="h-3 w-3 text-[#525252]" />
                <Link
                  to={`/projects/${activeProjectId}`}
                  className="text-xs text-[#8A8A8A] hover:text-white truncate max-w-[200px]"
                >
                  {activeProject.name}
                </Link>
              </>
            )}
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-3">
            <Layers className="h-6 w-6 text-[#A68B5B]" />
            Work Breakdown & Task Management
          </h1>
          <p className="text-xs text-[#737373] mt-1">
            Hierarchical task tracking, CPM float analysis, and schedule
            baseline management
          </p>
        </div>

        {/* Header Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Project Switcher if on global /tasks route */}
          {!params.projectId && projects.length > 1 && (
            <select
              value={activeProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="px-3 py-2 bg-[#141414] border border-[#2E2E2E] text-white text-xs rounded focus:outline-none focus:border-[#A68B5B]"
            >
              {(projects as Array<{ id: string; name: string }>).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          {activeProjectId && (
            <Link
              to={`/projects/${activeProjectId}/timeline`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#141414] text-zinc-300 border border-[#2E2E2E] text-xs font-semibold tracking-wider uppercase hover:bg-[#1F1F1F] hover:text-white rounded transition-colors"
            >
              <Calendar className="h-3.5 w-3.5 text-[#A68B5B]" />
              Gantt Timeline
            </Link>
          )}

          <button
            onClick={() => setIsCpmDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#141414] text-amber-300 border border-amber-500/30 text-xs font-semibold tracking-wider uppercase hover:bg-amber-500/10 rounded transition-colors"
          >
            <Activity className="h-3.5 w-3.5 text-amber-400" />
            CPM Analyzer
          </button>

          <button
            onClick={() => setIsBaselineModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#141414] text-zinc-300 border border-[#2E2E2E] text-xs font-semibold tracking-wider uppercase hover:bg-[#1F1F1F] hover:text-white rounded transition-colors"
          >
            <Camera className="h-3.5 w-3.5 text-[#A68B5B]" />
            Baselines
          </button>

          <button
            onClick={() => setIsCreateModalOpen(true)}
            disabled={!activeProjectId}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#A68B5B] hover:bg-[#8F7448] text-[#0A0A0A] text-xs font-bold tracking-wider uppercase rounded transition-colors shadow disabled:opacity-50"
            aria-label="Create Task"
            data-testid="create-task-button"
          >
            <Plus className="h-4 w-4" />
            Create Task
          </button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="p-4 bg-[#0F0F0F] border border-[#262626] rounded">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Total Tasks
          </p>
          <p className="text-xl font-bold text-white mt-1">{stats.total}</p>
        </div>

        <div className="p-4 bg-[#0F0F0F] border border-[#262626] rounded">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A68B5B]">
            In Progress
          </p>
          <p className="text-xl font-bold text-[#A68B5B] mt-1">
            {stats.inProgress}
          </p>
        </div>

        <div className="p-4 bg-[#0F0F0F] border border-[#262626] rounded">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Completed
          </p>
          <p className="text-xl font-bold text-emerald-400 mt-1">
            {stats.completed}
          </p>
        </div>

        <div className="p-4 bg-[#0F0F0F] border border-[#262626] rounded">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
            Critical Path
          </p>
          <p className="text-xl font-bold text-amber-400 mt-1">
            {stats.criticalCount}{" "}
            <span className="text-xs font-normal text-[#737373]">tasks</span>
          </p>
        </div>

        <div className="p-4 bg-[#0F0F0F] border border-[#262626] rounded">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">
            Blocked
          </p>
          <p className="text-xl font-bold text-rose-400 mt-1">
            {stats.blocked}
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between p-3.5 bg-[#0F0F0F] border border-[#262626] rounded">
        {/* Status Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
          {(
            ["all", "pending", "in_progress", "completed", "blocked"] as const
          ).map((status) => {
            const isActive = (filters.status || "all") === status;
            return (
              <button
                key={status}
                onClick={() => setFilters((prev) => ({ ...prev, status }))}
                className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wider rounded transition-colors shrink-0 ${
                  isActive
                    ? "bg-[#A68B5B] text-[#0A0A0A]"
                    : "bg-transparent text-[#888888] hover:text-white hover:bg-[#1A1A1A]"
                }`}
              >
                {status.replace("_", " ")}
              </button>
            );
          })}
        </div>

        {/* Right filters: Critical Path toggle, priority dropdown, Search */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                onlyCriticalPath: !prev.onlyCriticalPath,
              }))
            }
            className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wider rounded border transition-colors flex items-center gap-1.5 ${
              filters.onlyCriticalPath
                ? "bg-amber-500/20 text-amber-300 border-amber-500/50"
                : "bg-transparent text-[#888888] border-[#2A2A2A] hover:text-white"
            }`}
          >
            <Activity className="h-3.5 w-3.5 text-amber-400" />
            Critical Path Only
          </button>

          <select
            value={filters.priority || "all"}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, priority: e.target.value }))
            }
            className="px-3 py-1.5 bg-[#171717] border border-[#2E2E2E] text-xs text-white rounded focus:outline-none focus:border-[#A68B5B]"
          >
            <option value="all">All Priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>

          <div className="relative min-w-[200px] flex-1 md:flex-initial">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#555555]" />
            <input
              type="text"
              value={filters.search || ""}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, search: e.target.value }))
              }
              placeholder="Search tasks or WBS..."
              className="w-full pl-8 pr-3 py-1.5 bg-[#171717] border border-[#2E2E2E] text-white text-xs rounded focus:outline-none focus:border-[#A68B5B] placeholder-[#525252]"
            />
          </div>
        </div>
      </div>

      {/* Task List / Hierarchy Table */}
      <div className="bg-[#0F0F0F] border border-[#262626] rounded overflow-hidden">
        {isLoadingTasks || isLoadingProjects ? (
          <div className="py-16 text-center text-[#737373] text-sm">
            <Clock className="h-6 w-6 animate-spin mx-auto mb-2 text-[#A68B5B]" />
            Loading project tasks...
          </div>
        ) : tasks.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <Layers className="h-10 w-10 text-[#3A3A3A] mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-white">No tasks found</h3>
            <p className="text-xs text-[#737373] mt-1 max-w-sm mx-auto">
              {filters.search || filters.status !== "all"
                ? "No tasks match your current filter criteria."
                : "Get started by creating your first task or importing a schedule baseline."}
            </p>
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="mt-4 px-4 py-2 bg-[#A68B5B] hover:bg-[#8F7448] text-[#0A0A0A] text-xs font-bold tracking-wider uppercase rounded transition-colors"
            >
              + Create First Task
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#1F1F1F]">
            {tasks.map((task) => {
              const statusCfg =
                TASK_STATUS_CONFIG[task.status as TaskStatus] ||
                TASK_STATUS_CONFIG.pending;
              const priorityCfg =
                TASK_PRIORITY_CONFIG[task.priority] ||
                TASK_PRIORITY_CONFIG.medium;
              const isCritical = criticalPathSet.has(task.id);
              const isCompleted = task.status === "completed";

              return (
                <div
                  key={task.id}
                  data-testid={
                    isCompleted ? "completed-task-item" : "task-item"
                  }
                  className={`p-4 transition-colors hover:bg-[#141414] flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    isCritical ? "border-l-2 border-l-amber-400" : ""
                  } ${isCompleted ? "completed-task-list" : ""}`}
                >
                  {/* Task info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {task.wbsNumber && (
                        <span className="px-2 py-0.5 bg-[#1C1C1C] border border-[#2E2E2E] text-[10px] font-mono text-[#A68B5B] rounded font-semibold">
                          {task.wbsNumber}
                        </span>
                      )}

                      <Link
                        to={`/projects/${task.projectId}/tasks/${task.id}`}
                        className="text-sm font-semibold text-white hover:text-[#A68B5B] transition-colors truncate"
                      >
                        {task.title}
                      </Link>

                      {isCritical && (
                        <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-400 border border-amber-500/30 rounded flex items-center gap-1">
                          <Activity className="h-3 w-3" />
                          Critical Path
                        </span>
                      )}

                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded border ${statusCfg.bg} ${statusCfg.text} ${statusCfg.border}`}
                      >
                        {statusCfg.label}
                      </span>

                      <span
                        className={`px-2 py-0.5 text-[10px] font-medium uppercase rounded ${priorityCfg.bg} ${priorityCfg.text}`}
                      >
                        {priorityCfg.label}
                      </span>
                    </div>

                    {task.description && (
                      <p className="text-xs text-[#8A8A8A] mt-1.5 line-clamp-1">
                        {task.description}
                      </p>
                    )}

                    {/* Metadata Row */}
                    <div className="flex items-center gap-4 mt-2 text-[11px] text-[#6E6E6E] flex-wrap">
                      {task.startDate && (
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          Start: {formatDate(task.startDate)}
                        </span>
                      )}
                      {task.dueDate && (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Due: {formatDate(task.dueDate)}
                        </span>
                      )}
                      {task.estimatedHours != null && (
                        <span>Est: {task.estimatedHours}h</span>
                      )}
                      {task.dependsOn && task.dependsOn.length > 0 && (
                        <span className="text-amber-400/90 font-medium">
                          {task.dependsOn.length} Predecessor(s)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Progress & Quick Actions */}
                  <div className="flex items-center gap-4 shrink-0 justify-between md:justify-end">
                    {/* Progress Slider */}
                    <div className="w-32 flex flex-col gap-1">
                      <div className="flex justify-between text-[10px] text-[#888888] font-semibold">
                        <span>Progress</span>
                        <span>{task.progressPercent}%</span>
                      </div>
                      <div className="h-1.5 w-full bg-[#212121] rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            task.progressPercent === 100
                              ? "bg-emerald-500"
                              : "bg-[#A68B5B]"
                          }`}
                          style={{ width: `${task.progressPercent}%` }}
                        />
                      </div>
                    </div>

                    {/* Complete Button */}
                    {task.status !== "completed" ? (
                      <button
                        onClick={() => completeTaskMutation.mutate(task.id)}
                        className="px-2.5 py-1.5 text-xs text-emerald-400 hover:bg-emerald-500/10 border border-emerald-500/30 rounded transition-colors flex items-center gap-1 font-medium"
                        title="Mark Complete"
                        aria-label="Mark task complete"
                        data-testid="mark-task-complete-btn"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Complete
                      </button>
                    ) : (
                      <span className="px-2.5 py-1 text-xs text-emerald-400 font-semibold flex items-center gap-1">
                        <ShieldCheck className="h-4 w-4" />
                        Done
                      </span>
                    )}

                    {/* Delete action */}
                    <button
                      onClick={() => {
                        if (
                          confirm(
                            `Are you sure you want to delete task "${task.title}"?`,
                          )
                        ) {
                          deleteTaskMutation.mutate(task.id);
                        }
                      }}
                      className="p-1.5 text-[#555555] hover:text-rose-400 transition-colors"
                      title="Delete Task"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modals & Drawers */}
      <CreateTaskModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={async (data) => {
          await createTaskMutation.mutateAsync(data);
        }}
        projectId={activeProjectId}
        existingTasks={allTasks}
        isSubmitting={createTaskMutation.isPending}
      />

      <CpmSummaryDrawer
        isOpen={isCpmDrawerOpen}
        onClose={() => setIsCpmDrawerOpen(false)}
        cpmData={cpmData ?? null}
        projectName={activeProject?.name}
      />

      <ScheduleBaselineModal
        isOpen={isBaselineModalOpen}
        onClose={() => setIsBaselineModalOpen(false)}
        projectId={activeProjectId}
      />
    </div>
  );
}
