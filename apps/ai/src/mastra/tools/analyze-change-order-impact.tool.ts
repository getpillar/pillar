import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";
import { traceAsync } from "../../common/tracer.js";

const ChangeOrderImpactItemSchema = z.object({
  id: z.string(),
  coNumber: z.string(),
  title: z.string(),
  status: z.string(),
  priority: z.string(),
  estimatedCost: z.number(),
  approvedCost: z.number(),
  scheduleDays: z.number(),
  riskLevel: z.enum(["critical", "high", "medium", "low"]),
  subcontractorName: z.string().optional(),
  reason: z.string().optional(),
});

export const analyzeChangeOrderImpactTool = createTool({
  id: "analyze-change-order-impact",
  description:
    "Analyze financial budget exposure, schedule delay days, subcontractor involvement, and risk severity for project scope change orders.",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
    changeOrderId: z
      .string()
      .uuid()
      .optional()
      .describe(
        "Optional specific change order ID. Omit to analyze all pending/approved change orders for the project.",
      ),
  }),
  outputSchema: z.object({
    totalChangeOrders: z.number(),
    pendingChangeOrdersCount: z.number(),
    totalPendingCost: z.number(),
    totalApprovedCost: z.number(),
    totalScheduleDaysImpact: z.number(),
    budgetImpactPercentage: z.number(),
    highRiskChangeOrders: z.array(ChangeOrderImpactItemSchema),
    allChangeOrders: z.array(ChangeOrderImpactItemSchema),
  }),
  execute: async ({ tenantId, projectId, changeOrderId }) => {
    return traceAsync(
      {
        name: "tool-analyze-change-order-impact",
        attributes: {
          tenantId,
          projectId,
          changeOrderId: changeOrderId || "all",
        },
      },
      async (span) => {
        const whereCondition: {
          tenantId: string;
          projectId: string;
          deletedAt: null;
          id?: string;
        } = {
          tenantId,
          projectId,
          deletedAt: null,
        };

        if (changeOrderId) {
          whereCondition.id = changeOrderId;
        }

        const [changeOrdersRaw, budgetAggregate] = await Promise.all([
          prisma.changeOrder.findMany({
            where: whereCondition,
            include: {
              subcontractor: {
                select: {
                  companyName: true,
                },
              },
              items: {
                where: { deletedAt: null },
                select: {
                  category: true,
                  totalCost: true,
                },
              },
            },
            orderBy: { createdAt: "desc" },
          }),
          prisma.budgetItem.aggregate({
            where: {
              tenantId,
              projectId,
              deletedAt: null,
            },
            _sum: {
              estimatedCost: true,
            },
          }),
        ]);

        const totalProjectBudget = Number(
          budgetAggregate._sum.estimatedCost || 0,
        );

        let totalPendingCost = 0;
        let totalApprovedCost = 0;
        let totalScheduleDaysImpact = 0;
        let pendingChangeOrdersCount = 0;

        const allChangeOrders = changeOrdersRaw.map((co) => {
          const estCost = Number(co.estimatedCost || 0);
          const appCost = Number(co.approvedCost || 0);
          const schedDays = co.scheduleDays || 0;

          if (
            co.status === "draft" ||
            co.status === "submitted" ||
            co.status === "under_review"
          ) {
            totalPendingCost += estCost;
            pendingChangeOrdersCount += 1;
          } else if (co.status === "approved") {
            totalApprovedCost += appCost;
          }

          totalScheduleDaysImpact += schedDays;

          let riskLevel: "critical" | "high" | "medium" | "low" = "low";
          if (
            schedDays >= 14 ||
            estCost >= 50_000 ||
            co.priority === "critical"
          ) {
            riskLevel = "critical";
          } else if (
            schedDays >= 7 ||
            estCost >= 20_000 ||
            co.priority === "high"
          ) {
            riskLevel = "high";
          } else if (schedDays >= 3 || estCost >= 5_000) {
            riskLevel = "medium";
          }

          return {
            id: co.id,
            coNumber: co.coNumber || "CO-000",
            title: co.title || "Scope Change",
            status: co.status,
            priority: co.priority,
            estimatedCost: estCost,
            approvedCost: appCost,
            scheduleDays: schedDays,
            riskLevel,
            subcontractorName: co.subcontractor?.companyName || undefined,
            reason: co.reason || undefined,
          };
        });

        const highRiskChangeOrders = allChangeOrders.filter(
          (item) => item.riskLevel === "critical" || item.riskLevel === "high",
        );

        const budgetImpactPercentage =
          totalProjectBudget > 0
            ? Number(((totalPendingCost / totalProjectBudget) * 100).toFixed(2))
            : 0;

        span.attributes.totalChangeOrders = allChangeOrders.length;
        span.attributes.totalPendingCost = totalPendingCost;
        span.attributes.totalScheduleDaysImpact = totalScheduleDaysImpact;

        return {
          totalChangeOrders: allChangeOrders.length,
          pendingChangeOrdersCount,
          totalPendingCost: Number(totalPendingCost.toFixed(2)),
          totalApprovedCost: Number(totalApprovedCost.toFixed(2)),
          totalScheduleDaysImpact,
          budgetImpactPercentage,
          highRiskChangeOrders,
          allChangeOrders,
        };
      },
    );
  },
});
