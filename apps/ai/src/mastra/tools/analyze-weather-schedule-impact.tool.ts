import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";
import { traceAsync } from "../../common/tracer.js";

const WeatherTypeBreakdownSchema = z.object({
  weatherType: z.string(),
  eventCount: z.number(),
  hoursLost: z.number(),
  fullDaysLost: z.number(),
});

const ScheduleCorrelationSchema = z.object({
  taskId: z.string(),
  taskTitle: z.string(),
  taskStatus: z.string(),
  overlappingDelayDate: z.string(),
  weatherType: z.string(),
  hoursLost: z.number(),
});

const RecentDelaySchema = z.object({
  id: z.string(),
  delayDate: z.string(),
  weatherType: z.string(),
  hoursLost: z.number(),
  fullDayLost: z.boolean(),
  description: z.string().optional(),
  impactedTrades: z.string().optional(),
  reportedToOwner: z.boolean(),
});

export const analyzeWeatherScheduleImpactTool = createTool({
  id: "analyze-weather-schedule-impact",
  description:
    "Analyze weather delay logs, correlate weather events with project schedule tasks and daily site reports, and compute lost working hours and critical path risks.",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
    startDate: z
      .string()
      .optional()
      .describe("Optional start date filter (YYYY-MM-DD or ISO string)"),
    endDate: z
      .string()
      .optional()
      .describe("Optional end date filter (YYYY-MM-DD or ISO string)"),
    weatherType: z
      .string()
      .optional()
      .describe(
        "Optional weather filter: rain, snow, ice, extreme_heat, extreme_cold, wind, flooding, lightning, hurricane, other, all",
      ),
  }),

  outputSchema: z.object({
    totalWeatherDelayEvents: z.number(),
    totalHoursLost: z.number(),
    totalFullDaysLost: z.number(),
    unreportedToOwnerCount: z.number(),
    severityLevel: z.enum(["critical", "high", "medium", "low"]),
    impactedTrades: z.array(z.string()),
    delaysByWeatherType: z.array(WeatherTypeBreakdownSchema),
    scheduleTaskCorrelations: z.array(ScheduleCorrelationSchema),
    recentDelays: z.array(RecentDelaySchema),
  }),
  execute: async ({ tenantId, projectId, startDate, endDate, weatherType }) => {
    return traceAsync(
      {
        name: "tool-analyze-weather-schedule-impact",
        attributes: {
          tenantId,
          projectId,
          weatherType: weatherType || "all",
        },
      },
      async (span) => {
        const dateFilter: { gte?: Date; lte?: Date } = {};
        if (startDate) dateFilter.gte = new Date(startDate);
        if (endDate) dateFilter.lte = new Date(endDate);

        const weatherWhere: Record<string, unknown> = {
          tenantId,
          projectId,
          deletedAt: null,
        };

        if (weatherType && weatherType !== "all") {
          weatherWhere.weatherType = weatherType;
        }

        if (dateFilter.gte || dateFilter.lte) {
          weatherWhere.delayDate = dateFilter;
        }

        const [delaysRaw, activeTasks] = await Promise.all([
          prisma.weatherDelay.findMany({
            where: weatherWhere,
            include: {
              dailyReport: {
                select: {
                  workSummary: true,
                  issues: true,
                  workersCount: true,
                },
              },
            },
            orderBy: { delayDate: "desc" },
          }),
          prisma.task.findMany({
            where: {
              tenantId,
              projectId,
              deletedAt: null,
              status: { not: "completed" },
            },
            select: {
              id: true,
              title: true,
              status: true,
              startDate: true,
              dueDate: true,
            },
          }),
        ]);

        let totalHoursLost = 0;
        let totalFullDaysLost = 0;
        let unreportedToOwnerCount = 0;
        const tradesSet = new Set<string>();

        const byTypeMap = new Map<
          string,
          { eventCount: number; hoursLost: number; fullDaysLost: number }
        >();

        const scheduleTaskCorrelations: Array<{
          taskId: string;
          taskTitle: string;
          taskStatus: string;
          overlappingDelayDate: string;
          weatherType: string;
          hoursLost: number;
        }> = [];

        const recentDelays: Array<{
          id: string;
          delayDate: string;
          weatherType: string;
          hoursLost: number;
          fullDayLost: boolean;
          description?: string;
          impactedTrades?: string;
          reportedToOwner: boolean;
        }> = [];

        for (const delay of delaysRaw) {
          const hours = Number(delay.hoursLost || 0);
          totalHoursLost += hours;

          if (delay.fullDayLost) {
            totalFullDaysLost += 1;
          }

          if (!delay.reportedToOwner) {
            unreportedToOwnerCount += 1;
          }

          if (delay.impactedTrades) {
            const splitTrades = delay.impactedTrades
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
            for (const t of splitTrades) {
              tradesSet.add(t);
            }
          }

          const existingTypeStats = byTypeMap.get(delay.weatherType) || {
            eventCount: 0,
            hoursLost: 0,
            fullDaysLost: 0,
          };
          existingTypeStats.eventCount += 1;
          existingTypeStats.hoursLost += hours;
          if (delay.fullDayLost) existingTypeStats.fullDaysLost += 1;
          byTypeMap.set(delay.weatherType, existingTypeStats);

          const delayDateStr = delay.delayDate.toISOString().split("T")[0]!;

          // Correlate with active tasks overlapping this delay date
          for (const task of activeTasks) {
            if (task.startDate && task.startDate <= delay.delayDate) {
              if (!task.dueDate || task.dueDate >= delay.delayDate) {
                scheduleTaskCorrelations.push({
                  taskId: task.id,
                  taskTitle: task.title,
                  taskStatus: task.status,
                  overlappingDelayDate: delayDateStr,
                  weatherType: delay.weatherType,
                  hoursLost: hours,
                });
              }
            }
          }

          recentDelays.push({
            id: delay.id,
            delayDate: delayDateStr,
            weatherType: delay.weatherType,
            hoursLost: hours,
            fullDayLost: delay.fullDayLost,
            description: delay.description || undefined,
            impactedTrades: delay.impactedTrades || undefined,
            reportedToOwner: delay.reportedToOwner,
          });
        }

        const delaysByWeatherType = Array.from(byTypeMap.entries()).map(
          ([type, stats]) => ({
            weatherType: type,
            eventCount: stats.eventCount,
            hoursLost: Number(stats.hoursLost.toFixed(1)),
            fullDaysLost: stats.fullDaysLost,
          }),
        );

        let severityLevel: "critical" | "high" | "medium" | "low" = "low";
        const hasSevereType = delaysRaw.some(
          (d) =>
            d.weatherType === "hurricane" ||
            d.weatherType === "flooding" ||
            d.weatherType === "ice",
        );

        if (totalHoursLost >= 40 || totalFullDaysLost >= 5 || hasSevereType) {
          severityLevel = "critical";
        } else if (totalHoursLost >= 20 || totalFullDaysLost >= 3) {
          severityLevel = "high";
        } else if (totalHoursLost >= 8 || totalFullDaysLost >= 1) {
          severityLevel = "medium";
        }

        span.attributes.totalWeatherDelayEvents = delaysRaw.length;
        span.attributes.totalHoursLost = totalHoursLost;
        span.attributes.severityLevel = severityLevel;

        return {
          totalWeatherDelayEvents: delaysRaw.length,
          totalHoursLost: Number(totalHoursLost.toFixed(1)),
          totalFullDaysLost,
          unreportedToOwnerCount,
          severityLevel,
          impactedTrades: Array.from(tradesSet),
          delaysByWeatherType,
          scheduleTaskCorrelations,
          recentDelays,
        };
      },
    );
  },
});
