import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";
import { traceAsync } from "../../common/tracer.js";

const BottleneckItemSchema = z.object({
  id: z.string(),
  category: z.enum([
    "material_delivery",
    "subcontractor_overload",
    "equipment_shortage",
    "submittal_blocker",
    "rfi_delay",
  ]),
  riskLevel: z.enum(["critical", "high", "medium", "low"]),
  impactedTaskTitle: z.string(),
  impactedTrade: z.string(),
  estimatedDelayDays: z.number(),
  description: z.string(),
  recommendedAction: z.string(),
});

export const detectPredictiveBottlenecksTool = createTool({
  id: "detect-predictive-bottlenecks",
  description:
    "Detect upcoming project bottlenecks across trades, material supply chains, equipment availability, and submittal/RFI approvals to forecast site delays before they occur.",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
    lookaheadDays: z
      .number()
      .int()
      .min(7)
      .max(180)
      .optional()
      .describe("Lookahead window in days (7 to 180, default 30)"),
  }),

  outputSchema: z.object({
    projectId: z.string(),
    projectName: z.string(),
    lookaheadDays: z.number(),
    totalBottlenecksDetected: z.number(),
    criticalBottlenecksCount: z.number(),
    highRiskTrade: z.string().nullable(),
    overallRiskLevel: z.enum(["critical", "high", "medium", "low"]),
    bottlenecks: z.array(BottleneckItemSchema),
    predictiveMitigations: z.array(z.string()),
  }),
  execute: async ({ tenantId, projectId, lookaheadDays = 30 }) => {
    return traceAsync(
      {
        name: "tool-detect-predictive-bottlenecks",
        attributes: {
          tenantId,
          projectId,
          lookaheadDays,
        },
      },
      async (span) => {
        const project = await prisma.project.findFirst({
          where: { id: projectId, tenantId, deletedAt: null },
          select: { id: true, name: true },
        });

        if (!project) {
          throw new Error(`Project '${projectId}' not found`);
        }

        const now = new Date();
        const lookaheadDate = new Date(
          now.getTime() + lookaheadDays * 24 * 60 * 60 * 1000,
        );

        const [upcomingTasks, pendingPOs, openRfis, activeEquipment] =
          await Promise.all([
            prisma.task.findMany({
              where: {
                tenantId,
                projectId,
                deletedAt: null,
                status: { not: "completed" },
                OR: [
                  { startDate: { lte: lookaheadDate } },
                  { startDate: null },
                ],
              },
              select: {
                id: true,
                title: true,
                status: true,
                priority: true,
                startDate: true,
                dueDate: true,
                subcontractorId: true,
                subcontractor: {
                  select: {
                    id: true,
                    companyName: true,
                    trade: true,
                  },
                },
              },
              orderBy: { startDate: "asc" },
            }),
            prisma.purchaseOrder.findMany({
              where: {
                tenantId,
                projectId,
                deletedAt: null,
                status: { notIn: ["received", "closed", "void"] },
              },
              select: {
                id: true,
                poNumber: true,
                title: true,
                status: true,
                vendorName: true,
                requiredByDate: true,
                expectedDelivery: true,
              },
            }),
            prisma.rFI.findMany({
              where: {
                tenantId,
                projectId,
                deletedAt: null,
                status: { notIn: ["closed", "answered", "void"] },
              },
              select: {
                id: true,
                rfiNumber: true,
                subject: true,
                status: true,
                priority: true,
                dateRequired: true,
                scheduleImpact: true,
              },
            }),
            prisma.equipmentAssignment.findMany({
              where: {
                tenantId,
                projectId,
                deletedAt: null,
                checkedInAt: null,
              },
              select: {
                id: true,
                equipmentId: true,
                purpose: true,
                expectedReturnAt: true,
                equipment: {
                  select: { name: true, category: true },
                },
              },
            }),
          ]);

        const bottlenecks: Array<{
          id: string;
          category:
            | "material_delivery"
            | "subcontractor_overload"
            | "equipment_shortage"
            | "submittal_blocker"
            | "rfi_delay";
          riskLevel: "critical" | "high" | "medium" | "low";
          impactedTaskTitle: string;
          impactedTrade: string;
          estimatedDelayDays: number;
          description: string;
          recommendedAction: string;
        }> = [];

        const tradeTaskCounts = new Map<
          string,
          { count: number; tasks: string[] }
        >();

        // 1. Material Delivery Bottlenecks
        for (const po of pendingPOs) {
          const targetDate = po.expectedDelivery || po.requiredByDate;
          if (targetDate) {
            const matchingTask = upcomingTasks.find(
              (t) => t.startDate && t.startDate < targetDate,
            );
            if (matchingTask) {
              const delayDays = Math.ceil(
                (targetDate.getTime() -
                  (matchingTask.startDate?.getTime() || now.getTime())) /
                  (1000 * 60 * 60 * 24),
              );
              const trade =
                matchingTask.subcontractor?.trade || "General Materials";
              bottlenecks.push({
                id: `po-bottleneck-${po.id}`,
                category: "material_delivery",
                riskLevel: delayDays >= 7 ? "critical" : "high",
                impactedTaskTitle: matchingTask.title,
                impactedTrade: trade,
                estimatedDelayDays: Math.max(1, delayDays),
                description: `Purchase order '${po.poNumber}' (${po.title}) expected delivery on ${targetDate.toISOString().split("T")[0]} is after task scheduled start.`,
                recommendedAction: `Expedite PO #${po.poNumber} with vendor '${po.vendorName || "supplier"}' or resequence task '${matchingTask.title}'.`,
              });
            }
          }
        }

        // 2. Subcontractor Overload Bottlenecks
        for (const task of upcomingTasks) {
          const trade =
            task.subcontractor?.trade ||
            task.subcontractor?.companyName ||
            "General Construction";
          const current = tradeTaskCounts.get(trade) || {
            count: 0,
            tasks: [],
          };
          current.count += 1;
          current.tasks.push(task.title);
          tradeTaskCounts.set(trade, current);
        }

        for (const [trade, info] of tradeTaskCounts.entries()) {
          if (info.count >= 3) {
            bottlenecks.push({
              id: `subcontractor-overload-${trade.replace(/\s+/g, "-").toLowerCase()}`,
              category: "subcontractor_overload",
              riskLevel: info.count >= 4 ? "critical" : "high",
              impactedTaskTitle: info.tasks[0] || "Multiple tasks",
              impactedTrade: trade,
              estimatedDelayDays: info.count * 2,
              description: `Trade '${trade}' is scheduled across ${info.count} active concurrent tasks in the ${lookaheadDays}-day window.`,
              recommendedAction: `Stagger start dates or request extra crew allocation for '${trade}'.`,
            });
          }
        }

        // 3. RFI & Submittal Blockers
        for (const rfi of openRfis) {
          if (
            rfi.scheduleImpact ||
            rfi.priority === "urgent" ||
            rfi.priority === "high"
          ) {
            const isOverdue = rfi.dateRequired < now;
            const affectedTask =
              upcomingTasks[0]?.title || "Upcoming Milestones";
            bottlenecks.push({
              id: `rfi-bottleneck-${rfi.id}`,
              category: "rfi_delay",
              riskLevel: isOverdue ? "critical" : "high",
              impactedTaskTitle: affectedTask,
              impactedTrade: "Engineering / Architecture",
              estimatedDelayDays: isOverdue ? 7 : 4,
              description: `Open RFI '${rfi.rfiNumber}' (${rfi.subject}) with priority '${rfi.priority}' requires resolution by ${rfi.dateRequired.toISOString().split("T")[0]}.`,
              recommendedAction: `Issue escalation reminder to design team for RFI #${rfi.rfiNumber}.`,
            });
          }
        }

        // 4. Equipment Shortage Bottlenecks
        for (const assignment of activeEquipment) {
          if (
            assignment.expectedReturnAt &&
            assignment.expectedReturnAt < now
          ) {
            bottlenecks.push({
              id: `equipment-bottleneck-${assignment.id}`,
              category: "equipment_shortage",
              riskLevel: "medium",
              impactedTaskTitle: assignment.purpose || "Site Operations",
              impactedTrade: "Equipment / Heavy Machinery",
              estimatedDelayDays: 3,
              description: `Equipment '${assignment.equipment.name}' is overdue for return since ${assignment.expectedReturnAt.toISOString().split("T")[0]}.`,
              recommendedAction: `Process check-in or extend assignment for equipment '${assignment.equipment.name}'.`,
            });
          }
        }

        let criticalCount = 0;
        const tradeRiskCounts = new Map<string, number>();

        for (const b of bottlenecks) {
          if (b.riskLevel === "critical") criticalCount += 1;
          const count = tradeRiskCounts.get(b.impactedTrade) || 0;
          tradeRiskCounts.set(b.impactedTrade, count + 1);
        }

        let highRiskTrade: string | null = null;
        let maxTradeRisk = 0;
        for (const [trade, count] of tradeRiskCounts.entries()) {
          if (count > maxTradeRisk) {
            maxTradeRisk = count;
            highRiskTrade = trade;
          }
        }

        let overallRiskLevel: "critical" | "high" | "medium" | "low" = "low";
        if (criticalCount >= 2 || bottlenecks.length >= 5) {
          overallRiskLevel = "critical";
        } else if (criticalCount >= 1 || bottlenecks.length >= 3) {
          overallRiskLevel = "high";
        } else if (bottlenecks.length >= 1) {
          overallRiskLevel = "medium";
        }

        const predictiveMitigations: string[] = Array.from(
          new Set(bottlenecks.map((b) => b.recommendedAction)),
        );

        span.attributes.totalBottlenecksDetected = bottlenecks.length;
        span.attributes.criticalBottlenecksCount = criticalCount;
        span.attributes.overallRiskLevel = overallRiskLevel;

        return {
          projectId: project.id,
          projectName: project.name,
          lookaheadDays,
          totalBottlenecksDetected: bottlenecks.length,
          criticalBottlenecksCount: criticalCount,
          highRiskTrade,
          overallRiskLevel,
          bottlenecks,
          predictiveMitigations,
        };
      },
    );
  },
});
