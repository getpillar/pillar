import {
  calculateCPM,
  type TaskCpmInput,
} from "@/modules/tasks/domain/cpm.engine.js";

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    pending: "#9CA3AF",
    in_progress: "#3B82F6",
    completed: "#10B981",
    blocked: "#EF4444",
    on_hold: "#F59E0B",
  };
  const color = colors[status];
  if (color) {
    return color;
  }
  return "#6B7280";
}

export interface TimelineTaskInput {
  id: string;
  parentId: string | null;
  title: string;
  status: string;
  startDate: Date | null;
  dueDate: Date | null;
  progressPercent: number;
  dependsOn: string[];
  color: string | null;
  assigneeName: string | null;
  subcontractorName: string | null;
  hasChildren: boolean;
  estimatedHours?: number | null;
  isCritical?: boolean;
  totalFloatDays?: number;
  freeFloatDays?: number;
}

export interface TimelineProjectInput {
  id: string;
  name: string;
  startDate: Date | null;
  estimatedEnd: Date | null;
}

export interface TimelineDataResult {
  project: {
    id: string;
    name: string;
    startDate?: string;
    endDate?: string;
  };
  tasks: Array<{
    id: string;
    parentId: string | null;
    name: string;
    start: string | null;
    end: string | null;
    progress: number;
    dependencies: string[];
    color: string;
    status: string;
    assignee: string | null;
    hasChildren: boolean;
    isCritical?: boolean;
    totalFloatDays?: number;
    freeFloatDays?: number;
  }>;
  summary: {
    totalTasks: number;
    completed: number;
    inProgress: number;
    pending: number;
    overdue: number;
    critical?: number;
  };
}

export const generateTimelineData = (
  project: TimelineProjectInput,
  tasks: TimelineTaskInput[],
): TimelineDataResult => {
  const ganttData = tasks.map((task) => {
    const start = task.startDate || project.startDate;
    const end = task.dueDate || project.estimatedEnd;

    return {
      id: task.id,
      parentId: task.parentId,
      name: task.title,
      start: start?.toISOString().split("T")[0] || null,
      end: end?.toISOString().split("T")[0] || null,
      progress: task.progressPercent,
      dependencies: task.dependsOn,
      color: task.color || getStatusColor(task.status),
      status: task.status,
      assignee: task.assigneeName || task.subcontractorName || null,
      hasChildren: task.hasChildren,
      isCritical: task.isCritical ?? false,
      totalFloatDays: task.totalFloatDays ?? 0,
      freeFloatDays: task.freeFloatDays ?? 0,
    };
  });

  const allDates = tasks
    .flatMap((t) => [t.startDate, t.dueDate])
    .filter(Boolean)
    .map((d) => new Date(d!).getTime());

  const projectStart =
    allDates.length > 0 ? new Date(Math.min(...allDates)) : project.startDate;
  const projectEnd =
    allDates.length > 0
      ? new Date(Math.max(...allDates))
      : project.estimatedEnd;

  const now = new Date();

  return {
    project: {
      id: project.id,
      name: project.name,
      startDate: projectStart?.toISOString().split("T")[0],
      endDate: projectEnd?.toISOString().split("T")[0],
    },
    tasks: ganttData,
    summary: {
      totalTasks: tasks.length,
      completed: tasks.filter((t) => t.status === "completed").length,
      inProgress: tasks.filter((t) => t.status === "in_progress").length,
      pending: tasks.filter((t) => t.status === "pending").length,
      overdue: tasks.filter(
        (t) =>
          t.dueDate && new Date(t.dueDate) < now && t.status !== "completed",
      ).length,
      critical: tasks.filter((t) => t.isCritical).length,
    },
  };
};

export interface CriticalTaskInput {
  id: string;
  title: string;
  startDate?: Date | string | null;
  dueDate?: Date | string | null;
  estimatedHours?: number | null;
  dependsOn?: string[];
  status?: string;
}

