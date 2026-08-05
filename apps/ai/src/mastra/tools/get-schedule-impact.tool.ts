import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";

export interface TaskDependencyNode {
  id: string;
  title: string;
  priority: string;
  status: string;
  startDate: Date | null;
  dueDate: Date | null;
  estimatedHours: number | null;
  dependsOn: string[];
}

function getTaskDurationDays(task: TaskDependencyNode): number {
  if (task.dueDate && task.startDate) {
    const diffTime = Math.abs(
      new Date(task.dueDate).getTime() - new Date(task.startDate).getTime(),
    );
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    if (diffDays > 0) return diffDays;
  }
  if (task.estimatedHours && task.estimatedHours > 0) {
    return Math.ceil(task.estimatedHours / 8);
  }
  return 3;
}

export function calculateCPMDelayCascade(
  allTasks: TaskDependencyNode[],
  seedTaskId?: string,
): {
  totalDelayedTasks: number;
  criticalPathTasksAffected: Array<{
    id: string;
    title: string;
    priority: string;
    status: string;
    dueDate: string | null;
  }>;
  estimatedDaysDelay: number;
  liquidatedDamagesExposureAmount: number;
} {
  const taskMap = new Map<string, TaskDependencyNode>();
  const successorMap = new Map<string, string[]>();

  for (const task of allTasks) {
    taskMap.set(task.id, task);
    if (!successorMap.has(task.id)) {
      successorMap.set(task.id, []);
    }

    for (const depId of task.dependsOn || []) {
      if (!successorMap.has(depId)) {
        successorMap.set(depId, []);
      }
      successorMap.get(depId)!.push(task.id);
    }
  }

  let seedTasks: TaskDependencyNode[] = [];
  if (seedTaskId) {
    const seed = taskMap.get(seedTaskId);
    if (seed) seedTasks = [seed];
  } else {
    seedTasks = allTasks.filter((t) =>
      ["delayed", "blocked"].includes(t.status),
    );
  }

  if (seedTasks.length === 0) {
    return {
      totalDelayedTasks: 0,
      criticalPathTasksAffected: [],
      estimatedDaysDelay: 0,
      liquidatedDamagesExposureAmount: 0,
    };
  }

  const affectedTaskIds = new Set<string>();
  const queue: { id: string; cumulativeDays: number }[] = [];

  for (const seed of seedTasks) {
    affectedTaskIds.add(seed.id);
    const durationDays = getTaskDurationDays(seed);
    queue.push({ id: seed.id, cumulativeDays: durationDays });
  }

  let maxCascadeDays = 0;
  const visitedPaths = new Set<string>();

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.cumulativeDays > maxCascadeDays) {
      maxCascadeDays = current.cumulativeDays;
    }

    const successors = successorMap.get(current.id) || [];
    for (const succId of successors) {
      const pathKey = `${current.id}->${succId}`;
      if (visitedPaths.has(pathKey)) continue;
      visitedPaths.add(pathKey);

      affectedTaskIds.add(succId);
      const succTask = taskMap.get(succId);
      const succDuration = succTask ? getTaskDurationDays(succTask) : 3;
      queue.push({
        id: succId,
        cumulativeDays: current.cumulativeDays + succDuration,
      });
    }
  }

  const criticalPathTasks = Array.from(affectedTaskIds)
    .map((id) => taskMap.get(id)!)
    .filter(Boolean)
    .slice(0, 15);

  const estimatedDaysDelay = Math.max(maxCascadeDays, seedTasks.length * 2);
  const liquidatedDamagesExposureAmount = estimatedDaysDelay * 1500;

  return {
    totalDelayedTasks: seedTasks.length,
    criticalPathTasksAffected: criticalPathTasks.map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    })),
    estimatedDaysDelay,
    liquidatedDamagesExposureAmount,
  };
}

export const getScheduleImpactTool = createTool({
  id: "get-schedule-impact",
  description:
    "Evaluate schedule impact and critical path delay cascade for a delayed task or project using CPM graph traversal",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
    taskId: z.string().uuid().optional(),
  }),
  outputSchema: z.object({
    totalDelayedTasks: z.number(),
    criticalPathTasksAffected: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        priority: z.string(),
        status: z.string(),
        dueDate: z.string().nullable(),
      }),
    ),
    estimatedDaysDelay: z.number(),
    liquidatedDamagesExposureAmount: z.number(),
  }),
  execute: async ({ tenantId, projectId, taskId }) => {
    const allTasks = await prisma.task.findMany({
      where: {
        projectId,
        tenantId,
        deletedAt: null,
      },
      select: {
        id: true,
        title: true,
        priority: true,
        status: true,
        startDate: true,
        dueDate: true,
        estimatedHours: true,
        dependsOn: true,
      },
      take: 200,
    });

    return calculateCPMDelayCascade(allTasks as TaskDependencyNode[], taskId);
  },
});
