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
  }>;
  summary: {
    totalTasks: number;
    completed: number;
    inProgress: number;
    pending: number;
    overdue: number;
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
    },
  };
};

export interface CriticalTaskInput {
  id: string;
  title: string;
  dueDate: Date | null;
  dependsOn: string[];
  status: string;
}

export const extractCriticalPath = (
  tasks: CriticalTaskInput[],
): Array<{
  id: string;
  title: string;
  dueDate: string | undefined;
  status: string;
  dependsOn: string[];
}> => {
  const criticalTasks = tasks
    .filter(
      (t) =>
        t.dependsOn.length > 0 ||
        tasks.some((other) => other.dependsOn.includes(t.id)),
    )
    .slice(0, 10);

  return criticalTasks.map((t) => ({
    id: t.id,
    title: t.title,
    dueDate: t.dueDate?.toISOString().split("T")[0],
    status: t.status,
    dependsOn: t.dependsOn,
  }));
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
