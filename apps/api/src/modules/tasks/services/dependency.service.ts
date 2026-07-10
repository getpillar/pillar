import { prisma, Prisma } from "@pillar/database";

export const dependencyService = {
  /**
   * Validates if adding a dependency between two tasks creates a cycle.
   * Throws an error if a cycle is detected.
   */
  async validateNoCycles(
    tenantId: string,
    projectId: string,
    taskId: string,
    dependsOnTaskId: string,
  ): Promise<boolean> {
    const tasks = await prisma.task.findMany({
      where: { tenantId, projectId },
    });

    const taskMap = new Map();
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
  },

  /**
   * Recalculates the start/end dates of a task based on its dependencies.
   */
  async calculateCriticalPath(
    tenantId: string,
    projectId: string,
  ): Promise<void> {
    const tasks = await prisma.task.findMany({
      where: { tenantId, projectId },
    });

    const taskMap = new Map(
      tasks.map(
        (t: {
          id: string;
          dependsOn?: string[] | Prisma.JsonValue;
          startDate?: Date | null;
          estimatedHours?: number | null;
        }) => [t.id, t],
      ),
    );

    for (const task of tasks as {
      id: string;
      dependsOn?: string[];
      startDate?: Date | null;
      estimatedHours?: number | null;
    }[]) {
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
            // In a real scenario we'd use a business hours calendar.
            // But we'll add hours directly for simplicity
            endDate.setHours(endDate.getHours() + (hours / 8) * 24);

            if (endDate > maxEndDate) {
              maxEndDate = endDate;
            }
          }
        }

        if (hasValidDependency) {
          await prisma.task.update({
            where: { id: task.id },
            data: { startDate: maxEndDate },
          });
          // Update local map so downstream tasks calculate correctly
          taskMap.set(task.id, { ...task, startDate: maxEndDate });
        }
      }
    }
  },
};
