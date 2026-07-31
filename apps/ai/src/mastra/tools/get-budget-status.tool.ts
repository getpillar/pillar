import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma } from "@pillar/database";

export const getBudgetStatusTool = createTool({
  id: "get-budget-status",
  description:
    "Fetch budget status, line item cost variances, and calculate contingency remaining",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
  }),
  outputSchema: z.object({
    totalBudget: z.number(),
    totalActualCost: z.number(),
    overBudgetItemCount: z.number(),
    overBudgetItems: z.array(
      z.object({
        id: z.string(),
        category: z.string(),
        description: z.string(),
        estimatedCost: z.number(),
        actualCost: z.number(),
        variance: z.number(),
      }),
    ),
    contingencyRemaining: z.number(),
  }),
  execute: async ({ tenantId, projectId }) => {
    const where = { projectId, tenantId, deletedAt: null };

    const [aggregates, overBudgetItemsRaw] = await Promise.all([
      prisma.budgetItem.aggregate({
        where,
        _sum: {
          estimatedCost: true,
          actualCost: true,
        },
      }),
      prisma.budgetItem.findMany({
        where: {
          ...where,
          status: "over_budget",
        },
        select: {
          id: true,
          category: true,
          description: true,
          estimatedCost: true,
          actualCost: true,
        },
        take: 20,
      }),
    ]);

    const totalBudget = Number(aggregates._sum.estimatedCost || 0);
    const totalActualCost = Number(aggregates._sum.actualCost || 0);

    const overBudgetItems = overBudgetItemsRaw.map((item) => {
      const est = Number(item.estimatedCost || 0);
      const act = Number(item.actualCost || 0);
      return {
        id: item.id,
        category: item.category || "general",
        description: item.description || "Budget item",
        estimatedCost: est,
        actualCost: act,
        variance: act - est,
      };
    });

    const contingencyRemaining = Math.max(
      totalBudget * 0.1 - (totalActualCost - totalBudget),
      0,
    );

    return {
      totalBudget,
      totalActualCost,
      overBudgetItemCount: overBudgetItems.length,
      overBudgetItems,
      contingencyRemaining,
    };
  },
});
