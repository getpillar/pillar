import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";
import { traceAsync } from "../../common/tracer.js";

export const predictEvmTool = createTool({
  id: "predict-evm",
  description:
    "Calculate Earned Value Management (EVM) metrics, forecast Estimate at Completion (EAC) and Variance at Completion (VAC), evaluate Cost Performance Index (CPI) and Schedule Performance Index (SPI), and predict project completion health.",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
  }),
  outputSchema: z.object({
    projectId: z.string(),
    projectName: z.string(),
    budgetAtCompletion: z.number(),
    plannedValue: z.number(),
    earnedValue: z.number(),
    actualCost: z.number(),
    costVariance: z.number(),
    scheduleVariance: z.number(),
    costPerformanceIndex: z.number(),
    schedulePerformanceIndex: z.number(),
    estimateAtCompletion: z.number(),
    varianceAtCompletion: z.number(),
    toCompletePerformanceIndex: z.number(),
    healthStatus: z.enum([
      "HEALTHY",
      "COST_OVERRUN",
      "SCHEDULE_DELAY",
      "CRITICAL",
    ]),
    plannedProgressPercentage: z.number(),
    actualProgressPercentage: z.number(),
    forecastSummary: z.string(),
  }),
  execute: async ({ tenantId, projectId }) => {
    return traceAsync(
      {
        name: "tool-predict-evm",
        attributes: {
          tenantId,
          projectId,
        },
      },
      async (span) => {
        const project = await prisma.project.findFirst({
          where: { id: projectId, tenantId, deletedAt: null },
          select: {
            id: true,
            name: true,
            startDate: true,
            estimatedEnd: true,
            budget: true,
          },
        });

        if (!project) {
          throw new Error(`Project '${projectId}' not found`);
        }

        const [budgetItems, tasks] = await Promise.all([
          prisma.budgetItem.findMany({
            where: { projectId, tenantId, deletedAt: null },
            select: { estimatedCost: true, actualCost: true },
          }),
          prisma.task.findMany({
            where: { projectId, tenantId, deletedAt: null },
            select: { progressPercent: true },
          }),
        ]);

        let totalEstimated = 0;
        let totalActual = 0;

        for (const item of budgetItems) {
          totalEstimated += Number(item.estimatedCost) || 0;
          totalActual += Number(item.actualCost) || 0;
        }

        const fallbackBudget = project.budget ? Number(project.budget) : 0;
        const budgetAtCompletion =
          totalEstimated > 0
            ? totalEstimated
            : fallbackBudget > 0
              ? fallbackBudget
              : 0;

        const actualCost = Math.round(totalActual * 100) / 100;

        let actualProgressPercentage = 0;
        if (tasks.length > 0) {
          const totalProgress = tasks.reduce(
            (sum, t) => sum + (t.progressPercent || 0),
            0,
          );
          actualProgressPercentage = Math.round(totalProgress / tasks.length);
        }

        let plannedProgressPercentage = actualProgressPercentage;
        const now = new Date();
        if (project.startDate && project.estimatedEnd) {
          const startMs = project.startDate.getTime();
          const endMs = project.estimatedEnd.getTime();
          const nowMs = now.getTime();

          if (endMs > startMs) {
            if (nowMs >= endMs) {
              plannedProgressPercentage = 100;
            } else if (nowMs <= startMs) {
              plannedProgressPercentage = 0;
            } else {
              plannedProgressPercentage = Math.round(
                ((nowMs - startMs) / (endMs - startMs)) * 100,
              );
            }
          }
        }

        const plannedValue =
          Math.round(
            budgetAtCompletion * (plannedProgressPercentage / 100) * 100,
          ) / 100;
        const earnedValue =
          Math.round(
            budgetAtCompletion * (actualProgressPercentage / 100) * 100,
          ) / 100;

        const costVariance = Math.round((earnedValue - actualCost) * 100) / 100;
        const scheduleVariance =
          Math.round((earnedValue - plannedValue) * 100) / 100;

        const costPerformanceIndex =
          actualCost > 0
            ? Math.round((earnedValue / actualCost) * 100) / 100
            : earnedValue > 0
              ? 1.0
              : 1.0;

        const schedulePerformanceIndex =
          plannedValue > 0
            ? Math.round((earnedValue / plannedValue) * 100) / 100
            : earnedValue > 0
              ? 1.0
              : 1.0;

        const estimateAtCompletion =
          costPerformanceIndex > 0
            ? Math.round((budgetAtCompletion / costPerformanceIndex) * 100) /
              100
            : budgetAtCompletion;

        const varianceAtCompletion =
          Math.round((budgetAtCompletion - estimateAtCompletion) * 100) / 100;

        const remainingBudget = budgetAtCompletion - actualCost;
        const remainingWork = budgetAtCompletion - earnedValue;
        const toCompletePerformanceIndex =
          remainingBudget > 0
            ? Math.round((remainingWork / remainingBudget) * 100) / 100
            : 1.0;

        let healthStatus:
          | "HEALTHY"
          | "COST_OVERRUN"
          | "SCHEDULE_DELAY"
          | "CRITICAL" = "HEALTHY";
        if (costPerformanceIndex < 0.95 && schedulePerformanceIndex < 0.95) {
          healthStatus = "CRITICAL";
        } else if (costPerformanceIndex < 0.95) {
          healthStatus = "COST_OVERRUN";
        } else if (schedulePerformanceIndex < 0.95) {
          healthStatus = "SCHEDULE_DELAY";
        }

        let forecastSummary = "";
        if (healthStatus === "HEALTHY") {
          forecastSummary = `Project '${project.name}' is executing efficiently with CPI ${costPerformanceIndex} and SPI ${schedulePerformanceIndex}. Final estimated cost at completion is $${estimateAtCompletion.toLocaleString()}.`;
        } else if (healthStatus === "COST_OVERRUN") {
          forecastSummary = `Project '${project.name}' is experiencing cost overruns (CPI: ${costPerformanceIndex}). Projected final cost is $${estimateAtCompletion.toLocaleString()} (VAC: -$${Math.abs(varianceAtCompletion).toLocaleString()}).`;
        } else if (healthStatus === "SCHEDULE_DELAY") {
          forecastSummary = `Project '${project.name}' is behind schedule (SPI: ${schedulePerformanceIndex}). Actual progress (${actualProgressPercentage}%) trails planned target (${plannedProgressPercentage}%).`;
        } else {
          forecastSummary = `CRITICAL WARNING: Project '${project.name}' is experiencing both cost overrun (CPI: ${costPerformanceIndex}) and schedule delay (SPI: ${schedulePerformanceIndex}). Estimated cost at completion: $${estimateAtCompletion.toLocaleString()}.`;
        }

        span.attributes.budgetAtCompletion = budgetAtCompletion;
        span.attributes.costPerformanceIndex = costPerformanceIndex;
        span.attributes.schedulePerformanceIndex = schedulePerformanceIndex;
        span.attributes.healthStatus = healthStatus;

        return {
          projectId: project.id,
          projectName: project.name,
          budgetAtCompletion,
          plannedValue,
          earnedValue,
          actualCost,
          costVariance,
          scheduleVariance,
          costPerformanceIndex,
          schedulePerformanceIndex,
          estimateAtCompletion,
          varianceAtCompletion,
          toCompletePerformanceIndex,
          healthStatus,
          plannedProgressPercentage,
          actualProgressPercentage,
          forecastSummary,
        };
      },
    );
  },
});
