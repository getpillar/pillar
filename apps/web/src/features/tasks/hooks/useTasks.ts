import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tasksApi } from "@/lib/api/tasks.api";
import { taskKeys, projectKeys } from "@/lib/query-keys";
import type {
  Task,
  CreateTaskInput,
  UpdateTaskInput,
  CpmAnalysisResult,
  TaskStatus,
  TaskPriority,
} from "@pillar/shared";
import { toast } from "sonner";

export interface TaskFilterOptions {
  status?: string;
  priority?: string;
  search?: string;
  assignedTo?: string;
  onlyCriticalPath?: boolean;
}

export function useTasks(projectId?: string) {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<TaskFilterOptions>({
    status: "all",
    priority: "all",
    search: "",
    onlyCriticalPath: false,
  });

  const tasksQuery = useQuery({
    queryKey: taskKeys.list(projectId || "all", JSON.stringify(filters)),
    queryFn: async () => {
      if (!projectId) return [];
      const res = await tasksApi.listByProject(projectId);
      return (res.data?.data as Task[]) || [];
    },
    enabled: !!projectId,
  });

  const cpmQuery = useQuery({
    queryKey: taskKeys.cpm(projectId || "all"),
    queryFn: async () => {
      if (!projectId) return null;
      const res = await tasksApi.getCpm(projectId);
      return (res.data?.data as CpmAnalysisResult) || null;
    },
    enabled: !!projectId,
  });

  const createTaskMutation = useMutation({
    mutationFn: (data: CreateTaskInput) => tasksApi.create(data),
    onSuccess: () => {
      toast.success("Task created successfully");
      if (projectId) {
        queryClient.invalidateQueries({
          queryKey: taskKeys.project(projectId),
        });
        queryClient.invalidateQueries({
          queryKey: projectKeys.timeline(projectId),
        });
      }
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || "Failed to create task";
      toast.error(msg);
    },
  });

  const updateTaskMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateTaskInput }) =>
      tasksApi.update(id, data),
    onSuccess: () => {
      toast.success("Task updated successfully");
      if (projectId) {
        queryClient.invalidateQueries({
          queryKey: taskKeys.project(projectId),
        });
        queryClient.invalidateQueries({
          queryKey: projectKeys.timeline(projectId),
        });
      }
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || "Failed to update task";
      toast.error(msg);
    },
  });

  const updateProgressMutation = useMutation({
    mutationFn: ({
      id,
      progressPercent,
    }: {
      id: string;
      progressPercent: number;
    }) => tasksApi.updateProgress(id, progressPercent),
    onSuccess: () => {
      toast.success("Progress updated");
      if (projectId) {
        queryClient.invalidateQueries({
          queryKey: taskKeys.project(projectId),
        });
        queryClient.invalidateQueries({
          queryKey: projectKeys.timeline(projectId),
        });
      }
    },
  });

  const completeTaskMutation = useMutation({
    mutationFn: (id: string) => tasksApi.complete(id),
    onSuccess: () => {
      toast.success("Task marked as completed");
      if (projectId) {
        queryClient.invalidateQueries({
          queryKey: taskKeys.project(projectId),
        });
        queryClient.invalidateQueries({
          queryKey: projectKeys.timeline(projectId),
        });
      }
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: (id: string) => tasksApi.delete(id),
    onSuccess: () => {
      toast.success("Task deleted");
      if (projectId) {
        queryClient.invalidateQueries({
          queryKey: taskKeys.project(projectId),
        });
        queryClient.invalidateQueries({
          queryKey: projectKeys.timeline(projectId),
        });
      }
    },
    onError: () => {
      toast.error("Failed to delete task");
    },
  });

  const rawTasks = tasksQuery.data || [];
  const cpmData = cpmQuery.data;
  const criticalPathSet = new Set(cpmData?.criticalPathTaskIds || []);

  // Filter tasks in memory
  const filteredTasks = rawTasks.filter((task) => {
    if (
      filters.status &&
      filters.status !== "all" &&
      task.status !== filters.status
    ) {
      return false;
    }
    if (
      filters.priority &&
      filters.priority !== "all" &&
      task.priority !== filters.priority
    ) {
      return false;
    }
    if (filters.onlyCriticalPath && !criticalPathSet.has(task.id)) {
      return false;
    }
    if (filters.search && filters.search.trim()) {
      const q = filters.search.toLowerCase();
      const matchTitle = task.title.toLowerCase().includes(q);
      const matchDesc = task.description?.toLowerCase().includes(q);
      const matchWbs = task.wbsNumber?.toLowerCase().includes(q);
      if (!matchTitle && !matchDesc && !matchWbs) return false;
    }
    return true;
  });

  const stats = {
    total: rawTasks.length,
    pending: rawTasks.filter((t) => t.status === "pending").length,
    inProgress: rawTasks.filter((t) => t.status === "in_progress").length,
    completed: rawTasks.filter((t) => t.status === "completed").length,
    blocked: rawTasks.filter((t) => t.status === "blocked").length,
    criticalCount: cpmData?.criticalPathTaskIds?.length || 0,
    totalDurationDays: cpmData?.totalDurationDays || 0,
  };

  return {
    projectId,
    tasks: filteredTasks,
    allTasks: rawTasks,
    cpmData,
    criticalPathSet,
    stats,
    filters,
    setFilters,
    isLoading: tasksQuery.isLoading,
    isError: tasksQuery.isError,
    createTaskMutation,
    updateTaskMutation,
    updateProgressMutation,
    completeTaskMutation,
    deleteTaskMutation,
  };
}

export const TASK_STATUS_CONFIG: Record<
  TaskStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  pending: {
    label: "Pending",
    bg: "bg-zinc-800/60",
    text: "text-zinc-300",
    border: "border-zinc-700",
  },
  in_progress: {
    label: "In Progress",
    bg: "bg-[#A68B5B]/15",
    text: "text-[#A68B5B]",
    border: "border-[#A68B5B]/40",
  },
  completed: {
    label: "Completed",
    bg: "bg-emerald-500/15",
    text: "text-emerald-400",
    border: "border-emerald-500/40",
  },
  blocked: {
    label: "Blocked",
    bg: "bg-rose-500/15",
    text: "text-rose-400",
    border: "border-rose-500/40",
  },
};

export const TASK_PRIORITY_CONFIG: Record<
  TaskPriority,
  { label: string; bg: string; text: string }
> = {
  low: {
    label: "Low",
    bg: "bg-zinc-800",
    text: "text-zinc-400",
  },
  medium: {
    label: "Medium",
    bg: "bg-blue-500/15",
    text: "text-blue-400",
  },
  high: {
    label: "High",
    bg: "bg-amber-500/15",
    text: "text-amber-400",
  },
  urgent: {
    label: "Urgent",
    bg: "bg-rose-500/15",
    text: "text-rose-400",
  },
};