export interface CriticalPathTaskOutput {
  id: string;
  taskId: string;
  title: string;
  startDate?: string;
  dueDate?: string;
  status: string;
  dependsOn: string[];
  isCritical: boolean;
  durationDays: number;
  earlyStartDays: number;
  earlyFinishDays: number;
  lateStartDays: number;
  lateFinishDays: number;
  totalFloatDays: number;
  freeFloatDays: number;
  earlyStartDate?: string | null;
  earlyFinishDate?: string | null;
  lateStartDate?: string | null;
  lateFinishDate?: string | null;
}

export const extractCriticalPath = (
  tasks: CriticalTaskInput[],
): CriticalPathTaskOutput[] => {
  if (!tasks || tasks.length === 0) {
    return [];
  }

  const cpmInputs: TaskCpmInput[] = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    startDate: t.startDate,
    dueDate: t.dueDate,
    estimatedHours: t.estimatedHours,
    dependsOn: Array.isArray(t.dependsOn) ? t.dependsOn : [],
  }));

  const analysis = calculateCPM(cpmInputs);
  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  const criticalMetrics = analysis.tasks
    .filter((m) => m.isCritical)
    .sort(
      (a, b) =>
        a.earlyStartDays - b.earlyStartDays ||
        a.earlyFinishDays - b.earlyFinishDays,
    );

  return criticalMetrics.map((m) => {
    const rawTask = taskMap.get(m.taskId);

    const dueDateStr = rawTask?.dueDate
      ? rawTask.dueDate instanceof Date
        ? rawTask.dueDate.toISOString().split("T")[0]
        : String(rawTask.dueDate).split("T")[0]
      : m.earlyFinishDate
        ? m.earlyFinishDate.split("T")[0]
        : undefined;

    const startDateStr = rawTask?.startDate
      ? rawTask.startDate instanceof Date
        ? rawTask.startDate.toISOString().split("T")[0]
        : String(rawTask.startDate).split("T")[0]
      : m.earlyStartDate
        ? m.earlyStartDate.split("T")[0]
        : undefined;

    return {
      id: m.taskId,
      taskId: m.taskId,
      title: m.title,
      startDate: startDateStr,
      dueDate: dueDateStr,
      status: rawTask?.status || "pending",
      dependsOn: Array.isArray(rawTask?.dependsOn) ? rawTask.dependsOn : [],
      isCritical: true,
      durationDays: m.durationDays,
      earlyStartDays: m.earlyStartDays,
      earlyFinishDays: m.earlyFinishDays,
      lateStartDays: m.lateStartDays,
      lateFinishDays: m.lateFinishDays,
      totalFloatDays: m.totalFloatDays,
      freeFloatDays: m.freeFloatDays,
      earlyStartDate: m.earlyStartDate ?? null,
      earlyFinishDate: m.earlyFinishDate ?? null,
      lateStartDate: m.lateStartDate ?? null,
      lateFinishDate: m.lateFinishDate ?? null,
    };
  });
};

export interface DependencyGraphTask {
  id: string;
  dependsOn?: readonly string[];
}

/**
 * Checks whether assigning `proposedDependsOn` to `targetTaskId` creates a dependency cycle.
 * Returns true if a direct self-dependency or transitive cycle is detected.
 */
export const detectDependencyCycle = (
  tasks: readonly DependencyGraphTask[],
  targetTaskId: string,
  proposedDependsOn: readonly string[],
): boolean => {
  const dependencyMap = new Map<string, readonly string[]>();
  for (const task of tasks) {
    dependencyMap.set(task.id, task.dependsOn ?? []);
  }
  dependencyMap.set(targetTaskId, proposedDependsOn);

  const visited = new Set<string>();
  const stack = [...proposedDependsOn];

  while (stack.length > 0) {
    const currentId = stack.pop();
    if (!currentId) {
      continue;
    }
    if (currentId === targetTaskId) {
      return true;
    }
    if (!visited.has(currentId)) {
      visited.add(currentId);
      const upstream = dependencyMap.get(currentId) ?? [];
      for (const depId of upstream) {
        stack.push(depId);
      }
    }
  }

  return false;
};
