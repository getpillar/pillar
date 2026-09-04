import { prisma } from "@pillar/database";
import {
  validateNoCyclesRule,
  calculateCriticalPathUpdates,
  DependencyTask,
} from "@/modules/tasks/domain/dependency.rules.js";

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
      where: { tenantId, projectId, deletedAt: null },
      select: { id: true, dependsOn: true },
    });

    return validateNoCyclesRule(tasks, taskId, dependsOnTaskId);
  },

  /**
   * Recalculates the start/end dates of a task based on its dependencies.
   */
  async calculateCriticalPath(
    tenantId: string,
    projectId: string,
  ): Promise<void> {
    const tasks = await prisma.task.findMany({
      where: { tenantId, projectId, deletedAt: null },
    });

    // Extract relevant fields for the domain rule
    const dependencyTasks: DependencyTask[] = tasks.map((t) => ({
      id: t.id,
      dependsOn: t.dependsOn as string[] | undefined,
      startDate: t.startDate,
      estimatedHours: t.estimatedHours,
    }));

    const updates = calculateCriticalPathUpdates(dependencyTasks);

    // Apply the computed updates sequentially (could be a transaction or Promise.all in production,
    // but sequential ensures stability for downstream tasks if order mattered)
    for (const update of updates) {
      await prisma.task.update({
        where: { id: update.id },
        data: { startDate: update.startDate },
      });
    }
  },
};
