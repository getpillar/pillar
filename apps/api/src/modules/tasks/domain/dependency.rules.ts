export interface DependencyTask {
  id: string;
  dependsOn?: string[];
  startDate?: Date | null;
  estimatedHours?: number | null;
}

/**
 * Validates if adding a dependency between two tasks creates a cycle.
 * Throws an error if a cycle is detected.
 */
export const validateNoCyclesRule = (
  tasks: { id: string; dependsOn?: string[] }[],
  taskId: string,
  dependsOnTaskId: string,
): boolean => {
  const taskMap = new Map<string, string[]>();
  for (const t of tasks) {
    taskMap.set(t.id, t.dependsOn || []);
  }

  const visited = new Set<string>();
  const stack = [dependsOnTaskId];

  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (currentId === taskId) {
      throw new Error("Cyclic dependency detected");
    }
    if (!visited.has(currentId)) {
      visited.add(currentId);
      const deps = taskMap.get(currentId) || [];
      for (const d of deps) {
        stack.push(d);
      }
    }
  }

  return true;
};

export interface TaskScheduleUpdate {
  id: string;
  startDate: Date;
}

/**
 * Recalculates the start dates of tasks based on their dependencies.
 * Returns an array of updates to apply.
 */
export const calculateCriticalPathUpdates = (
  tasks: DependencyTask[],
): TaskScheduleUpdate[] => {
  const updates: TaskScheduleUpdate[] = [];

  const taskMap = new Map<string, DependencyTask>();
  for (const t of tasks) {
    taskMap.set(t.id, t);
  }

  for (const task of tasks) {
    if (task.dependsOn && task.dependsOn.length > 0) {
      let maxEndDate = new Date(0);
      let hasValidDependency = false;

      for (const depId of task.dependsOn) {
        const dep = taskMap.get(depId);
        if (dep && dep.startDate) {
          hasValidDependency = true;
          const endDate = new Date(dep.startDate);
          const hours = dep.estimatedHours || 0;

          // Assuming 8 hour work days, 24 hours = 3 days
          // We just add the raw hours to the date for the purpose of the critical path calculation
          endDate.setHours(endDate.getHours() + (hours / 8) * 24);

          if (endDate > maxEndDate) {
            maxEndDate = endDate;
          }
        }
      }

      if (hasValidDependency) {
        updates.push({ id: task.id, startDate: maxEndDate });

        // Update local map so downstream tasks calculate correctly
        taskMap.set(task.id, { ...task, startDate: maxEndDate });
      }
    }
  }

  return updates;
};
