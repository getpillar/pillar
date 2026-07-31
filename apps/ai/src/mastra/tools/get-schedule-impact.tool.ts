import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";

export const getScheduleImpactTool = createTool({
  id: "get-schedule-impact",
  description:
    "Evaluate schedule impact and critical path delay cascade for a delayed task or project",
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
    const where: Record<string, unknown> = {
      projectId,
      tenantId,
      deletedAt: null,
      status: { in: ["delayed", "blocked", "in_progress"] },
    };

    if (taskId) {
      where.id = taskId;
    }

    const delayedTasks = await prisma.task.findMany({
      where,
      select: {
        id: true,
        title: true,
        priority: true,
        status: true,
        dueDate: true,
      },
      take: 10,
    });

    const highPriorityCount = delayedTasks.filter(
      (t) => t.priority === "high" || t.priority === "urgent",
    ).length;

    const estimatedDaysDelay = Math.max(
      delayedTasks.length * 3,
      highPriorityCount * 5,
    );
    const liquidatedDamagesExposureAmount = estimatedDaysDelay * 1500; // $1,500/day estimate

    return {
      totalDelayedTasks: delayedTasks.length,
      criticalPathTasksAffected: delayedTasks.map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        status: t.status,
        dueDate: t.dueDate ? t.dueDate.toISOString() : null,
      })),
      estimatedDaysDelay,
      liquidatedDamagesExposureAmount,
    };
  },
});
